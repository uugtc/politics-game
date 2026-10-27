import { it, expect } from "vitest";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PostgresRepository } from "../../apps/server/src/postgres.js";
import { Runtime } from "../../apps/server/src/runtime.js";
import { config } from "@politics/content";
const exec = promisify(execFile),
  directory = process.env.PG_TEST_CONTROL_DIR,
  ctl = process.env.PG_TEST_CONTROL_BIN;
it.skipIf(!directory || !ctl)(
  "actual PostgreSQL outage blocks admissions, existing election finishes, then result saves after restart",
  async () => {
    if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
    const repo = new PostgresRepository(process.env.DATABASE_URL),
      r = new Runtime(repo, [config]);
    await r.initialize();
    const sessions = [0, 1].map(() => ({
      id: randomUUID(),
      tokenHash: randomUUID(),
      expiresAt: Date.now() + 1e6,
    }));
    for (const s of sessions) await repo.saveSession(s);
    const room = await r.createRoom(sessions[0]!, {
      name: "だれでも歓迎",
      scenarioId: config.scenarioId,
      visibility: "private",
    });
    await r.joinRoom(sessions[1]!, room.id, room.inviteCode);
    for (const s of sessions) r.connect(room.id, s.id);
    for (const c of room.state.candidates) c.ready = true;
    r.tick();
    let stopped = false;
    try {
      await exec(ctl!, ["-D", directory!, "-m", "fast", "-w", "stop"]);
      stopped = true;
      await r.flush();
      expect(r.accepting).toBe(false);
      await expect(
        r.createRoom(
          { id: "new", tokenHash: "new", expiresAt: Date.now() + 1e6 },
          {
            name: "だれでも歓迎",
            scenarioId: config.scenarioId,
            visibility: "public",
          },
        ),
      ).rejects.toThrow("UNAVAILABLE");
      for (let i = 0; i < 1080; i++) r.tick();
      expect(room.state.result?.reason).toBe("vote");
      await r.flush();
      expect(room.persistence).toBe("pending");
    } finally {
      if (stopped)
        await exec(ctl!, [
          "-D",
          directory!,
          "-l",
          directory! + "/outage-restart.log",
          "-w",
          "start",
        ]);
    }
    try {
      await expect
        .poll(
          async () => {
            await r.flush();
            return room.persistence;
          },
          { timeout: 10000, interval: 200 },
        )
        .toBe("saved");
      expect((await repo.history(room.id, sessions[0]!.id))?.status).toBe(
        "finished",
      );
      await repo.pool.query("DELETE FROM matches WHERE id=$1", [room.id]);
    } finally {
      await repo.close();
    }
  },
);
