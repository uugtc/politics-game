import { it, expect } from "vitest";
import { Runtime } from "../src/runtime.js";
import { MemoryRepository } from "../src/repository.js";
import { config } from "@politics/content";
class FailingRepository extends MemoryRepository {
  broken = false;
  override async ping() {
    if (this.broken) throw Error("database offline");
  }
  override async saveMatch(m: Parameters<MemoryRepository["saveMatch"]>[0]) {
    if (this.broken) throw Error("database offline");
    return super.saveMatch(m);
  }
}
const session = (id: string) => ({
  id,
  tokenHash: id,
  expiresAt: Date.now() + 1e6,
});
it("existing election continues during outage, new admission blocks, save retries after recovery", async () => {
  const repo = new FailingRepository(),
    r = new Runtime(repo, [config]);
  await r.initialize();
  const room = await r.createRoom(session("a"), {
    name: "だれでも歓迎",
    scenarioId: config.scenarioId,
    visibility: "public",
  });
  await r.joinRoom(session("b"), room.id);
  for (const c of room.state.candidates) c.ready = true;
  r.tick();
  repo.broken = true;
  await r.flush();
  expect(r.accepting).toBe(false);
  await expect(
    r.createRoom(session("c"), {
      name: "だれでも歓迎",
      scenarioId: config.scenarioId,
      visibility: "public",
    }),
  ).rejects.toThrow("UNAVAILABLE");
  r.tick();
  expect(room.state.elapsed).toBe(1);
  r.stall();
  await r.flush();
  expect(room.persistence).not.toBe("saved");
  repo.broken = false;
  await r.flush();
  expect((await repo.history(room.id, "a"))!.status).toBe("invalid");
  expect(r.accepting).toBe(true);
});
it("restart invalidates prior active matches with no competitive loser", async () => {
  const repo = new MemoryRepository();
  let r = new Runtime(repo, [config]);
  await r.initialize();
  const room = await r.createRoom(session("a"), {
    name: "だれでも歓迎",
    scenarioId: config.scenarioId,
    visibility: "public",
  });
  r = new Runtime(repo, [config]);
  await r.initialize();
  const history = await repo.history(room.id, "a");
  expect(history?.status).toBe("invalid");
  expect(history?.views).toBeNull();
});
it("invalidates a match if unpersisted input exceeds 2MiB, without producing a winner", async () => {
  const repo = new FailingRepository(),
    r = new Runtime(repo, [config]);
  await r.initialize();
  const room = await r.createRoom(session("limit-a"), {
    name: "だれでも歓迎",
    scenarioId: config.scenarioId,
    visibility: "public",
  });
  await r.joinRoom(session("limit-b"), room.id);
  for (const c of room.state.candidates) c.ready = true;
  r.tick();
  room.inputs = Array.from({ length: 12000 }, (_, i) => ({
    candidateId: "candidate1",
    commandId: `buffer-${i}`,
    applyAt: i,
    command: { type: "acceptFunding" as const, organizationId: "x".repeat(80) },
  }));
  repo.broken = true;
  r.tick();
  expect(room.state.result?.reason).toBe("invalid");
  expect(room.state.result?.winners).toEqual([]);
  expect(room.persistence).not.toBe("saved");
});
