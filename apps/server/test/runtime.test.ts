import { describe, it, expect } from "vitest";
import { Runtime } from "../src/runtime.js";
import { MemoryRepository } from "../src/repository.js";
import { config } from "@politics/content";
import { buildPlayerView } from "../src/views.js";
const session = (id: string) => ({
  id,
  tokenHash: id,
  expiresAt: Date.now() + 10000,
});
async function joined() {
  const r = new Runtime(new MemoryRepository(), [config]);
  await r.initialize();
  const room = await r.createRoom(session("a"), {
    scenarioId: config.scenarioId,
    name: "だれでも歓迎",
    visibility: "public",
  });
  await r.joinRoom(session("b"), room.id);
  return { r, room };
}
describe("runtime authorization and idempotence", () => {
  it("checks epochs before cache and rejects reused seat sockets", async () => {
    const { r, room } = await joined();
    const a = r.connect(room.id, "a");
    const envelope = {
      protocolVersion: 1,
      matchId: room.id,
      commandId: "x",
      connectionEpoch: a.epoch,
      command: { type: "ready" },
    };
    expect(r.command(room.id, a.candidateId, a.epoch, envelope).status).toBe(
      "accepted",
    );
    r.tick();
    expect(r.command(room.id, a.candidateId, a.epoch, envelope).status).toBe(
      "applied",
    );
    const newer = r.connect(room.id, "a");
    expect(r.command(room.id, a.candidateId, a.epoch, envelope).code).toBe(
      "STALE_CONNECTION",
    );
    r.disconnect(room.id, a.candidateId, a.epoch);
    expect(room.connected.has(a.candidateId)).toBe(true);
    expect(newer.epoch).toBeGreaterThan(a.epoch);
  });
  it("requires revision for slot commands", async () => {
    const { r, room } = await joined();
    const a = r.connect(room.id, "a");
    const x = {
      protocolVersion: 1,
      matchId: room.id,
      commandId: "x",
      connectionEpoch: a.epoch,
      command: { type: "stopAction", slot: "candidate" },
    };
    expect(r.command(room.id, a.candidateId, a.epoch, x).code).toBe(
      "SLOT_REVISION_REQUIRED",
    );
  });
  it("does not leak opponent private values or internal content", async () => {
    const { r, room } = await joined();
    const a = r.connect(room.id, "a");
    room.state.candidates[1]!.funds = 987654;
    const view = buildPlayerView(room.state, {
      matchId: room.id,
      candidateId: a.candidateId,
      connectionEpoch: a.epoch,
      persistence: "volatile",
    });
    const encoded = JSON.stringify(view);
    expect(encoded).not.toContain("987654");
    for (const field of [
      "ratings",
      "weights",
      "voters",
      "seed",
      "newsId",
      "travelDestination",
    ])
      expect(encoded).not.toContain('"' + field + '"');
    expect(view.review).toBeNull();
  });
  it("pauses preparation during maintenance and invalidates stalled campaigns", async () => {
    const { r, room } = await joined();
    r.maintenance = true;
    r.tick();
    expect(room.state.preparationElapsed).toBe(0);
    r.stall();
    expect(room.state.result?.reason).toBe("invalid");
  });
});
