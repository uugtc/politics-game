import { io, type Socket } from "socket.io-client";
import type {
  CommandEnvelope,
  GameCommand,
  LobbyData,
  PlayerView,
  Receipt,
  SessionInfo,
  SlotId,
} from "@politics/protocol";

export interface PendingCommand {
  commandId: string;
  label: string;
  status: Receipt["status"] | "sending";
  code?: string;
  sentAt: number;
}

export interface RoomEntry {
  matchId: string;
  inviteCode?: string;
}

const pendingKey = (matchId: string) => `kawase.pending-commands.${matchId}`;
const readPending = (matchId: string): PendingCommand[] => {
  try {
    return JSON.parse(
      localStorage.getItem(pendingKey(matchId)) ?? "[]",
    ) as PendingCommand[];
  } catch {
    return [];
  }
};
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    let reason = `通信に失敗しました（${response.status}）`;
    try {
      const body = (await response.json()) as {
        message?: string;
        error?: string;
      };
      reason = body.message ?? body.error ?? reason;
    } catch {
      /* keep the readable status fallback */
    }
    throw new Error(reason);
  }
  return response.json() as Promise<T>;
}

let sessionRequest: Promise<SessionInfo> | null = null;
export const api = {
  session: () => (sessionRequest ??= request<SessionInfo>("/api/session")),
  lobby: () => request<LobbyData>("/api/lobby"),
  createRoom: (body: {
    scenarioId: string;
    visibility: "public" | "private";
    name: string;
  }) =>
    request<RoomEntry>("/api/rooms", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  leaveRoom: (matchId: string) =>
    request<{ ok: boolean }>(
      `/api/rooms/${encodeURIComponent(matchId)}/leave`,
      { method: "POST", body: "{}" },
    ),
  joinRoom: (matchId: string, inviteCode?: string) =>
    request<RoomEntry>(`/api/rooms/${encodeURIComponent(matchId)}/join`, {
      method: "POST",
      body: JSON.stringify(inviteCode ? { inviteCode } : {}),
    }),
  fillBot: (matchId: string) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(matchId)}/fill-bot`, {
      method: "POST",
      body: "{}",
    }),
};

export class MatchConnection {
  private socket: Socket;
  private pending: PendingCommand[];
  private listeners = new Set<() => void>();
  private view: PlayerView | null = null;
  private connected = false;
  private synced = false;
  private message = "";
  private snapshot: {
    view: PlayerView | null;
    connected: boolean;
    socketConnected: boolean;
    pending: PendingCommand[];
    message: string;
  };

  constructor(readonly matchId: string) {
    this.pending = readPending(matchId);
    this.snapshot = {
      view: this.view,
      connected: false,
      socketConnected: false,
      pending: [...this.pending],
      message: this.message,
    };
    this.socket = io({
      auth: { matchId },
      withCredentials: true,
      autoConnect: false,
    });
    this.socket.on("connect", () => {
      this.connected = true;
      this.synced = false;
      this.message = "";
      this.notify();
      const ids = this.pending.map((item) => item.commandId);
      if (ids.length)
        this.socket.emit(
          "receipts",
          { commandIds: ids },
          (receipts: Receipt[]) => this.reconcile(receipts),
        );
    });
    this.socket.on("disconnect", () => {
      this.connected = false;
      this.synced = false;
      this.notify();
    });
    this.socket.on("connect_error", (error: Error) => {
      this.connected = false;
      this.synced = false;
      this.message = error.message || "接続できません。";
      this.notify();
    });
    this.socket.on("view", (view: PlayerView) => {
      this.view = view;
      this.synced = true;
      this.notify();
    });
    this.socket.on("receipt", (receipt: Receipt) =>
      this.updateReceipt(receipt),
    );
    this.socket.connect();
  }

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  close = () => this.socket.disconnect();
  dismissMessage = () => {
    this.message = "";
    this.notify();
  };

  send(command: GameCommand, label: string, slot?: SlotId): void {
    const view = this.view;
    if (!view || !this.connected || !this.synced) {
      this.message =
        "最新の選挙状況を同期しています。確認できるまで操作は送信されません。";
      this.notify();
      return;
    }
    const commandId = crypto.randomUUID();
    const pending: PendingCommand = {
      commandId,
      label,
      status: "sending",
      sentAt: Date.now(),
    };
    this.pending = [...this.pending, pending];
    this.persist();
    const envelope: CommandEnvelope = {
      protocolVersion: 1,
      matchId: view.matchId,
      commandId,
      connectionEpoch: view.connectionEpoch,
      ...(slot ? { expectedSlotRevision: view.self.slots[slot].revision } : {}),
      command,
    };
    this.notify();
    this.socket.emit("command", envelope, (receipt: Receipt) =>
      this.updateReceipt(receipt),
    );
  }

  private reconcile(receipts: Receipt[]): void {
    for (const receipt of receipts ?? []) this.updateReceipt(receipt);
    const now = Date.now();
    const expired = this.pending.filter(
      (item) => now - item.sentAt >= 2 * 60_000,
    );
    this.pending = this.pending.filter(
      (item) => now - item.sentAt < 2 * 60_000,
    );
    if (expired.length)
      this.message =
        "一部操作の受付結果を確認できませんでした。現在の状態を確認してから、必要ならもう一度操作してください。";
    this.persist();
    this.notify();
  }
  private updateReceipt(receipt: Receipt): void {
    const item = this.pending.find(
      (entry) => entry.commandId === receipt.commandId,
    );
    if (!item) return;
    if (
      receipt.status === "applied" ||
      receipt.status === "rejected" ||
      receipt.status === "unknown"
    ) {
      this.pending = this.pending.filter(
        (entry) => entry.commandId !== receipt.commandId,
      );
      if (receipt.status === "rejected")
        this.message = this.explainCode(receipt.code);
      else if (receipt.status === "unknown")
        this.message = `${item.label}の受付結果を確認できませんでした。状態を確認してから、必要ならもう一度操作してください。`;
    } else {
      this.pending = this.pending.map((entry) =>
        entry.commandId === receipt.commandId
          ? {
              ...entry,
              status: receipt.status,
              ...(receipt.code ? { code: receipt.code } : {}),
            }
          : entry,
      );
    }
    this.persist();
    this.notify();
  }
  private explainCode(code?: string): string {
    const labels: Record<string, string> = {
      insufficient_people: "待機中の人数が足りません。ほかの任務を減らしてから配置してください。",
      invalid_people: "配置人数を1〜140人の整数で指定してください。",
      minimum_ad_people: "広告の運用には最低5人必要です。",
      minimum_bribe_people: "買収の実行には最低10人必要です。",
      organization_condition: "この組織の公約条件・対象地区・取引条件を満たしていません。",
      illegal_closed: "新しい不正取引・動員の受付は17:30で終了しました。",
      hire_limit: "準備中を含め、追加人員は最大40人です。",
      already_attempted: "同じ組織・地区の買収はすでに実行または着手しています。",
      invalid_contract: "解約できる契約が見つかりません。",
      invalid_task: "対象の任務はすでに終了しています。",
      unsupported_command: "このルールでは使えない操作です。最新の画面を確認してください。",
      unchanged_policies: "現在と同じ公約です。",
      STALE_SLOT:
        "盤面が更新されました。最新の状態を確認して操作してください。",
      stale_slot:
        "盤面が更新されました。最新の状態を確認して操作してください。",
      SLOT_REVISION_REQUIRED:
        "操作の状態が古くなりました。最新の状態を確認してください。",
      STALE_CONNECTION: "別の接続が有効になりました。画面を更新してください。",
      stale_connection: "別の接続が有効になりました。画面を更新してください。",
      insufficientFunds: "資金が足りません。",
      insufficient_funds: "資金が足りません。",
      invalid_policies: "政策予算または選択内容を確認してください。",
      policy_change_pending:
        "現在の公約変更が完了してから、もう一度お試しください。",
      continuous_action:
        "継続活動には終了時刻がありません。「中断して切替」を選んでください。",
      slot_idle: "実行中の活動がありません。すぐに始める操作を選んでください。",
      duplicate_investigation: "同じ対象への調査は同時に行えません。",
      invalid_district:
        "対象地区が見つかりません。最新の状態を確認してください。",
      invalid_issue: "争点の選択を確認してください。",
      invalid_target:
        "調査対象が見つかりません。最新の状態を確認してください。",
      invalid_slot: "この活動は選んだ枠では実行できません。",
      invalid_repeat: "この活動は繰り返し設定できません。",
      invalid_evidence: "公表できる調査結果が見つかりません。",
      already_exposed: "この違反はすでに公表されています。",
      already_contracted: "この援助はすでに契約済みです。",
      funding_closed: "団体援助の受付期間が終了しています。",
      funding_condition: "選んだ公約が団体の条件を満たしていません。",
      already_ready: "準備はすでに完了しています。",
      already_started: "選挙活動が始まっているため、この操作はできません。",
      not_started: "対戦相手の準備が終わると選挙が始まります。",
      MATCH_FINISHED: "この試合は終了しています。",
      match_finished: "この試合は終了しています。",
      RATE_LIMIT: "短時間の操作が多すぎます。少し待ってからお試しください。",
      RATE_LIMITED: "短時間の操作が多すぎます。少し待ってからお試しください。",
      invalidPhase: "この段階では受け付けられない操作です。",
      invalidAction: "この操作の条件を満たしていません。",
    };
    return (
      labels[code ?? ""] ??
      "操作を受け付けられませんでした。最新の状態を確認して、もう一度お試しください。"
    );
  }
  private persist(): void {
    localStorage.setItem(
      pendingKey(this.matchId),
      JSON.stringify(this.pending),
    );
  }
  private notify(): void {
    this.snapshot = {
      view: this.view,
      connected: this.connected && this.synced,
      socketConnected: this.connected,
      pending: [...this.pending],
      message: this.message,
    };
    for (const listener of this.listeners) listener();
  }
}
