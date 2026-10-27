import { it, expect } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { io, type Socket } from "socket.io-client";
import { PostgresRepository } from "../../apps/server/src/postgres.js";
import type { PlayerView } from "@politics/protocol";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => Promise<boolean>, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      if (await check()) return;
    } catch {}
    await pause(100);
  }
  throw Error("Timed out waiting for test process");
}
async function unusedPort() {
  const s = createServer();
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const address = s.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve) => s.close(() => resolve()));
  return port;
}
async function stop(child: ChildProcess, signal: NodeJS.Signals) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const done = new Promise<void>((resolve) =>
    child.once("exit", () => resolve()),
  );
  child.kill(signal);
  await done;
}
it("SIGKILL and a fresh server process invalidate the prior election without inventing a loser", async () => {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
  const port = await unusedPort(),
    origin = `http://127.0.0.1:${port}`,
    repo = new PostgresRepository(process.env.DATABASE_URL);
  let child: ChildProcess | undefined;
  const sockets: Socket[] = [];
  let matchId = "";
  const start = async () => {
    const p = spawn(
      process.execPath,
      ["--import", "tsx", "apps/server/src/main.ts"],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: "development",
          HOST: "127.0.0.1",
          PORT: String(port),
          PUBLIC_ORIGIN: origin,
        },
        stdio: "ignore",
      },
    );
    await until(async () => {
      if (p.exitCode !== null) throw Error("Server startup failed");
      return (await fetch(origin + "/health")).ok;
    });
    return p;
  };
  try {
    child = await start();
    const cookies: string[] = [];
    for (let i = 0; i < 2; i++) {
      const response = await fetch(origin + "/api/session");
      expect(response.ok).toBe(true);
      cookies.push(response.headers.getSetCookie()[0]!.split(";")[0]!);
    }
    const post = async (cookie: string, path: string, data: unknown) =>
      fetch(origin + path, {
        method: "POST",
        headers: { cookie, Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
    const made = await post(cookies[0]!, "/api/rooms", {
      name: "だれでも歓迎",
      scenarioId: "employment",
      visibility: "public",
    });
    expect(made.status).toBe(201);
    matchId = (await made.json()).matchId;
    expect((await post(cookies[1]!, `/api/rooms/${matchId}/join`, {})).ok).toBe(
      true,
    );
    const views: (PlayerView | null)[] = [null, null];
    for (let i = 0; i < 2; i++) {
      const socket = io(origin, {
        auth: { matchId },
        transports: ["websocket"],
        extraHeaders: { Origin: origin, Cookie: cookies[i]! },
        reconnection: false,
      });
      sockets.push(socket);
      socket.on("view", (view) => {
        views[i] = view;
      });
      await until(async () => views[i] !== null);
      socket.emit("command", {
        protocolVersion: 1,
        matchId,
        commandId: "ready",
        connectionEpoch: views[i]!.connectionEpoch,
        command: { type: "ready" },
      });
    }
    await until(async () => views.every((v) => v?.phase === "campaign"));
    await until(
      async () =>
        (
          await repo.pool.query("SELECT status FROM matches WHERE id=$1", [
            matchId,
          ])
        ).rows[0]?.status === "campaign",
    );
    await stop(child, "SIGKILL");
    child = undefined;
    for (const socket of sockets) socket.disconnect();
    child = await start();
    const resumed = await post(cookies[0]!, `/api/rooms/${matchId}/join`, {});
    expect(resumed.status).toBe(410);
    expect((await resumed.json()).code).toBe("MATCH_INVALIDATED");
    const history = await fetch(origin + `/api/matches/${matchId}/history`, {
      headers: { cookie: cookies[0]! },
    });
    expect(await history.json()).toMatchObject({
      status: "invalid",
      view: null,
    });
    const stored = await repo.pool.query(
      "SELECT status FROM matches WHERE id=$1",
      [matchId],
    );
    expect(stored.rows[0].status).toBe("invalid");
    expect(
      (
        await repo.pool.query(
          "SELECT count(*)::int AS n FROM match_results WHERE match_id=$1",
          [matchId],
        )
      ).rows[0].n,
    ).toBe(0);
  } finally {
    for (const socket of sockets) socket.disconnect();
    if (child) await stop(child, "SIGTERM");
    if (matchId)
      await repo.pool.query("DELETE FROM matches WHERE id=$1", [matchId]);
    await repo.close();
  }
});
