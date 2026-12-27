import "fastify";
import { startServer } from "./main.js";

if (process.env.VERCEL) {
  // Do not await: Vercel patches listen() until this module finishes loading.
  void startServer().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Server failed to start: ${message}\n`);
    process.exitCode = 1;
  });
}
