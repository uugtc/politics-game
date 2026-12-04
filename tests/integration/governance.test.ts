import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { PostgresRepository } from "../../apps/server/src/postgres.js";
import { GovernanceRuntime } from "../../apps/server/src/governance/runtime.js";

it("persists a governing match, receipts and private ownership across a fresh runtime", async () => {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
  const repo = new PostgresRepository(process.env.DATABASE_URL);
  let matchId = "";
  try {
    await repo.initialize(randomUUID());
    const runtime = new GovernanceRuntime(repo, () => true);
    await runtime.initialize();
    const sessionId = randomUUID();
    const room = await runtime.createRoom(sessionId, { name: "復旧検証", humanSeats: 1, visibility: "private" }); matchId = room.id;
    await runtime.startRoom(sessionId, room.id);
    const connected = await runtime.connect(room.id, sessionId);
    const input = { commandId: randomUUID(), connectionEpoch: connected.epoch, command: { type: "ready" } };
    expect((await runtime.command(room.id, connected.partyId, connected.epoch, input)).status).toBe("applied");
    await runtime.advance(450);
    const durable = structuredClone(runtime.rooms.get(room.id)!);
    expect(durable.state.phase).toBe("governing");
    // Revision guards must reject an older save rather than replace a later turn.
    await expect(repo.saveGovernance({ ...durable, revision: durable.revision - 1 })).rejects.toThrow("STALE_SNAPSHOT");
    const restored = new GovernanceRuntime(repo, () => true); await restored.initialize();
    expect(restored.view(room.id, connected.partyId).elapsed).toBe(durable.state.elapsed);
    expect(restored.view(room.id, connected.partyId).city).toEqual(runtime.view(room.id, connected.partyId).city);
    await expect(restored.connect(room.id, randomUUID())).rejects.toThrow("FORBIDDEN");
    const reconnected = await restored.connect(room.id, sessionId);
    expect(reconnected.partyId).toBe(connected.partyId);
    expect(reconnected.epoch).toBeGreaterThan(connected.epoch);
    expect(restored.receipts(room.id, reconnected.partyId, reconnected.epoch, [input.commandId])[0]!.status).toBe("applied");
    await restored.leaveRoom(sessionId, room.id);
    const again = new GovernanceRuntime(repo, () => true); await again.initialize();
    expect(again.view(room.id, connected.partyId).cancelled).toBe(true);
    expect(again.lobby(sessionId).resumeMatchId).toBeNull();
  } finally {
    if (matchId) await repo.pool.query("DELETE FROM governance_snapshots WHERE id=$1", [matchId]);
    await repo.close();
  }
});
