import { pathToFileURL } from "node:url";
import { createApp } from "./app.js";
import { MemoryRepository } from "./repository.js";
import { PostgresRepository } from "./postgres.js";

const onVercel = Boolean(process.env.VERCEL);

export async function startServer() {
  const production = process.env.NODE_ENV === "production";
  const databaseUrl = process.env.DATABASE_URL;
  if (production && !databaseUrl)
    throw new Error("Production requires DATABASE_URL.");
  const repository = databaseUrl
    ? new PostgresRepository(databaseUrl)
    : new MemoryRepository();
  const server = await createApp({
    repository,
    ...(process.env.PUBLIC_ORIGIN ? { origin: process.env.PUBLIC_ORIGIN } : {}),
    ...(process.env.ADMIN_TOKEN ? { adminToken: process.env.ADMIN_TOKEN } : {}),
  });
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? (onVercel ? "0.0.0.0" : "127.0.0.1");
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT must be between 1 and 65535.");
  await server.app.listen({ port, host });

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    server.runtime.maintenance = true;
    const activeMatches = server.runtime.activeCount;
    if (activeMatches > 0)
      process.stderr.write(
        `Shutdown requested with ${activeMatches} active match(es); new matches are paused.\n`,
      );
    try {
      await server.runtime.flush();
      await server.close();
      process.exitCode = 0;
    } catch {
      process.stderr.write(
        `Server shutdown after ${signal} did not complete cleanly.\n`,
      );
      process.exitCode = 1;
    }
  };
  process.once("SIGTERM", () => {
    void stop("SIGTERM");
  });
  process.once("SIGINT", () => {
    void stop("SIGINT");
  });
  return server;
}

const entry = process.argv[1];
const executedDirectly =
  entry !== undefined && import.meta.url === pathToFileURL(entry).href;

if (executedDirectly || onVercel) {
  void startServer().catch(() => {
    process.stderr.write(
      "Server failed to start. Check configuration and database availability.\n",
    );
    process.exitCode = 1;
  });
}
