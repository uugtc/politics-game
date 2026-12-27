import type { GameConfig } from "@politics/content";
import type { AppliedInput } from "@politics/game-core";
import type { PlayerView } from "@politics/protocol";
export interface SessionRecord {
  id: string;
  tokenHash: string;
  expiresAt: number;
}
export interface SeatRecord {
  candidateId: string;
  sessionId: string | null;
  bot: boolean;
}
export interface MatchRecord {
  id: string;
  runId: string;
  createdAt: number;
  updatedAt: number;
  status: "waiting" | "preparation" | "campaign" | "finished" | "invalid";
  config: GameConfig;
  seed: number;
  seats: SeatRecord[];
  inputs: AppliedInput[];
  elapsedTicks: number;
  views: Record<string, PlayerView> | null;
}
export interface Repository {
  readonly persistence: "volatile" | "durable";
  initialize(runId: string): Promise<void>;
  ping(): Promise<void>;
  saveSession(s: SessionRecord): Promise<void>;
  findSession(hash: string, now: number): Promise<SessionRecord | null>;
  createMatch(m: MatchRecord): Promise<void>;
  addSeat(matchId: string, seat: SeatRecord): Promise<void>;
  saveMatch(m: MatchRecord): Promise<void>;
  history(matchId: string, sessionId: string): Promise<MatchRecord | null>;
  cleanup(now: number): Promise<void>;
  close(): Promise<void>;
}
export class MemoryRepository implements Repository {
  readonly persistence = "volatile" as const;
  sessions = new Map<string, SessionRecord>();
  matches = new Map<string, MatchRecord>();
  async initialize(runId: string) {
    for (const m of this.matches.values())
      if (m.runId !== runId && !["finished", "invalid"].includes(m.status)) {
        m.status = "invalid";
        m.views = null;
      }
  }
  async ping() {}
  async close() {}
  async saveSession(s: SessionRecord) {
    this.sessions.set(s.tokenHash, structuredClone(s));
  }
  async findSession(hash: string, now: number) {
    const s = this.sessions.get(hash);
    return s && s.expiresAt > now ? structuredClone(s) : null;
  }
  async createMatch(m: MatchRecord) {
    if (this.matches.has(m.id)) throw Error("DUPLICATE");
    this.matches.set(m.id, structuredClone(m));
  }
  async addSeat(id: string, seat: SeatRecord) {
    const m = this.matches.get(id);
    if (
      !m ||
      m.seats.length >= 2 ||
      m.seats.some(
        (s) =>
          s.candidateId === seat.candidateId ||
          (seat.sessionId !== null && s.sessionId === seat.sessionId),
      )
    )
      throw Error("ROOM_UNAVAILABLE");
    m.seats.push(structuredClone(seat));
    m.status = "preparation";
  }
  async saveMatch(m: MatchRecord) {
    this.matches.set(m.id, structuredClone(m));
  }
  async history(id: string, sessionId: string) {
    const m = this.matches.get(id);
    return m?.seats.some((s) => s.sessionId === sessionId)
      ? structuredClone(m)
      : null;
  }
  async cleanup(now: number) {
    for (const [k, s] of this.sessions)
      if (s.expiresAt <= now) this.sessions.delete(k);
    for (const [k, m] of this.matches)
      if (m.updatedAt < now - 30 * 86400_000) this.matches.delete(k);
  }
}
