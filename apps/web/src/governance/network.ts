import { io, type Socket } from "socket.io-client";
import type { GovernanceCommand, GovernanceCommandReceipt, GovernanceLobby, GovernanceRoomEntry, GovernanceView } from "@politics/protocol";

export async function governanceRequest<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/governance${path}`, {
    credentials: "include", headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message ?? result.error ?? "通信できませんでした。もう一度お試しください。");
  return result as T;
}
export const governanceApi = {
  lobby: () => governanceRequest<GovernanceLobby>("/lobby"),
  create: (body: { name: string; humanSeats: number; visibility: string }) => governanceRequest<GovernanceRoomEntry>("/rooms", body),
  join: (id: string, inviteCode?: string) => governanceRequest<GovernanceRoomEntry>(`/rooms/${encodeURIComponent(id)}/join`, inviteCode ? { inviteCode } : {}),
  leave: (id: string) => governanceRequest<GovernanceRoomEntry>(`/rooms/${encodeURIComponent(id)}/leave`, {}),
  start: (id: string) => governanceRequest<GovernanceRoomEntry>(`/rooms/${encodeURIComponent(id)}/start`, {}),
};
const commandErrors: Record<string, string> = {
  stale_revision: "議案の本文が更新されました。新しい版を確認して投票・修正してください。",
  amendment_closed: "本文の修正期限を過ぎました。投票は採決まで変更できます。",
  bill_closed: "この議案の審議は終了しています。公開の記録をご確認ください。",
  insufficient_city_funds: "市の現金が不足しています。規模や財源を見直してください。",
  insufficient_funds: "党の活動資金が不足しています。",
  debt_limit: "返済負担の上限を超えます。規模や財源を見直してください。",
  capacity_limit: "対象地区では同じ政策の規模上限に達します。別の地区や政策をご検討ください。",
  agenda_limit: "今期の提出枠を使い切りました。審議中の議案への投票や交渉で協力できます。",
  submission_closed: "残り時間では新しい審議を終えられないため、提出受付は終了しました。",
  allocation_cooldown: "再配置の準備中です。前回の変更から15秒待って更新してください。",
  leader_busy: "党首は活動中です。終了後に次の活動を選べます。",
  leader_limit: "今回の選挙の党首活動4回を使い切りました。",
  paused: "一時停止中です。画面上部の「再開」を押してから操作してください。",
  no_change: "現在と同じ内容です。変更する水準を選んでください。",
  offer_limit: "交渉の送信上限に達しました。少し待ってからお試しください。",
  government_only: "政府の代表党だけが優先枠を使えます。通常枠で提出してください。",
  invalid_phase: "進行段階が変わりました。現在の画面から操作してください。",
  STALE_CONNECTION: "接続情報が更新されました。再接続して最新の状況を確認してください。",
  RATE_LIMIT: "操作が続いています。少し待ってからお試しください。",
  UNAVAILABLE: "現在、操作を受け付けられません。接続の回復をお待ちください。",
};
type LiveView = GovernanceView & { connectionEpoch: number };
interface Pending { commandId: string; sentAt: number }
interface Snapshot { view: LiveView | null; connected: boolean; message: string; pending: number }
export class GovernanceConnection {
  private socket: Socket;
  private listeners = new Set<() => void>();
  private pending: Pending[] = [];
  private snapshot: Snapshot = { view: null, connected: false, message: "", pending: 0 };
  private readonly key: string;
  constructor(readonly matchId: string) {
    this.key = `kawase.governance.pending.${matchId}`;
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(this.key) ?? "[]");
      if (Array.isArray(saved)) this.pending = saved.filter((p): p is Pending => typeof p?.commandId === "string" && typeof p?.sentAt === "number").slice(-32);
    } catch { /* storage may be unavailable */ }
    this.socket = io("/governance", { auth: { matchId }, withCredentials: true, autoConnect: false });
    this.socket.on("connect", () => {
      this.update({ connected: false, message: "最新の状況を確認しています。" });
      this.reconcile();
    });
    this.socket.on("view", (view: LiveView) => {
      if (!Number.isInteger(view.connectionEpoch) || view.partyId === undefined) return;
      const revised = view.bills.some(bill => { const previous = this.snapshot.view?.bills.find(old => old.id === bill.id); return previous && previous.revision < bill.revision; });
      this.update({ view, connected: true, ...(revised ? { message: "議案の本文が更新されました。変更履歴を確認し、賛否を入れ直してください。" } : !this.snapshot.connected ? { message: this.pending.length ? "前の操作の記録を確認しています。" : "" } : {}) });
      if (this.pending.length) this.reconcile();
    });
    this.socket.on("disconnect", () => this.update({ connected: false, message: "接続が切れました。復帰して最新の状況を確認するまで操作を停止しています。" }));
    this.socket.on("connect_error", () => this.update({ connected: false, message: "接続できませんでした。自動で再接続します。" }));
    this.socket.on("receipt", (receipt: GovernanceCommandReceipt) => this.receive(receipt));
    this.socket.connect();
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snapshot;
  close = () => { this.socket.disconnect(); this.listeners.clear(); };
  dismiss = () => this.update({ message: "" });
  send = (command: GovernanceCommand) => {
    const view = this.snapshot.view;
    if (!view || !this.snapshot.connected) return;
    if (this.pending.length >= 32) { this.update({ message: "確認待ちの操作が多いため、結果を確認してから操作してください。" }); return; }
    const commandId = crypto.randomUUID();
    this.pending.push({ commandId, sentAt: Date.now() });
    this.persist();
    this.update({ message: "操作の結果を確認しています。" });
    this.socket.timeout(8000).emit("command", { commandId, connectionEpoch: view.connectionEpoch, command }, (error: Error | null, receipt?: GovernanceCommandReceipt) => {
      if (receipt) this.receive(receipt);
      else if (error) { this.update({ message: "操作の結果が未確認です。重ねて操作する前に「操作結果を確認」を押してください。" }); }
    });
  };
  reconcile = () => {
    if (!this.pending.length) return;
    this.socket.emit("receipts", { commandIds: this.pending.map(p => p.commandId) }, (receipts: GovernanceCommandReceipt[]) => {
      for (const receipt of receipts) this.receive(receipt);
    });
  };
  private receive(receipt: GovernanceCommandReceipt) {
    if (!this.pending.some(p => p.commandId === receipt.commandId)) return;
    if (receipt.status === "unknown" && receipt.code === "UNAVAILABLE") {
      this.update({ message: "保存結果が未確認です。接続の回復後に操作結果を確認します。重ねて操作せずお待ちください。" });
      return;
    }
    this.pending = this.pending.filter(p => p.commandId !== receipt.commandId);
    this.persist();
    this.update({ message: receipt.status === "unknown" ? "記録のない操作がありました。画面の状況を確認して、必要な操作を改めて行ってください。" : receipt.ok ? "操作を受け付けました。" : receipt.message ?? commandErrors[receipt.code] ?? "その操作は今はできません。状況と締切をご確認ください。" });
  }
  private persist() { try { sessionStorage.setItem(this.key, JSON.stringify(this.pending)); } catch { /* optional persistence */ } }
  private update(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch, pending: this.pending.length };
    for (const listener of this.listeners) listener();
  }
}
