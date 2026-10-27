import { it, expect } from "vitest";
import { Runtime } from "../src/runtime.js";
import { MemoryRepository } from "../src/repository.js";
import { config } from "@politics/content";
import { replayRecordedMatch } from "../src/replay.js";
it("replays applied inputs at their actual boundary including preparation and idle seconds", async () => {
  const repo = new MemoryRepository(),
    r = new Runtime(repo, [config]);
  await r.initialize();
  const session = (id: string) => ({
    id,
    tokenHash: id,
    expiresAt: Date.now() + 1e6,
  });
  const room = await r.createRoom(session("a"), {
    name: "だれでも歓迎",
    scenarioId: config.scenarioId,
    visibility: "public",
  });
  await r.joinRoom(session("b"), room.id);
  const a = r.connect(room.id, "a"),
    b = r.connect(room.id, "b");
  r.tick();
  for (const c of [a, b])
    r.command(room.id, c.candidateId, c.epoch, {
      protocolVersion: 1,
      matchId: room.id,
      commandId: "ready",
      connectionEpoch: c.epoch,
      command: { type: "ready" },
    });
  r.tick();
  r.command(room.id, a.candidateId, a.epoch, {
    protocolVersion: 1,
    matchId: room.id,
    commandId: "raise",
    connectionEpoch: a.epoch,
    expectedSlotRevision: 0,
    command: {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise", repeat: true },
    },
  });
  for (let i = 0; i < 1080; i++) r.tick();
  await r.flush();
  const stored = (await repo.history(room.id, "a"))!;
  expect(replayRecordedMatch(stored).result).toEqual(room.state.result);
  stored.config.rulesVersion = "unknown";
  expect(() => replayRecordedMatch(stored)).toThrow(
    "UNSUPPORTED_RULES_VERSION",
  );
});
