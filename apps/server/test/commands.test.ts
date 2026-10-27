import { it, expect } from "vitest";
import { Runtime } from "../src/runtime.js";
import { MemoryRepository } from "../src/repository.js";
import { config } from "@politics/content";
const session = (id: string) => ({
  id,
  tokenHash: id,
  expiresAt: Date.now() + 1e6,
});
async function playing() {
  const r = new Runtime(new MemoryRepository(), [config]);
  await r.initialize();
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
      connectionEpoch: c.epoch,
      commandId: "ready",
      command: { type: "ready" },
    });
  r.tick();
  return { r, room, a, b };
}
function envelope(
  id: string,
  epoch: number,
  commandId: string,
  command: unknown,
  expectedSlotRevision?: number,
) {
  return {
    protocolVersion: 1,
    matchId: id,
    connectionEpoch: epoch,
    commandId,
    command,
    ...(expectedSlotRevision !== undefined ? { expectedSlotRevision } : {}),
  };
}
it("same commandId from both candidates has independent results and no duplicate expense", async () => {
  const { r, room, a, b } = await playing();
  const rev = room.state.candidates[0]!.slots.candidate.revision;
  const x = envelope(
    room.id,
    a.epoch,
    "same",
    { type: "startAction", slot: "candidate", action: { kind: "recover" } },
    rev,
  );
  const y = envelope(
    room.id,
    b.epoch,
    "same",
    { type: "startAction", slot: "candidate", action: { kind: "outreach" } },
    rev,
  );
  expect(r.command(room.id, a.candidateId, a.epoch, x).status).toBe("accepted");
  expect(r.command(room.id, b.candidateId, b.epoch, y).status).toBe("accepted");
  r.tick();
  expect(r.receipts(room.id, a.candidateId, a.epoch, ["same"])[0]!.status).toBe(
    "applied",
  );
  expect(r.receipts(room.id, b.candidateId, b.epoch, ["same"])[0]!.status).toBe(
    "rejected",
  );
  const funds = room.state.candidates[0]!.funds;
  expect(r.command(room.id, a.candidateId, a.epoch, x).status).toBe("applied");
  expect(room.state.candidates[0]!.funds).toBe(funds);
});
it("same-boundary stale revision cannot charge twice or replace newer action", async () => {
  const { r, room, a } = await playing();
  for (const id of ["x", "y"])
    r.command(
      room.id,
      a.candidateId,
      a.epoch,
      envelope(
        room.id,
        a.epoch,
        id,
        { type: "startAction", slot: "candidate", action: { kind: "recover" } },
        0,
      ),
    );
  r.tick();
  expect(
    r
      .receipts(room.id, a.candidateId, a.epoch, ["x", "y"])
      .map((r) => r.status),
  ).toEqual(["applied", "rejected"]);
  expect(room.state.candidates[0]!.funds).toBe(5644);
});
it("blocks foreign matches and limits sustained malformed or valid command traffic", async () => {
  const { r, room, a } = await playing();
  expect(
    r.command(
      room.id,
      a.candidateId,
      a.epoch,
      envelope("foreign", a.epoch, "bad", { type: "ready" }),
    ).code,
  ).toBe("FORBIDDEN");
  for (let i = 0; i < 11; i++)
    r.command(
      room.id,
      a.candidateId,
      a.epoch,
      envelope(room.id, a.epoch, `rate-${i}`, { type: "ready" }),
    );
  expect(
    r.command(
      room.id,
      a.candidateId,
      a.epoch,
      envelope(room.id, a.epoch, "rate-last", { type: "ready" }),
    ).code,
  ).toBe("RATE_LIMIT");
});
