import { afterEach, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "../src/create-app.js";
import { MemoryRepository, type Repository } from "../src/repository.js";

const servers: Awaited<ReturnType<typeof createApp>>[] = [];
const origin = "http://localhost:3001";
async function makeServer() {
  const repository = new MemoryRepository();
  const server = await createApp({
    repository,
    autoStart: false,
    secureCookies: false,
    origin,
    adminToken: "test-admin-token",
  });
  servers.push(server);
  return { server, repository };
}
function cookieOf(response: {
  headers: Record<string, string | string[] | undefined>;
}): string {
  const value = response.headers["set-cookie"];
  const header = Array.isArray(value) ? value[0] : value;
  return header?.split(";")[0] ?? "";
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

describe("Fastify app boundary", () => {
  it("issues a strict HttpOnly seven-day guest cookie and stores only its hash", async () => {
    const { server, repository } = await makeServer();
    const response = await server.app.inject({
      method: "GET",
      url: "/api/session",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: expect.any(String) });
    const setCookie = response.headers["set-cookie"] as string;
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Max-Age=604800");
    const rawToken = cookieOf(response).split("=")[1];
    expect(rawToken).toHaveLength(64);
    expect([...repository.sessions.values()][0]?.tokenHash).not.toBe(rawToken);
    expect(response.body).not.toContain(rawToken);
  });

  it("requires a same-origin write and validates strict room fields", async () => {
    const { server } = await makeServer();
    const session = await server.app.inject({
      method: "GET",
      url: "/api/session",
    });
    const cookie = cookieOf(session);
    const denied = await server.app.inject({
      method: "POST",
      url: "/api/rooms",
      cookies: { kawase_session: cookie.split("=")[1] },
      payload: {},
    });
    expect(denied.statusCode).toBe(403);
    const invalid = await server.app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { origin },
      cookies: { kawase_session: cookie.split("=")[1] },
      payload: {
        scenarioId: "employment",
        visibility: "public",
        name: "だれでも歓迎",
        extra: true,
      },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: "INVALID_ROOM" });
  });

  it("creates private rooms with an invite code and publishes only safe lobby summaries", async () => {
    const { server } = await makeServer();
    const session = await server.app.inject({
      method: "GET",
      url: "/api/session",
    });
    const rawCookie = cookieOf(session);
    const token = rawCookie.split("=")[1]!;
    const created = await server.app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { origin },
      cookies: { kawase_session: token },
      payload: {
        scenarioId: "employment",
        visibility: "private",
        name: "だれでも歓迎",
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      matchId: expect.any(String),
      inviteCode: expect.any(String),
    });
    const lobby = await server.app.inject({
      method: "GET",
      url: "/api/lobby",
      cookies: { kawase_session: token },
    });
    expect(lobby.json().rooms).toEqual([]);
    expect(JSON.stringify(lobby.json())).not.toContain(
      created.json().inviteCode,
    );
  });

  it("returns only aggregate health and protects maintenance with the admin bearer token", async () => {
    const { server } = await makeServer();
    const health = await server.app.inject({ method: "GET", url: "/health" });
    expect(health.json()).toMatchObject({
      db: "healthy",
      accepting: true,
      active: 0,
      pending: 0,
    });
    expect(JSON.stringify(health.json())).not.toMatch(/matchId|session|seed/i);
    const denied = await server.app.inject({
      method: "POST",
      url: "/api/admin/maintenance",
      headers: { origin, authorization: "Bearer wrong" },
      payload: { enabled: true },
    });
    expect(denied.statusCode).toBe(401);
    const enabled = await server.app.inject({
      method: "POST",
      url: "/api/admin/maintenance",
      headers: { origin, authorization: "Bearer test-admin-token" },
      payload: { enabled: true },
    });
    expect(enabled.json()).toMatchObject({
      maintenance: true,
      activeMatches: 0,
    });
  });

  it("returns a participant history view without the raw record or to a nonparticipant", async () => {
    const { server, repository } = await makeServer();
    const session = await server.app.inject({
      method: "GET",
      url: "/api/session",
    });
    const token = cookieOf(session).split("=")[1]!;
    const created = await server.app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { origin },
      cookies: { kawase_session: token },
      payload: {
        scenarioId: "employment",
        visibility: "public",
        name: "だれでも歓迎",
      },
    });
    const { matchId } = created.json() as { matchId: string };
    const room = server.runtime.rooms.get(matchId)!;
    room.state.phase = "finished";
    await repository.saveMatch(server.runtime.record(room));
    const history = await server.app.inject({
      method: "GET",
      url: `/api/matches/${matchId}/history`,
      cookies: { kawase_session: token },
    });
    expect(history.statusCode).toBe(200);
    expect(history.json().view.matchId).toBe(matchId);
    expect(history.body).not.toContain("tokenHash");
    expect(history.body).not.toContain('"seed"');
    expect(history.body).not.toContain('"config"');

    const outsider = await server.app.inject({
      method: "GET",
      url: `/api/session`,
    });
    const outsiderToken = cookieOf(outsider).split("=")[1]!;
    const forbidden = await server.app.inject({
      method: "GET",
      url: `/api/matches/${matchId}/history`,
      cookies: { kawase_session: outsiderToken },
    });
    expect(forbidden.statusCode).toBe(404);
  });

  it.skipIf(!existsSync(resolve(process.cwd(), "apps/web/dist/index.html")))(
    "serves the built app and SPA paths with the patched static plugin in production mode",
    async () => {
      const previousNodeEnv = process.env.NODE_ENV;
      const previousVercel = process.env.VERCEL;
      process.env.NODE_ENV = "production";
      delete process.env.VERCEL;
      let server: Awaited<ReturnType<typeof createApp>> | undefined;
      try {
        const memory = new MemoryRepository();
        Object.defineProperty(memory, "persistence", { value: "durable" });
        server = await createApp({
          repository: memory as Repository,
          autoStart: false,
          origin,
          adminToken: "test-admin-token",
        });
        servers.push(server);
        const home = await server.app.inject({ method: "GET", url: "/" });
        expect(home.statusCode).toBe(200);
        expect(home.headers["content-type"]).toContain("text/html");
        expect(home.body).toContain("<html");
        const nested = await server.app.inject({
          method: "GET",
          url: "/preparation/example",
        });
        expect(nested.statusCode).toBe(200);
        expect(nested.body).toContain("<html");
        const apiFallback = await server.app.inject({
          method: "GET",
          url: "/api/not-a-route",
        });
        expect(apiFallback.statusCode).toBe(404);
        const traversal = await server.app.inject({
          method: "GET",
          url: "/%2e%2e/%2e%2e/package.json",
        });
        expect(traversal.headers["content-type"]).toContain("text/html");
        expect(traversal.body).not.toContain('"dependencies"');
      } finally {
        if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = previousNodeEnv;
        if (previousVercel === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = previousVercel;
      }
    },
  );
});
