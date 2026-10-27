import { it, expect, vi } from "vitest";
import { Runtime } from "../src/runtime.js";
import { MemoryRepository } from "../src/repository.js";
import { config } from "@politics/content";
const session = { id: "a", tokenHash: "hash", expiresAt: Date.now() + 1e6 };
it("keeps an occupied waiting room and expires it only after 30 unoccupied minutes", async () => {
  vi.useFakeTimers();
  try {
    const r = new Runtime(new MemoryRepository(), [config]);
    await r.initialize();
    const room = await r.createRoom(session, {
      name: "だれでも歓迎",
      scenarioId: config.scenarioId,
      visibility: "public",
    });
    const c = r.connect(room.id, session.id);
    vi.advanceTimersByTime(31 * 60_000);
    r.tick();
    expect(room.state.phase).toBe("preparation");
    r.disconnect(room.id, c.candidateId, c.epoch);
    vi.advanceTimersByTime(29 * 60_000);
    r.tick();
    expect(room.state.phase).toBe("preparation");
    vi.advanceTimersByTime(60_000);
    r.tick();
    expect(room.state.result?.reason).toBe("invalid");
  } finally {
    vi.useRealTimers();
  }
});
it("closing own single-seat waiting room frees the session but never another seat", async () => {
  const r = new Runtime(new MemoryRepository(), [config]);
  await r.initialize();
  const room = await r.createRoom(session, {
    name: "だれでも歓迎",
    scenarioId: config.scenarioId,
    visibility: "public",
  });
  expect(() => r.leaveWaitingRoom(room.id, "other")).toThrow("FORBIDDEN");
  r.leaveWaitingRoom(room.id, session.id);
  expect(r.activeMatch(session.id)).toBeUndefined();
  expect(room.state.result?.reason).toBe("invalid");
});
