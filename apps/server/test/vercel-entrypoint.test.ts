import { spawn, type ChildProcess } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const fastifyImport =
  /(?:from|require|import)\s*(?:\(\s*)?["']fastify["']\s*(?:\))?/;
const candidateNames = [
  "app",
  "index",
  "server",
  "src/app",
  "src/index",
  "src/server",
];
const candidateExtensions = ["js", "cjs", "mjs", "ts", "cts", "mts"];

function detectVercelFastifyEntrypoint(): string {
  const files = new Set(
    candidateNames.flatMap((name) =>
      candidateExtensions.map((extension) => `${name}.${extension}`),
    ),
  );
  const existing = [...files].filter((relativePath) => {
    try {
      readFileSync(join(serverRoot, relativePath));
      return true;
    } catch {
      return false;
    }
  });
  const matching = existing.filter((relativePath) =>
    fastifyImport.test(readFileSync(join(serverRoot, relativePath), "utf8")),
  );
  if (matching.length === 0) {
    throw new Error(
      `No Vercel Fastify entrypoint found. Existing candidates: ${existing.join(", ") || "(none)"}`,
    );
  }
  return matching[0]!;
}

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      if (!address || typeof address === "string") {
        probe.close();
        reject(new Error("Could not allocate a test port."));
        return;
      }
      const { port } = address;
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
    probe.on("error", reject);
  });
}

async function waitForHealth(port: number, timeoutMs: number): Promise<number> {
  const started = Date.now();
  let lastError: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      return response.status;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Timed out waiting for /health.");
}

describe("Vercel Fastify entrypoint", () => {
  let child: ChildProcess | undefined;

  afterEach(() => {
    child?.kill("SIGTERM");
    child = undefined;
  });

  it("starts listening from the file Vercel auto-detects", async () => {
    const entrypoint = detectVercelFastifyEntrypoint();
    const port = await freePort();
    child = spawn(
      process.execPath,
      ["--import", "tsx", join(serverRoot, entrypoint)],
      {
        cwd: serverRoot,
        env: {
          ...process.env,
          VERCEL: "1",
          PORT: String(port),
          HOST: "127.0.0.1",
          NODE_ENV: "test",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    const status = await waitForHealth(port, 4000);
    expect(entrypoint).toBe("src/app.ts");
    expect(status).toBe(200);
  });

  it("keeps createApp importable without starting a server", async () => {
    const module = await import("../src/create-app.js");
    expect(typeof module.createApp).toBe("function");
    expect(readdirSync(join(serverRoot, "src"))).toContain("create-app.ts");
  });
});
