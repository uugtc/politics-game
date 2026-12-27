import { randomBytes, randomUUID } from "node:crypto";
import {
  createMatch,
  step,
  invalidateMatch,
  type MatchState,
  type AppliedInput,
} from "@politics/game-core";
import {
  parseEnvelope,
  type Receipt,
  type CommandEnvelope,
  type LobbyData,
  type PlayerView,
} from "@politics/protocol";
import type { GameConfig } from "@politics/content";
import type {
  Repository,
  SessionRecord,
  SeatRecord,
  MatchRecord,
} from "./repository.js";
import { buildPlayerView, scenarioLabels } from "./views.js";
import { mayorBotCommands } from "./mayor-bot.js";
export const RECRUIT_MS = 60_000;
export const ROOM_NAMES = [
  "だれでも歓迎",
  "初めての選挙",
  "じっくり対戦",
  "気軽に対戦",
] as const;
export interface Room {
  id: string;
  name: string;
  visibility: "public" | "private";
  inviteCode: string;
  createdAt: number;
  finishedAt: number | null;
  emptySince: number | null;
  state: MatchState;
  seats: SeatRecord[];
  connected: Set<string>;
  epochs: Map<string, number>;
  queue: AppliedInput[];
  receipts: Map<string, Receipt>;
  rate: Map<string, { at: number; count: number }>;
  inputs: AppliedInput[];
  savedInputs: number;
  dirty: boolean;
  saving: boolean;
  joining: boolean;
  persistence: PlayerView["persistence"];
}
export class Runtime {
  readonly rooms = new Map<string, Room>();
  readonly runId = randomUUID();
  private readonly admissions = new Set<string>();
  private filling = new Set<string>();
  maintenance = false;
  databaseHealthy = true;
  onExpire: (room: Room) => void = () => {};
  onUpdate: (room: Room) => void = () => {};
  onReceipt: (room: Room, candidateId: string, r: Receipt) => void = () => {};
  metrics = { rejected: 0, saveFailures: 0, stalls: 0 };
  constructor(
    readonly repository: Repository,
    readonly configs: GameConfig[],
  ) {}
  async initialize() {
    await this.repository.initialize(this.runId);
    await this.repository.cleanup(Date.now());
  }
  get accepting() {
    return !this.maintenance && this.databaseHealthy;
  }
  setMaintenance(enabled: boolean) {
    this.maintenance = enabled;
    if (enabled)
      for (const room of this.rooms.values())
        if (room.state.phase === "preparation") this.closeForMaintenance(room);
  }
  private closeForMaintenance(room: Room) {
    room.state = invalidateMatch(
      room.state,
      "メンテナンスのため準備中の対戦は無効になりました。進行中の選挙は終了まで継続します。",
    );
    room.finishedAt = Date.now();
    room.dirty = true;
    for (const input of room.queue)
      if (input.command.type !== "connection") {
        const receipt: Receipt = {
          commandId: input.commandId,
          status: "rejected",
          code: "UNAVAILABLE",
        };
        room.receipts.set(
          this.key(input.candidateId, input.commandId),
          receipt,
        );
        this.onReceipt(room, input.candidateId, receipt);
      }
    room.queue = [];
    this.onUpdate(room);
  }
  activeMatch(sessionId: string) {
    return [...this.rooms.values()].find(
      (r) =>
        r.state.phase !== "finished" &&
        r.seats.some((s) => s.sessionId === sessionId),
    );
  }
  lobby(sessionId: string): LobbyData {
    return {
      rooms: [...this.rooms.values()]
        .filter(
          (r) =>
            r.visibility === "public" &&
            r.seats.length < 2 &&
            r.state.phase !== "finished",
        )
        .map((r) => ({
          id: r.id,
          name: r.name,
          scenarioId: r.state.config.scenarioId,
          scenarioLabel:
            scenarioLabels[r.state.config.scenarioId]?.[0] ??
            r.state.config.scenarioId,
          players: r.seats.length,
        })),
      scenarios: this.configs.map((c) => ({
        id: c.scenarioId,
        label: scenarioLabels[c.scenarioId]?.[0] ?? c.scenarioId,
        description: scenarioLabels[c.scenarioId]?.[1] ?? "",
      })),
      accepting: this.accepting,
      resumeMatchId: this.activeMatch(sessionId)?.id ?? null,
    };
  }
  private async availability() {
    if (!this.accepting) throw Error("UNAVAILABLE");
    try {
      await this.repository.ping();
    } catch {
      this.databaseHealthy = false;
      throw Error("UNAVAILABLE");
    }
  }
  async createRoom(
    session: SessionRecord,
    data: {
      scenarioId: string;
      name: string;
      visibility: "public" | "private";
    },
  ) {
    if (this.admissions.has(session.id)) throw Error("ALREADY_SEATED");
    this.admissions.add(session.id);
    try {
      await this.availability();
      if (this.activeMatch(session.id)) throw Error("ALREADY_SEATED");
      const config = this.configs.find((c) => c.scenarioId === data.scenarioId);
      if (
        !config ||
        !ROOM_NAMES.includes(data.name as (typeof ROOM_NAMES)[number])
      )
        throw Error("INVALID_ROOM");
      const id = randomUUID(),
        seed = randomBytes(4).readUInt32LE();
      const room: Room = {
        id,
        name: data.name,
        visibility: data.visibility,
        inviteCode: randomBytes(18).toString("base64url"),
        createdAt: Date.now(),
        finishedAt: null,
        emptySince: Date.now(),
        state: createMatch(config, ["candidate1", "candidate2"], seed),
        seats: [
          { candidateId: "candidate1", sessionId: session.id, bot: false },
        ],
        connected: new Set(),
        epochs: new Map(),
        queue: [],
        receipts: new Map(),
        rate: new Map(),
        inputs: [],
        savedInputs: 0,
        dirty: false,
        saving: false,
        joining: false,
        persistence:
          this.repository.persistence === "volatile" ? "volatile" : "pending",
      };
      await this.repository.createMatch(this.record(room));
      this.rooms.set(id, room);
      return room;
    } finally {
      this.admissions.delete(session.id);
    }
  }
  async joinRoom(session: SessionRecord, id: string, inviteCode?: string) {
    const room = this.rooms.get(id);
    if (!room) {
      const previous = await this.repository.history(id, session.id);
      if (previous?.status === "invalid") throw Error("MATCH_INVALIDATED");
      throw Error("ROOM_UNAVAILABLE");
    }
    if (room.seats.some((s) => s.sessionId === session.id)) return room;
    if (this.admissions.has(session.id)) throw Error("ALREADY_SEATED");
    this.admissions.add(session.id);
    try {
      await this.availability();
      if (
        room.seats.length >= 2 ||
        room.joining ||
        room.state.phase === "finished" ||
        (room.visibility === "private" && inviteCode !== room.inviteCode)
      )
        throw Error("ROOM_UNAVAILABLE");
      if (this.activeMatch(session.id)) throw Error("ALREADY_SEATED");
      room.joining = true;
      try {
        const seat = {
          candidateId: "candidate2",
          sessionId: session.id,
          bot: false,
        };
        await this.repository.addSeat(id, seat);
        room.seats.push(seat);
        for (const s of room.seats)
          if (!room.connected.has(s.candidateId))
            this.queueConnection(room, s.candidateId, false);
        room.dirty = true;
        this.onUpdate(room);
        return room;
      } finally {
        room.joining = false;
      }
    } finally {
      this.admissions.delete(session.id);
    }
  }
  leaveWaitingRoom(id: string, sessionId: string) {
    const room = this.rooms.get(id);
    if (!room?.seats.some((s) => s.sessionId === sessionId))
      throw Error("FORBIDDEN");
    if (
      room.joining ||
      room.seats.length !== 1 ||
      room.state.phase !== "preparation"
    )
      throw Error("ROOM_UNAVAILABLE");
    room.state = invalidateMatch(room.state, "待合室を閉じました。");
    room.dirty = true;
    this.onUpdate(room);
  }
  connect(id: string, sessionId: string) {
    const room = this.rooms.get(id),
      seat = room?.seats.find((s) => !s.bot && s.sessionId === sessionId);
    if (!room || !seat) throw Error("FORBIDDEN");
    const epoch = (room.epochs.get(seat.candidateId) ?? 0) + 1;
    room.epochs.set(seat.candidateId, epoch);
    room.connected.add(seat.candidateId);
    room.emptySince = null;
    this.queueConnection(room, seat.candidateId, true);
    return { room, candidateId: seat.candidateId, epoch };
  }
  disconnect(id: string, candidateId: string, epoch: number) {
    const r = this.rooms.get(id);
    if (!r || r.epochs.get(candidateId) !== epoch) return;
    if (r.seats.find((s) => s.candidateId === candidateId)?.bot) return;
    r.connected.delete(candidateId);
    if (r.connected.size === 0) r.emptySince = Date.now();
    this.queueConnection(r, candidateId, false);
    this.onUpdate(r);
  }
  private queueConnection(r: Room, candidateId: string, connected: boolean) {
    if (r.state.phase === "finished") return;
    r.queue.push({
      candidateId,
      commandId: randomUUID(),
      applyAt: this.nextAt(r),
      command: { type: "connection", connected },
    });
  }
  private nextAt(r: Room) {
    return (
      (r.state.phase === "preparation"
        ? r.state.preparationElapsed
        : r.state.elapsed) + 1
    );
  }
  private key(candidateId: string, id: string) {
    return candidateId + ":" + id;
  }
  command(
    id: string,
    candidateId: string,
    epoch: number,
    input: unknown,
  ): Receipt {
    const parsed = parseEnvelope(input);
    const commandId = parsed.success ? parsed.data.commandId : "";
    const reject = (code: string): Receipt => {
      this.metrics.rejected++;
      return { commandId, status: "rejected", code };
    };
    const r = this.rooms.get(id);
    if (
      !r ||
      r.epochs.get(candidateId) !== epoch ||
      !r.connected.has(candidateId)
    )
      return reject("STALE_CONNECTION");
    if (!parsed.success) return reject("INVALID_COMMAND");
    const e: CommandEnvelope = parsed.data;
    if (e.matchId !== id) return reject("FORBIDDEN");
    if (e.connectionEpoch !== epoch) return reject("STALE_CONNECTION");
    const key = this.key(candidateId, commandId);
    const cached = r.receipts.get(key);
    if (cached) return { ...cached };
    const now = Date.now();
    const rate = r.rate.get(candidateId);
    if (!rate || now - rate.at >= 1000)
      r.rate.set(candidateId, { at: now, count: 1 });
    else if (++rate.count > 10) return reject("RATE_LIMIT");
    if (r.state.phase === "finished") return reject("MATCH_FINISHED");
    if (!this.accepting && r.state.phase === "preparation")
      return reject("UNAVAILABLE");
    if ("slot" in e.command) {
      if (e.expectedSlotRevision === undefined)
        return reject("SLOT_REVISION_REQUIRED");
      if (
        r.state.candidates.find((c) => c.id === candidateId)?.slots[
          e.command.slot
        ].revision !== e.expectedSlotRevision
      )
        return reject("STALE_SLOT");
    }
    const receipt: Receipt = { commandId, status: "accepted" };
    r.receipts.set(key, receipt);
    r.queue.push({
      candidateId,
      commandId,
      applyAt: this.nextAt(r),
      command: e.command,
      ...(e.expectedSlotRevision !== undefined
        ? { expectedSlotRevision: e.expectedSlotRevision }
        : {}),
    });
    return { ...receipt };
  }
  receipts(
    id: string,
    candidateId: string,
    epoch: number,
    ids: unknown,
  ): Receipt[] {
    const r = this.rooms.get(id);
    if (
      !r ||
      r.epochs.get(candidateId) !== epoch ||
      !r.connected.has(candidateId)
    )
      return [];
    if (
      !Array.isArray(ids) ||
      ids.length > 100 ||
      ids.some((id) => typeof id !== "string" || id.length > 80)
    )
      return [];
    return ids.map((commandId) => ({
      ...(r.receipts.get(this.key(candidateId, commandId)) ?? {
        commandId,
        status: "unknown" as const,
      }),
    }));
  }
  view(r: Room, candidateId: string) {
    const waiting = r.seats.length < 2 && r.state.phase !== "finished";
    return buildPlayerView(r.state, {
      matchId: r.id,
      candidateId,
      connectionEpoch: r.epochs.get(candidateId) ?? 0,
      waiting,
      connected: r.connected,
      bots: new Set(r.seats.filter((s) => s.bot).map((s) => s.candidateId)),
      persistence: r.persistence,
      ...(waiting && r.visibility === "public"
        ? {
            recruitRemaining: Math.max(
              0,
              Math.ceil((r.createdAt + RECRUIT_MS - Date.now()) / 1000),
            ),
          }
        : {}),
    });
  }
  tick() {
    for (const r of this.rooms.values()) {
      if (r.state.phase === "finished") {
        r.finishedAt ??= Date.now();
        continue;
      }
      if (r.seats.length < 2) {
        if (this.shouldFillBot(r)) this.filling.add(r.id);
        if (
          r.connected.size === 0 &&
          r.emptySince !== null &&
          Date.now() - r.emptySince >= 30 * 60_000
        ) {
          r.state = invalidateMatch(r.state, "待合室の有効期限が切れました。");
          r.dirty = true;
          this.onUpdate(r);
        } else if (r.visibility === "public") {
          this.onUpdate(r);
        }
        continue;
      }
      if (r.state.phase === "preparation" && this.maintenance) {
        this.closeForMaintenance(r);
        continue;
      }
      if (r.state.phase === "preparation" && !this.accepting) continue;
      for (const seat of r.seats) {
        if (!seat.bot) continue;
        const view = this.view(r, seat.candidateId);
        for (const command of mayorBotCommands(view)) {
          r.queue.push({
            candidateId: seat.candidateId,
            commandId: `bot-${randomUUID()}`,
            applyAt: this.nextAt(r),
            command,
          });
        }
      }
      const appliedTick = r.state.preparationElapsed + r.state.elapsed + 1;
      const inputs = r.queue.splice(0).map((i) => ({ ...i, appliedTick }));
      const result = step(r.state, inputs);
      r.state = result.state;
      r.inputs.push(...inputs);
      r.dirty = true;
      for (const [index, receipt] of result.results.entries()) {
        const applied = inputs[index];
        if (applied && applied.command.type !== "connection") {
          r.receipts.set(
            this.key(applied.candidateId, receipt.commandId),
            receipt,
          );
          this.onReceipt(r, applied.candidateId, receipt);
        }
      }
      if (
        Buffer.byteLength(JSON.stringify(r.inputs.slice(r.savedInputs))) >
        2 * 1024 * 1024
      )
        r.state = invalidateMatch(
          r.state,
          "記録の保存が継続できないため無効試合になりました。",
        );
      this.onUpdate(r);
    }
  }
  private canFillBot(room: Room, ignoreDeadline = false) {
    return (
      !!room.state.config.mayor &&
      room.visibility === "public" &&
      room.seats.length === 1 &&
      room.state.phase !== "finished" &&
      room.connected.has("candidate1") &&
      (ignoreDeadline || Date.now() - room.createdAt >= RECRUIT_MS)
    );
  }
  private shouldFillBot(room: Room) {
    return this.canFillBot(room);
  }
  async drainFills() {
    await Promise.all([...this.filling].map((id) => this.fillBotSeat(id)));
  }
  async fillBotSeat(id: string, options?: { ignoreDeadline?: boolean }) {
    const ignoreDeadline = options?.ignoreDeadline === true;
    const room = this.rooms.get(id);
    if (!room || room.joining || !this.canFillBot(room, ignoreDeadline)) {
      this.filling.delete(id);
      return;
    }
    room.joining = true;
    this.filling.add(id);
    try {
      if (!this.canFillBot(room, ignoreDeadline)) return;
      const seat = { candidateId: "candidate2", sessionId: null, bot: true };
      await this.repository.addSeat(id, seat);
      room.seats.push(seat);
      room.connected.add("candidate2");
      room.dirty = true;
      this.onUpdate(room);
    } finally {
      room.joining = false;
      this.filling.delete(id);
    }
  }
  stall() {
    this.metrics.stalls++;
    for (const r of this.rooms.values())
      if (r.state.phase !== "finished") {
        r.state = invalidateMatch(
          r.state,
          "サーバーの処理遅延により無効試合になりました。",
        );
        r.dirty = true;
        this.onUpdate(r);
      }
  }
  record(r: Room): MatchRecord {
    if (r.state.phase === "finished" && r.finishedAt === null)
      r.finishedAt = Date.now();
    return {
      id: r.id,
      runId: this.runId,
      createdAt: r.createdAt,
      updatedAt: Date.now(),
      status:
        r.state.phase === "finished"
          ? r.state.result?.reason === "invalid"
            ? "invalid"
            : "finished"
          : r.seats.length < 2
            ? "waiting"
            : r.state.phase,
      config: r.state.config,
      seed: r.state.seed,
      seats: r.seats.map((s) => ({ ...s })),
      inputs: structuredClone(r.inputs),
      elapsedTicks: r.state.preparationElapsed + r.state.elapsed,
      views:
        r.state.phase === "finished"
          ? Object.fromEntries(
              r.seats.map((s) => [s.candidateId, this.view(r, s.candidateId)]),
            )
          : null,
    };
  }
  async flush() {
    try {
      await this.repository.ping();
      this.databaseHealthy = true;
    } catch {
      this.databaseHealthy = false;
      this.metrics.saveFailures++;
      return;
    }
    await Promise.all(
      [...this.rooms.values()].map(async (r) => {
        if (!r.dirty || r.saving) return;
        r.saving = true;
        r.dirty = false;
        const record = this.record(r);
        try {
          await this.repository.saveMatch(record);
          r.savedInputs = record.inputs.length;
          if (r.state.phase === "finished" && record.views) {
            r.persistence =
              this.repository.persistence === "volatile" ? "volatile" : "saved";
            this.onUpdate(r);
          }
        } catch {
          r.dirty = true;
          this.databaseHealthy = false;
          this.metrics.saveFailures++;
        } finally {
          r.saving = false;
        }
      }),
    );
  }
  async cleanup(now: number) {
    // Retention also bounds in-process secrets, even if storage stays unavailable.
    for (const [id, room] of this.rooms) {
      if (
        room.state.phase === "finished" &&
        room.finishedAt !== null &&
        room.finishedAt < now - 30 * 86400_000
      ) {
        this.onExpire(room);
        this.rooms.delete(id);
        room.inputs.length = 0;
        room.queue.length = 0;
        room.receipts.clear();
      }
    }
    await this.repository.cleanup(now);
  }
  get activeCount() {
    return [...this.rooms.values()].filter(
      (r) => r.seats.length === 2 && r.state.phase === "campaign",
    ).length;
  }
}
