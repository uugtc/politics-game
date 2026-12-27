import { describe, it, expect } from "vitest";
import { MemoryRepository } from "../src/repository.js";
describe("repository", () => {
  it("expires sessions and stores only token hashes", async () => {
    const repo = new MemoryRepository();
    await repo.saveSession({ id: "s", tokenHash: "hash", expiresAt: 100 });
    expect(await repo.findSession("hash", 99)).toMatchObject({ id: "s" });
    expect(await repo.findSession("hash", 100)).toBeNull();
    expect(await repo.findSession("raw-secret", 0)).toBeNull();
  });
  it("does not return another participant history", async () => {
    const repo = new MemoryRepository();
    expect(await repo.history("missing", "intruder")).toBeNull();
  });
  it("stores a bot seat without a session and still finds the human history", async () => {
    const repo = new MemoryRepository();
    await repo.createMatch({
      id: "m1",
      runId: "run",
      createdAt: 1,
      updatedAt: 1,
      status: "waiting",
      config: { rulesVersion: "2.0.0" } as never,
      seed: 7,
      seats: [{ candidateId: "candidate1", sessionId: "human", bot: false }],
      inputs: [],
      elapsedTicks: 0,
      views: null,
    });
    await repo.addSeat("m1", {
      candidateId: "candidate2",
      sessionId: null,
      bot: true,
    });
    const saved = await repo.history("m1", "human");
    expect(saved?.seats).toEqual([
      { candidateId: "candidate1", sessionId: "human", bot: false },
      { candidateId: "candidate2", sessionId: null, bot: true },
    ]);
    expect(await repo.history("m1", "missing")).toBeNull();
  });
});
