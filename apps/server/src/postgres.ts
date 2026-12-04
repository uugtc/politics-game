import pg from "pg";
import type { GovernanceSnapshot } from "./governance/storage.js";
import { readFile } from "node:fs/promises";
import type {
  Repository,
  SessionRecord,
  MatchRecord,
  SeatRecord,
} from "./repository.js";
export class PostgresRepository implements Repository {
  readonly persistence = "durable" as const;
  readonly pool: pg.Pool;
  constructor(connectionString: string) {
    this.pool = new pg.Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 3000,
      idleTimeoutMillis: 30000,
    });
    this.pool.on("error", () => {
      /* Health probe reports only aggregate availability; never log credentials. */
    });
  }
  async initialize(runId: string) {
    await this.pool.query(
      await readFile(
        new URL("../migrations/001_initial.sql", import.meta.url),
        "utf8",
      ),
    );
    await this.pool.query(await readFile(new URL("../migrations/002_governance.sql", import.meta.url), "utf8"));
    await this.pool.query(
      "UPDATE matches SET status='invalid' WHERE run_id<>$1 AND status NOT IN ('finished','invalid')",
      [runId],
    );
  }
  async loadGovernance(): Promise<GovernanceSnapshot[]> {
    const { rows } = await this.pool.query("SELECT snapshot FROM governance_snapshots ORDER BY created_at");
    return rows.map(row => row.snapshot as GovernanceSnapshot);
  }
  async saveGovernance(record: GovernanceSnapshot) {
    const result = await this.pool.query(
      "INSERT INTO governance_snapshots(id,created_at,updated_at,revision,snapshot) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET updated_at=EXCLUDED.updated_at,revision=EXCLUDED.revision,snapshot=EXCLUDED.snapshot WHERE governance_snapshots.revision<EXCLUDED.revision RETURNING id",
      [record.id, record.createdAt, record.updatedAt, record.revision, record],
    );
    if (!result.rowCount) throw Error("STALE_SNAPSHOT");
  }
  async ping() {
    await this.pool.query("SELECT 1");
  }
  async close() {
    await this.pool.end();
  }
  async saveSession(s: SessionRecord) {
    await this.pool.query(
      "INSERT INTO sessions(id,token_hash,expires_at) VALUES($1,$2,$3)",
      [s.id, s.tokenHash, s.expiresAt],
    );
  }
  async findSession(hash: string, now: number): Promise<SessionRecord | null> {
    const { rows } = await this.pool.query(
      "SELECT id,token_hash,expires_at FROM sessions WHERE token_hash=$1 AND expires_at>$2",
      [hash, now],
    );
    const s = rows[0];
    return s
      ? { id: s.id, tokenHash: s.token_hash, expiresAt: Number(s.expires_at) }
      : null;
  }
  async createMatch(m: MatchRecord) {
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        "INSERT INTO matches(id,run_id,created_at,updated_at,status,rules_version,config,seed) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          m.id,
          m.runId,
          m.createdAt,
          m.updatedAt,
          m.status,
          m.config.rulesVersion,
          m.config,
          m.seed,
        ],
      );
      for (const s of m.seats)
        await c.query(
          "INSERT INTO seats(match_id,candidate_id,session_id) VALUES($1,$2,$3)",
          [m.id, s.candidateId, s.sessionId],
        );
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  async addSeat(id: string, s: SeatRecord) {
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN");
      const m = await c.query(
        "SELECT status FROM matches WHERE id=$1 FOR UPDATE",
        [id],
      );
      const count = await c.query(
        "SELECT count(*)::int AS n FROM seats WHERE match_id=$1",
        [id],
      );
      if (m.rows[0]?.status !== "waiting" || count.rows[0].n >= 2)
        throw Error("ROOM_UNAVAILABLE");
      await c.query(
        "INSERT INTO seats(match_id,candidate_id,session_id) VALUES($1,$2,$3)",
        [id, s.candidateId, s.sessionId],
      );
      await c.query("UPDATE matches SET status='preparation' WHERE id=$1", [
        id,
      ]);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  async saveMatch(m: MatchRecord) {
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        "UPDATE matches SET status=$2,updated_at=$3,elapsed_ticks=$4 WHERE id=$1",
        [m.id, m.status, m.updatedAt, m.elapsedTicks],
      );
      for (let i = 0; i < m.inputs.length; i++) {
        const input = m.inputs[i]!;
        await c.query(
          "INSERT INTO match_events(match_id,sequence,apply_at,input) VALUES($1,$2,$3,$4) ON CONFLICT(match_id,sequence) DO NOTHING",
          [m.id, i, input.applyAt, input],
        );
      }
      if (m.views)
        await c.query(
          "INSERT INTO match_results(match_id,views) VALUES($1,$2) ON CONFLICT(match_id) DO NOTHING",
          [m.id, m.views],
        );
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  async history(id: string, sessionId: string): Promise<MatchRecord | null> {
    const { rows } = await this.pool.query(
      "SELECT m.* FROM matches m JOIN seats s ON s.match_id=m.id WHERE m.id=$1 AND s.session_id=$2",
      [id, sessionId],
    );
    const m = rows[0];
    if (!m) return null;
    const [seats, inputs, result] = await Promise.all([
      this.pool.query(
        "SELECT candidate_id,session_id FROM seats WHERE match_id=$1 ORDER BY candidate_id",
        [id],
      ),
      this.pool.query(
        "SELECT input FROM match_events WHERE match_id=$1 ORDER BY sequence",
        [id],
      ),
      this.pool.query("SELECT views FROM match_results WHERE match_id=$1", [
        id,
      ]),
    ]);
    return {
      id: m.id,
      runId: m.run_id,
      createdAt: Number(m.created_at),
      updatedAt: Number(m.updated_at),
      status: m.status,
      config: m.config,
      seed: Number(m.seed),
      seats: seats.rows.map((s) => ({
        candidateId: s.candidate_id,
        sessionId: s.session_id,
      })),
      inputs: inputs.rows.map((i) => i.input),
      elapsedTicks: Number(m.elapsed_ticks),
      views: result.rows[0]?.views ?? null,
    };
  }
  async cleanup(now: number) {
    await this.pool.query("DELETE FROM governance_snapshots WHERE updated_at<$1 AND snapshot->'state'->>'phase'='finished'", [now - 30 * 86400_000]);
    await this.pool.query("DELETE FROM sessions WHERE expires_at<=$1", [now]);
    await this.pool.query("DELETE FROM matches WHERE updated_at<$1", [
      now - 30 * 86400_000,
    ]);
  }
}
