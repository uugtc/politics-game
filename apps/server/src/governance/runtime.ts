import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import { createGovernanceMatch, advanceGovernance, applyGovernanceCommand, governanceView, setGovernanceConnection } from "@politics/game-core/governance";
import { governanceEnvelopeSchema, type GovernanceCommandReceipt, type GovernanceLobby, type GovernanceView } from "@politics/protocol";
import type { Repository } from "../repository.js";
import type { GovernanceSnapshot } from "./storage.js";

const receiptIds = z.array(z.string().uuid()).max(100);
const receipt = (commandId: string, code: string): GovernanceCommandReceipt => ({ commandId, ok: false, status: code === "UNKNOWN" ? "unknown" : "rejected", code });

export class GovernanceRuntime {
  readonly rooms = new Map<string, GovernanceSnapshot>();
  databaseHealthy = true;
  private ready = false;
  private queue: Promise<unknown> = Promise.resolve();
  private connections = new Map<string, number>();
  private rate = new Map<string, { at: number; count: number }>();
  onUpdate: (room: GovernanceSnapshot) => void = () => {};
  onReceipt: (room: GovernanceSnapshot, partyId: string, receipt: GovernanceCommandReceipt) => void = () => {};
  constructor(readonly repository: Repository, private readonly mayAccept: () => boolean, private readonly databaseReady: () => boolean = () => true) {}
  get accepting() { return this.ready && this.databaseHealthy && this.databaseReady() && this.mayAccept(); }
  async initialize() {
    if (!this.repository.loadGovernance || !this.repository.saveGovernance) return;
    const snapshots = await this.repository.loadGovernance();
    for (const room of snapshots) {
      for (const seat of room.seats) setGovernanceConnection(room.state, seat.partyId, false);
      this.rooms.set(room.id, room);
    }
    this.ready = true;
  }
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => {});
    return result;
  }
  private async save(room: GovernanceSnapshot) {
    if (!this.repository.saveGovernance) throw Error("UNAVAILABLE");
    room.revision++;
    room.updatedAt = Date.now();
    try { await this.repository.saveGovernance(structuredClone(room)); }
    catch { this.databaseHealthy = false; throw Error("UNAVAILABLE"); }
    this.rooms.set(room.id, room);
  }
  private active(sessionId: string) {
    return [...this.rooms.values()].find(r => !r.cancelled && r.state.phase !== "finished" && r.seats.some(s => s.sessionId === sessionId));
  }
  lobby(sessionId: string): GovernanceLobby {
    return {
      rooms: [...this.rooms.values()].filter(r => !r.cancelled && r.state.phase !== "finished" && !r.started && r.visibility === "public" && r.seats.length < r.humanSeats).map(r => ({ id: r.id, name: r.name, joinedHumans: r.seats.length, humanSeats: r.humanSeats })),
      resumeMatchId: this.active(sessionId)?.id ?? null,
      accepting: this.accepting,
    };
  }
  async createRoom(sessionId: string, input: { name: string; humanSeats: number; visibility: "public" | "private" }) {
    return this.serial(async () => {
      if (!this.accepting) throw Error("UNAVAILABLE");
      if (this.active(sessionId)) throw Error("ALREADY_SEATED");
      const id = randomUUID(), now = Date.now();
      const room: GovernanceSnapshot = {
        id, ...input, inviteCode: randomBytes(24).toString("hex"), createdAt: now, updatedAt: now, revision: 0,
        started: false, hostId: "party-1", seats: [{ sessionId, partyId: "party-1" }], epochs: {}, receipts: {},
        state: createGovernanceMatch({ id, seed: randomInt(1, 2147483647), humanPartyIds: Array.from({ length: input.humanSeats }, (_, i) => `party-${i + 1}`) }),
      };
      await this.save(room);
      return room;
    });
  }
  async joinRoom(sessionId: string, id: string, inviteCode?: string) {
    return this.serial(async () => {
      const current = this.rooms.get(id);
      if (!current) throw Error("ROOM_UNAVAILABLE");
      if (current.seats.some(s => s.sessionId === sessionId)) return current;
      if (!this.accepting) throw Error("UNAVAILABLE");
      if (current.cancelled || current.state.phase === "finished" || current.started || current.seats.length >= current.humanSeats || (current.visibility === "private" && current.inviteCode !== inviteCode)) throw Error("ROOM_UNAVAILABLE");
      if (this.active(sessionId)) throw Error("ALREADY_SEATED");
      const room = structuredClone(current);
      room.seats.push({ sessionId, partyId: `party-${room.seats.length + 1}` });
      await this.save(room); this.onUpdate(room); return room;
    });
  }
  async startRoom(sessionId: string, id: string) {
    return this.serial(async () => {
      if (!this.accepting) throw Error("UNAVAILABLE");
      const current = this.rooms.get(id);
      if (!current || !current.seats.some(s => s.sessionId === sessionId)) throw Error("ROOM_UNAVAILABLE");
      if (current.seats.find(s => s.sessionId === sessionId)!.partyId !== current.hostId) throw Error("FORBIDDEN");
      if (current.cancelled) throw Error("ROOM_UNAVAILABLE");
      if (current.started) return current;
      if (current.seats.length !== current.humanSeats) throw Error("NOT_FULL");
      const room = structuredClone(current); room.started = true;
      for (const seat of room.seats) {
        const party = room.state.parties.find(p => p.id === seat.partyId);
        if (!party?.connected) setGovernanceConnection(room.state, seat.partyId, false);
      }
      await this.save(room); this.onUpdate(room); return room;
    });
  }
  private cancel(room: GovernanceSnapshot, text: string) {
    room.cancelled = true;
    room.state.phase = "finished";
    room.state.paused = false;
    room.state.winners = [];
    room.state.events.push({ at: room.state.elapsed, kind: "warning", text });
  }
  async leaveRoom(sessionId: string, id: string) {
    return this.serial(async () => {
      if (!this.ready || !this.databaseHealthy || !this.databaseReady()) throw Error("UNAVAILABLE");
      const current = this.rooms.get(id);
      if (!current) throw Error("ROOM_UNAVAILABLE");
      if (!current.seats.some(seat => seat.sessionId === sessionId)) throw Error("FORBIDDEN");
      if (current.state.phase === "finished") return current;
      if (current.started && current.humanSeats > 1) throw Error("MULTIPLAYER_ACTIVE");
      const room = structuredClone(current);
      this.cancel(room, "参加者が対局を中止しました。勝敗はありません。");
      await this.save(room); this.onUpdate(room); return room;
    });
  }
  async cleanup(now = Date.now()) {
    return this.serial(async () => {
      if (!this.databaseHealthy || !this.databaseReady()) return;
      for (const current of this.rooms.values()) {
        if (current.started || current.cancelled || current.state.phase === "finished" || current.updatedAt > now - 30 * 60_000) continue;
        if (current.seats.some(seat => current.state.parties.find(party => party.id === seat.partyId)?.connected)) continue;
        const room = structuredClone(current);
        this.cancel(room, "参加者が不在のまま30分経過したため、待合室を閉じました。勝敗はありません。");
        await this.save(room); this.onUpdate(room);
      }
    });
  }
  async connect(id: string, sessionId: string) {
    return this.serial(async () => {
      if (!this.ready || !this.databaseHealthy || !this.databaseReady()) throw Error("UNAVAILABLE");
      const current = this.rooms.get(id), seat = current?.seats.find(s => s.sessionId === sessionId);
      if (!current || !seat) throw Error("FORBIDDEN");
      const room = structuredClone(current), partyId = seat.partyId;
      const epoch = (room.epochs[partyId] ?? 0) + 1;
      room.epochs[partyId] = epoch;
      setGovernanceConnection(room.state, partyId, true);
      await this.save(room);
      this.connections.set(`${id}:${partyId}`, epoch);
      return { room, partyId, epoch };
    });
  }
  async disconnect(id: string, partyId: string, epoch: number) {
    const key = `${id}:${partyId}`;
    if (this.connections.get(key) === epoch) this.connections.delete(key);
    return this.serial(async () => {
      const current = this.rooms.get(id);
      if (!current || current.epochs[partyId] !== epoch || !this.databaseHealthy) return;
      const room = structuredClone(current);
      setGovernanceConnection(room.state, partyId, false);
      await this.save(room); this.onUpdate(room);
    });
  }
  view(id: string, partyId: string): GovernanceView {
    const room = this.rooms.get(id);
    if (!room || !room.seats.some(s => s.partyId === partyId)) throw Error("FORBIDDEN");
    return { ...governanceView(room.state, partyId), ...(!room.started && !room.cancelled ? { phase: "waiting" as const } : {}), ...(room.cancelled ? { cancelled: true } : {}), hostId: room.hostId, humanSeats: room.humanSeats, joinedHumans: room.seats.length, connectionEpoch: room.epochs[partyId] ?? 0, ...(room.visibility === "private" ? { inviteCode: room.inviteCode } : {}) };
  }
  async command(id: string, partyId: string, epoch: number, input: unknown): Promise<GovernanceCommandReceipt> {
    const parsed = governanceEnvelopeSchema.safeParse(input);
    const rawId = input && typeof input === "object" && "commandId" in input && typeof input.commandId === "string" ? input.commandId.slice(0, 100) : "";
    if (!parsed.success) return receipt(rawId, "INVALID_REQUEST");
    return this.serial(async () => {
      const current = this.rooms.get(id), envelope = parsed.data;
      if (!current || !current.seats.some(s => s.partyId === partyId)) return receipt(envelope.commandId, "FORBIDDEN");
      if (current.epochs[partyId] !== epoch || envelope.connectionEpoch !== epoch) return receipt(envelope.commandId, "STALE_CONNECTION");
      const key = `${partyId}:${envelope.commandId}`;
      if (current.receipts[key]) return current.receipts[key]!;
      if (!this.databaseHealthy || !this.databaseReady() || (!this.mayAccept() && (!current.started || current.state.phase === "preparation"))) return receipt(envelope.commandId, "UNAVAILABLE");
      const rateKey = `${id}:${partyId}`, now = Date.now();
      let rate = this.rate.get(rateKey);
      if (!rate || now - rate.at >= 1000) { rate = { at: now, count: 0 }; this.rate.set(rateKey, rate); }
      if (++rate.count > 20) return receipt(envelope.commandId, "RATE_LIMIT");
      const room = structuredClone(current);
      const result = room.cancelled ? { ok: false, code: "CANCELLED" } : room.started ? applyGovernanceCommand(room.state, partyId, envelope.command) : { ok: false, code: "WAITING" };
      const resultReceipt: GovernanceCommandReceipt = { ...result, commandId: envelope.commandId, status: result.ok ? "applied" : "rejected" };
      room.receipts[key] = resultReceipt;
      try { await this.save(room); }
      catch { return { ...receipt(envelope.commandId, "UNAVAILABLE"), status: "unknown" }; }
      this.onReceipt(room, partyId, resultReceipt); this.onUpdate(room);
      return resultReceipt;
    });
  }
  receipts(id: string, partyId: string, epoch: number, ids: unknown): GovernanceCommandReceipt[] {
    const parsed = receiptIds.safeParse(ids);
    if (!parsed.success) return [];
    const room = this.rooms.get(id);
    return parsed.data.map(commandId => {
      if (!room || !room.seats.some(s => s.partyId === partyId)) return receipt(commandId, "FORBIDDEN");
      if (room.epochs[partyId] !== epoch) return receipt(commandId, "STALE_CONNECTION");
      return room.receipts[`${partyId}:${commandId}`] ?? (!this.databaseHealthy || !this.databaseReady()
        ? { ...receipt(commandId, "UNAVAILABLE"), status: "unknown" as const }
        : receipt(commandId, "UNKNOWN"));
    });
  }
  tick() { void this.advance(1).catch(() => {}); }
  async advance(seconds: number) {
    return this.serial(async () => {
      if (!this.databaseHealthy || !this.databaseReady()) return;
      for (const current of this.rooms.values()) {
        if (!current.started || current.state.phase === "finished") continue;
        if (!this.mayAccept() && current.state.phase === "preparation") continue;
        const room = structuredClone(current);
        advanceGovernance(room.state, seconds);
        await this.save(room); this.onUpdate(room);
      }
    });
  }
  async recover(): Promise<boolean> {
    return this.serial(async () => {
      if (this.databaseHealthy) return true;
      if (!this.repository.loadGovernance || !this.repository.saveGovernance) return false;
      try {
        await this.repository.ping();
        // A write can commit before its transport reports failure. Load the durable
        // state first, including its receipt ledger; never overwrite it with a rollback.
        const snapshots = await this.repository.loadGovernance();
        for (const room of snapshots) {
          for (const seat of room.seats) {
            const liveEpoch = this.connections.get(`${room.id}:${seat.partyId}`);
            const connected = liveEpoch !== undefined && liveEpoch === room.epochs[seat.partyId];
            setGovernanceConnection(room.state, seat.partyId, connected);
          }
          room.revision++;
          room.updatedAt = Date.now();
          await this.repository.saveGovernance(structuredClone(room));
        }
        // Admit commands only after every authoritative snapshot was confirmed.
        this.rooms.clear();
        for (const room of snapshots) this.rooms.set(room.id, room);
        this.databaseHealthy = true;
        for (const room of snapshots) this.onUpdate(room);
        return true;
      } catch {
        this.databaseHealthy = false;
        return false;
      }
    });
  }
  async flush() {
    await this.queue;
    if (!this.databaseHealthy) await this.recover();
  }
}
