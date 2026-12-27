// Test process only. This file is never imported by the application or Docker image.
import { createApp } from "../../apps/server/src/create-app.js";
import { MemoryRepository } from "../../apps/server/src/repository.js";
import { scenarios, mayorScenarios } from "../../packages/content/src/index.js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
async function main() {
  if (process.env.NODE_ENV === "production")
    throw Error("Test harness cannot run in production");
  const repo = new MemoryRepository(),
    server = await createApp({
      configs: process.env.MAYOR_E2E === "1" ? mayorScenarios : scenarios,
      repository: repo,
      autoStart: false,
      origin: "http://127.0.0.1:5211",
    });
  server.app.post("/__test/advance", async (request) => {
    const n = (request.body as { seconds: number }).seconds;
    if (!Number.isInteger(n) || n < 0 || n > 1200)
      throw Error("invalid tick count");
    const notify = server.runtime.onUpdate;
    server.runtime.onUpdate = () => {};
    try {
      for (let i = 0; i < n; i++) server.runtime.tick();
    } finally {
      server.runtime.onUpdate = notify;
    }
    await server.runtime.flush();
    for (const room of server.runtime.rooms.values()) notify(room);
    return { ok: true };
  });
  server.app.post("/__test/governance/advance", async (request) => {
    const seconds = (request.body as { seconds: number }).seconds;
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 3000) throw Error("invalid tick count");
    await server.governance.advance(seconds);
    await server.governance.flush();
    return { ok: true };
  });
  server.app.get("/__test/status", async () => ({
    rooms: [...server.runtime.rooms.values()].map((r) => ({
      id: r.id,
      queue: r.queue.filter((i) => i.command.type !== "connection").length,
      connected: [...r.connected],
      phase: r.state.phase,
      elapsed: r.state.elapsed,
      epochs: Object.fromEntries(r.epochs),
    })),
  }));
  server.app.post("/__test/guest", async (_req, reply) => {
    const token = randomBytes(32).toString("hex");
    await repo.saveSession({
      id: randomUUID(),
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: Date.now() + 86400_000,
    });
    reply.setCookie("kawase_session", token, {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
    });
    return { ok: true };
  });
  await server.app.listen({ port: 3211, host: "127.0.0.1" });
  const stop = () => void server.close();
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
void main();
