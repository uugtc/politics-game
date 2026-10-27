import { beforeAll, afterAll, it, expect } from "vitest";
import { PostgresRepository } from "../../apps/server/src/postgres.js";
import { Runtime } from "../../apps/server/src/runtime.js";
import { replayRecordedMatch } from "../../apps/server/src/replay.js";
import { config } from "@politics/content";
import { randomUUID } from "node:crypto";
let repo: PostgresRepository;
const uri = process.env.DATABASE_URL;
beforeAll(async () => {
  if (!uri)
    throw Error(
      "DATABASE_URL is required: integration tests must use a real PostgreSQL database",
    );
  repo = new PostgresRepository(uri);
  await repo.initialize("integration-initial");
});
afterAll(async () => {
  await repo?.close();
});
it("migrates repeatedly, expires sessions, transactions preserve one result, and replays a match", async () => {
  const r = new Runtime(repo, [config]);
  await r.initialize();
  const ids = [randomUUID(), randomUUID()];
  const sessions = ids.map((id) => ({
    id,
    tokenHash: randomUUID(),
    expiresAt: Date.now() + 1e6,
  }));
  for (const s of sessions) await repo.saveSession(s);
  expect(await repo.findSession(sessions[0]!.tokenHash, Date.now())).toEqual(
    sessions[0],
  );
  expect(
    await repo.findSession(sessions[0]!.tokenHash, sessions[0]!.expiresAt),
  ).toBeNull();
  const room = await r.createRoom(sessions[0]!, {
    scenarioId: config.scenarioId,
    name: "だれでも歓迎",
    visibility: "public",
  });
  await r.joinRoom(sessions[1]!, room.id);
  const connections = sessions.map((s) => r.connect(room.id, s.id));
  r.tick();
  for (const c of connections)
    r.command(room.id, c.candidateId, c.epoch, {
      protocolVersion: 1,
      matchId: room.id,
      commandId: "ready",
      connectionEpoch: c.epoch,
      command: { type: "ready" },
    });
  r.tick();
  for (let i = 0; i < 1080; i++) r.tick();
  await r.flush();
  expect(room.persistence).toBe("saved");
  const record = (await repo.history(room.id, sessions[0]!.id))!;
  expect(record.status).toBe("finished");
  expect(replayRecordedMatch(record).result).toEqual(room.state.result);
  expect(await repo.history(room.id, "intruder")).toBeNull();
  await repo.saveMatch(record);
  await repo.saveMatch(record);
  const count = await repo.pool.query(
    "SELECT count(*)::int AS n FROM match_results WHERE match_id=$1",
    [room.id],
  );
  expect(count.rows[0].n).toBe(1);
  await repo.pool.query("DELETE FROM matches WHERE id=$1", [room.id]);
});
it("new process invalidates unfinished matches without declaring a loser and removes retained data", async () => {
  const first = new Runtime(repo, [config]);
  await first.initialize();
  const id = randomUUID(),
    s = { id, tokenHash: randomUUID(), expiresAt: Date.now() - 1 };
  await repo.saveSession(s);
  const room = await first.createRoom(s, {
    scenarioId: config.scenarioId,
    name: "だれでも歓迎",
    visibility: "private",
  });
  const second = new Runtime(repo, [config]);
  await second.initialize();
  const stored = (await repo.history(room.id, id))!;
  expect(stored.status).toBe("invalid");
  expect(stored.views).toBeNull();
  await repo.pool.query("UPDATE matches SET updated_at=$2 WHERE id=$1", [
    room.id,
    Date.now() - 31 * 86400_000,
  ]);
  await repo.cleanup(Date.now());
  expect(await repo.history(room.id, id)).toBeNull();
  expect(await repo.findSession(s.tokenHash, 0)).toBeNull();
});
