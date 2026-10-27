import { it, expect } from "vitest";
import { createHash } from "node:crypto";
import { Sessions } from "../src/auth/sessions.js";
import { MemoryRepository } from "../src/repository.js";
it("retains unexpired authenticated sessions across a temporary database outage", async () => {
  const repo = new MemoryRepository(),
    token = "a".repeat(64),
    hash = createHash("sha256").update(token).digest("hex");
  await repo.saveSession({
    id: "authenticated",
    tokenHash: hash,
    expiresAt: Date.now() + 10000,
  });
  const s = new Sessions(repo, false);
  expect((await s.resolve(token))?.id).toBe("authenticated");
  repo.findSession = async () => {
    throw Error("DB stopped");
  };
  expect((await s.resolve(token))?.id).toBe("authenticated");
});
