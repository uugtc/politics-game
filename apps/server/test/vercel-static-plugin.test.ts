import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/create-app.js";
import { MemoryRepository, type Repository } from "../src/repository.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const serverRoot = join(repoRoot, "apps/server");
const esbuildBin = join(repoRoot, "node_modules/.bin/esbuild");

describe("Vercel static plugin loading", () => {
  const dirs: string[] = [];
  const servers: Awaited<ReturnType<typeof createApp>>[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it("loads the CommonJS server bundle when require(esm) is disabled", () => {
    const dir = mkdtempSync(join(tmpdir(), "politics-vercel-cjs-"));
    dirs.push(dir);
    const outfile = join(dir, "create-app.cjs");
    const bundled = spawnSync(
      esbuildBin,
      [
        join(serverRoot, "src/create-app.ts"),
        "--bundle",
        "--platform=node",
        "--format=cjs",
        `--outfile=${outfile}`,
        "--external:fastify",
        "--external:@fastify/cookie",
        "--external:@fastify/static",
        "--external:socket.io",
        "--external:pg",
        "--external:zod",
      ],
      { cwd: repoRoot, encoding: "utf8" },
    );
    expect(bundled.status, bundled.stderr).toBe(0);

    const loaded = spawnSync(
      process.execPath,
      [
        "--no-experimental-require-module",
        "-e",
        `const mod = require(${JSON.stringify(outfile)});
         if (typeof mod.createApp !== "function") {
           throw new Error("createApp export missing");
         }`,
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: {
          ...process.env,
          NODE_PATH: join(repoRoot, "node_modules"),
          VERCEL: "1",
        },
      },
    );
    expect(loaded.stderr).not.toContain("ERR_REQUIRE_ESM");
    expect(loaded.status, loaded.stderr).toBe(0);
  });

  it("does not serve the web build from the Vercel server function", async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    const previousVercel = process.env.VERCEL;
    process.env.NODE_ENV = "production";
    process.env.VERCEL = "1";
    try {
      const memory = new MemoryRepository();
      Object.defineProperty(memory, "persistence", { value: "durable" });
      const server = await createApp({
        repository: memory as Repository,
        autoStart: false,
        origin: "https://politics-game-two.vercel.app",
        adminToken: "test-admin-token",
      });
      servers.push(server);
      const health = await server.app.inject({ method: "GET", url: "/health" });
      expect(health.statusCode).toBe(200);
      const home = await server.app.inject({ method: "GET", url: "/" });
      expect(home.statusCode).toBe(404);
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
      if (previousVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
    }
  });
});
