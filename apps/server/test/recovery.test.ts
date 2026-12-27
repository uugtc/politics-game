import { it, expect } from "vitest";
import { createApp } from "../src/create-app.js";
import { MemoryRepository } from "../src/repository.js";
it("a prior participant sees an explicit invalid-match message after server restart, never a competitive defeat", async () => {
  const repo = new MemoryRepository(),
    origin = "http://localhost:3001";
  const first = await createApp({ repository: repo, autoStart: false, origin });
  const session = await first.app.inject({
    method: "GET",
    url: "/api/session",
  });
  const cookie = (session.headers["set-cookie"] as string).split(";")[0]!;
  const made = await first.app.inject({
    method: "POST",
    url: "/api/rooms",
    headers: { origin, cookie },
    payload: {
      scenarioId: "employment",
      name: "だれでも歓迎",
      visibility: "public",
    },
  });
  const id = made.json().matchId;
  await first.close();
  const second = await createApp({
    repository: repo,
    autoStart: false,
    origin,
  });
  try {
    const resumed = await second.app.inject({
      method: "POST",
      url: `/api/rooms/${id}/join`,
      headers: { origin, cookie },
      payload: {},
    });
    expect(resumed.statusCode).toBe(410);
    expect(resumed.json().code).toBe("MATCH_INVALIDATED");
    const history = await second.app.inject({
      method: "GET",
      url: `/api/matches/${id}/history`,
      headers: { cookie },
    });
    expect(history.statusCode).toBe(200);
    expect(history.json()).toMatchObject({ status: "invalid", view: null });
    expect(history.body).not.toContain("winners");
  } finally {
    await second.close();
  }
});
