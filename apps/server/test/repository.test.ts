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
});
