/** Real-time harness: default 30 minutes, 10 matches, 20 actual Socket.IO connections.
 * Artificial 50ms uplink + 50ms downlink is added to command-to-authoritative-view latency.
 * Uses an isolated server and optional test database; never changes production time or exposes controls.
 */
import { PostgresRepository } from "../../apps/server/src/postgres.js";
import { createApp } from "../../apps/server/src/create-app.js";
import { MemoryRepository } from "../../apps/server/src/repository.js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import type { PlayerView, GameCommand, Receipt } from "@politics/protocol";
async function runLoad() {
  const durationSeconds = Number(process.env.LOAD_SECONDS ?? 1800),
    matchCount = Number(process.env.LOAD_MATCHES ?? 10),
    port = Number(process.env.LOAD_PORT ?? 3102);
  console.log("load: starting isolated server");
  const origin = `http://127.0.0.1:${port}`,
    repo = process.env.DATABASE_URL
      ? new PostgresRepository(process.env.DATABASE_URL)
      : new MemoryRepository(),
    server = await createApp({ repository: repo, origin });
  await server.app.listen({ port, host: "127.0.0.1" });
  console.log("load: server listening");
  const start = performance.now(),
    samples: number[] = [],
    memory: { at: number; rss: number; heap: number }[] = [],
    clients: { socket: Socket; view: PlayerView | null }[] = [];
  let receivedBytes = 0,
    sentBytes = 0,
    failed = 0,
    applied = 0,
    lagMax = 0,
    last = performance.now(),
    unexpectedDisconnects = 0,
    connectionErrors = 0,
    minimumConnections = matchCount * 2,
    closing = false;
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  function send(client: (typeof clients)[number], command: GameCommand) {
    const view = client.view;
    if (!view || !client.socket.connected) return;
    const commandId = randomUUID(),
      began = performance.now();
    const envelope = {
      protocolVersion: 1,
      matchId: view.matchId,
      commandId,
      connectionEpoch: view.connectionEpoch,
      ...("slot" in command
        ? { expectedSlotRevision: view.self.slots[command.slot].revision }
        : {}),
      command,
    };
    sentBytes += Buffer.byteLength(JSON.stringify(envelope));
    setTimeout(
      () =>
        client.socket.emit("command", envelope, (receipt: Receipt) => {
          if (receipt.status === "rejected") failed++;
        }),
      50,
    );
    const done = (receipt: Receipt) => {
      if (receipt.commandId !== commandId) return;
      client.socket.off("receipt", done);
      if (receipt.status !== "applied") {
        failed++;
        return;
      }
      const onView = () => {
        client.socket.off("view", onView);
        setTimeout(() => {
          samples.push(performance.now() - began);
          applied++;
        }, 50);
      };
      client.socket.on("view", onView);
    };
    client.socket.on("receipt", done);
  }
  try {
    for (let m = 0; m < matchCount; m++) {
      console.log(`load: provisioning match ${m + 1}/${matchCount}`);
      const provision = async () => {
        const token = randomBytes(32).toString("hex"),
          session = {
            id: randomUUID(),
            tokenHash: createHash("sha256").update(token).digest("hex"),
            expiresAt: Date.now() + 3600_000,
          };
        await repo.saveSession(session);
        return { token, session };
      };
      const first = await provision(),
        second = await provision();
      const room = await server.runtime.createRoom(first.session, {
        name: "だれでも歓迎",
        visibility: "private",
        scenarioId: "employment",
      });
      await server.runtime.joinRoom(second.session, room.id, room.inviteCode);
      for (const p of [first, second]) {
        const socket = io(origin, {
          auth: { matchId: room.id },
          transports: ["websocket"],
          extraHeaders: { Origin: origin, Cookie: `kawase_session=${p.token}` },
          reconnection: false,
          autoConnect: false,
        });
        const client = { socket, view: null as PlayerView | null };
        clients.push(client);
        socket.on("disconnect", () => {
          if (!closing && client.view?.phase !== "finished")
            unexpectedDisconnects++;
        });
        socket.on("connect_error", () => connectionErrors++);
        socket.on("view", (v: PlayerView) => {
          receivedBytes += Buffer.byteLength(JSON.stringify(v));
          client.view = v;
        });
        socket.connect();
        await new Promise<void>((resolve, reject) => {
          socket.once("connect", resolve);
          socket.once("connect_error", reject);
        });
      }
    }
    console.log(`load: ${clients.length} sockets connected`);
    const sampler = setInterval(() => {
      const now = performance.now();
      lagMax = Math.max(lagMax, now - last - 1000);
      last = now;
      minimumConnections = Math.min(
        minimumConnections,
        clients.filter((c) => c.socket.connected).length,
      );
      memory.push({
        at: (now - start) / 1000,
        rss: process.memoryUsage().rss,
        heap: process.memoryUsage().heapUsed,
      });
    }, 1000);
    await pause(1000);
    for (const client of clients) send(client, { type: "ready" });
    let lastCommand = 0;
    while ((performance.now() - start) / 1000 < durationSeconds) {
      const elapsed = (performance.now() - start) / 1000;
      if (elapsed - lastCommand >= 15) {
        lastCommand = elapsed;
        for (const client of clients) {
          if (client.view?.phase === "campaign")
            send(client, {
              type: "startAction",
              slot: "candidate",
              action: { kind: "fundraise" },
            });
          // Keep all sockets connected after vote. Deliberate reconnects would
          // violate the continuous-connection measurement; E2E covers reconnects.
        }
      }
      await pause(250);
    }
    // A host sleep may resume the loop before the sampler timer gets its turn.
    // Include that last gap instead of reporting a misleadingly small lag.
    lagMax = Math.max(lagMax, performance.now() - last - 1000);
    clearInterval(sampler);
    samples.sort((a, b) => a - b);
    const p95 =
      samples[Math.max(0, Math.ceil(samples.length * 0.95) - 1)] ?? null;
    const report = {
      startedAt: new Date(
        Date.now() - (performance.now() - start),
      ).toISOString(),
      durationSeconds: (performance.now() - start) / 1000,
      matchCount,
      connections: clients.length,
      minimumConnections,
      unexpectedDisconnects,
      connectionErrors,
      outcomes: [...server.runtime.rooms.values()].map((r) => ({
        phase: r.state.phase,
        reason: r.state.result?.reason ?? null,
      })),
      simulatedRttMs: 100,
      appliedCommands: applied,
      rejectedCommands: failed,
      latencyP95Ms: p95,
      latencyMaxMs: samples.at(-1),
      lagMaxMs: lagMax,
      receivedBytes,
      sentBytes,
      bytesPerSecond: receivedBytes / ((performance.now() - start) / 1000),
      rssInitial: memory[0]?.rss,
      rssFinal: memory.at(-1)?.rss,
      rssMax: Math.max(...memory.map((m) => m.rss)),
      stalls: server.runtime.metrics.stalls,
      persistence: repo.persistence,
      samples: memory,
    };
    await mkdir("docs/verification", { recursive: true });
    await writeFile(
      process.env.LOAD_REPORT ?? "docs/verification/load-result.json",
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify({ ...report, samples: undefined }, null, 2));
    if (
      !samples.length ||
      p95! > 1500 ||
      server.runtime.metrics.stalls ||
      failed ||
      unexpectedDisconnects ||
      connectionErrors ||
      minimumConnections < matchCount * 2
    )
      process.exitCode = 1;
  } finally {
    closing = true;
    for (const c of clients) c.socket.disconnect();
    await server.close();
  }
}
void runLoad().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
