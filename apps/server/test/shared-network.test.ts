import { it, expect } from "vitest";
import { createApp } from "../src/create-app.js";
it("allows twenty guests on one shared network while bounding abusive session issuance", async () => {
  const s = await createApp({ autoStart: false });
  try {
    for (let i = 0; i < 20; i++)
      expect(
        (await s.app.inject({ method: "GET", url: "/api/session" })).statusCode,
      ).toBe(200);
    for (let i = 20; i < 120; i++)
      await s.app.inject({ method: "GET", url: "/api/session" });
    expect(
      (await s.app.inject({ method: "GET", url: "/api/session" })).statusCode,
    ).toBe(429);
  } finally {
    await s.close();
  }
});
