import { afterEach, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "../src/create-app.js";
import {
  MemoryRepository,
  type Repository,
  type SeatRecord,
} from "../src/repository.js";

class FailingSeatRepository extends MemoryRepository {
  failAddSeat = false;
  addSeatAttempts = 0;
  async addSeat(id: string, seat: SeatRecord) {
    this.addSeatAttempts += 1;
    if (this.failAddSeat) throw new Error("addSeat failed");
    return super.addSeat(id, seat);
  }
}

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

  it("keeps the live clock alive and the public room fillable if addSeat fails", async () => {
    const repository = new FailingSeatRepository();
    const server = await createApp({
      repository,
      autoStart: false,
      secureCookies: false,
      origin,
      adminToken: "test-admin-token",
    });
    servers.push(server);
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
    const matchId = created.json().matchId as string;
    server.runtime.connect(matchId, session.json().id);
    const room = server.runtime.rooms.get(matchId)!;
    room.createdAt = Date.now() - 60_000;
    repository.failAddSeat = true;

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    const waitForFillAttempt = async (attempts: number) => {
      for (let i = 0; i < 50; i++) {
        if (repository.addSeatAttempts >= attempts && !room.joining) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    };
    try {
      await new Promise((resolve) => setTimeout(resolve, 1100));
      expect(() => server.clock.pump()).not.toThrow();
      await waitForFillAttempt(1);
      await new Promise((resolve) => setImmediate(resolve));
      expect(repository.addSeatAttempts).toBe(1);
      expect(unhandled).toEqual([]);
      expect(room.seats).toHaveLength(1);
      expect(room.joining).toBe(false);
      expect(room.seats.some((seat) => seat.bot)).toBe(false);

      repository.failAddSeat = false;
      await new Promise((resolve) => setTimeout(resolve, 1100));
      expect(() => server.clock.pump()).not.toThrow();
      await waitForFillAttempt(2);
      expect(unhandled).toEqual([]);
      expect(room.seats).toEqual([
        {
          candidateId: "candidate1",
          sessionId: session.json().id,
          bot: false,
        },
        { candidateId: "candidate2", sessionId: null, bot: true },
      ]);
      expect(room.joining).toBe(false);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("lets a connected public host fill a bot immediately outside production", async () => {
    const { server } = await makeServer();
    const session = await server.app.inject({ method: "GET", url: "/api/session" });
    const token = cookieOf(session).split("=")[1]!;
    const created = await server.app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { origin },
      cookies: { kawase_session: token },
      payload: { scenarioId: "employment", visibility: "public", name: "だれでも歓迎" },
    });
    const matchId = created.json().matchId as string;
    server.runtime.connect(matchId, session.json().id);
    const filled = await server.app.inject({
      method: "POST",
      url: `/api/rooms/${matchId}/fill-bot`,
      headers: { origin },
      cookies: { kawase_session: token },
      payload: {},
    });
    expect(filled.statusCode).toBe(200);
    expect(filled.json()).toEqual({ ok: true });
    expect(server.runtime.rooms.get(matchId)?.seats).toEqual([
      { candidateId: "candidate1", sessionId: session.json().id, bot: false },
      { candidateId: "candidate2", sessionId: null, bot: true },
    ]);
    const again = await server.app.inject({
      method: "POST",
      url: `/api/rooms/${matchId}/fill-bot`,
      headers: { origin },
      cookies: { kawase_session: token },
      payload: {},
    });
    expect(again.statusCode).toBe(404);
    expect(again.json()).toMatchObject({ code: "ROOM_UNAVAILABLE" });
    expect(server.runtime.rooms.get(matchId)?.seats).toHaveLength(2);
  });

  it("rejects fill-bot in production on a still-waiting public room with one seat", async () => {
    const { server } = await makeServer();
    const session = await server.app.inject({ method: "GET", url: "/api/session" });
    const token = cookieOf(session).split("=")[1]!;
    const created = await server.app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { origin },
      cookies: { kawase_session: token },
      payload: { scenarioId: "employment", visibility: "public", name: "だれでも歓迎" },
    });
    const matchId = created.json().matchId as string;
    server.runtime.connect(matchId, session.json().id);
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const denied = await server.app.inject({
        method: "POST",
        url: `/api/rooms/${matchId}/fill-bot`,
        headers: { origin },
        cookies: { kawase_session: token },
        payload: {},
      });
      expect(denied.statusCode).toBe(404);
      expect(denied.json()).toMatchObject({ code: "ROOM_UNAVAILABLE" });
      expect(server.runtime.rooms.get(matchId)?.seats).toHaveLength(1);
      expect(server.runtime.rooms.get(matchId)?.seats.some((s) => s.bot)).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
  });

  it("rejects fill-bot for invite rooms, full rooms, other people's rooms, disconnected hosts, and finished rooms", async () => {
    const { server } = await makeServer();
    const host = await server.app.inject({ method: "GET", url: "/api/session" });
    const hostToken = cookieOf(host).split("=")[1]!;
    const fill = (matchId: string, token: string) =>
      server.app.inject({
        method: "POST",
        url: `/api/rooms/${matchId}/fill-bot`,
        headers: { origin },
        cookies: { kawase_session: token },
        payload: {},
      });

    const invite = await server.app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { origin },
      cookies: { kawase_session: hostToken },
      payload: { scenarioId: "employment", visibility: "private", name: "だれでも歓迎" },
    });
    const inviteId = invite.json().matchId as string;
    server.runtime.connect(inviteId, host.json().id);
    const inviteDenied = await fill(inviteId, hostToken);
    expect(inviteDenied.statusCode).toBe(404);
    expect(inviteDenied.json()).toMatchObject({ code: "ROOM_UNAVAILABLE" });
    expect(server.runtime.rooms.get(inviteId)?.seats.some((s) => s.bot)).toBe(false);
    server.runtime.leaveWaitingRoom(inviteId, host.json().id);

    const publicRoom = await server.app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { origin },
      cookies: { kawase_session: hostToken },
      payload: { scenarioId: "employment", visibility: "public", name: "だれでも歓迎" },
    });
    const publicId = publicRoom.json().matchId as string;
    const disconnectedDenied = await fill(publicId, hostToken);
    expect(disconnectedDenied.statusCode).toBe(404);
    expect(disconnectedDenied.json()).toMatchObject({ code: "ROOM_UNAVAILABLE" });
    expect(server.runtime.rooms.get(publicId)?.seats).toHaveLength(1);

    server.runtime.connect(publicId, host.json().id);
    const outsider = await server.app.inject({ method: "GET", url: "/api/session" });
    const outsiderToken = cookieOf(outsider).split("=")[1]!;
    const outsiderDenied = await fill(publicId, outsiderToken);
    expect(outsiderDenied.statusCode).toBe(404);
    expect(outsiderDenied.json()).toMatchObject({ code: "ROOM_UNAVAILABLE" });
    expect(server.runtime.rooms.get(publicId)?.seats).toHaveLength(1);

    const guest = await server.app.inject({ method: "GET", url: "/api/session" });
    const guestToken = cookieOf(guest).split("=")[1]!;
    const joined = await server.app.inject({
      method: "POST",
      url: `/api/rooms/${publicId}/join`,
      headers: { origin },
      cookies: { kawase_session: guestToken },
      payload: {},
    });
    expect(joined.statusCode).toBe(200);
    const fullDenied = await fill(publicId, hostToken);
    expect(fullDenied.statusCode).toBe(404);
    expect(fullDenied.json()).toMatchObject({ code: "ROOM_UNAVAILABLE" });
    expect(server.runtime.rooms.get(publicId)?.seats.map((s) => s.bot)).toEqual([
      false,
      false,
    ]);

    const waiting = await server.app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { origin },
      cookies: { kawase_session: outsiderToken },
      payload: { scenarioId: "employment", visibility: "public", name: "だれでも歓迎" },
    });
    const waitingId = waiting.json().matchId as string;
    const connection = server.runtime.connect(waitingId, outsider.json().id);
    server.runtime.disconnect(waitingId, "candidate1", connection.epoch);
    const hostGoneDenied = await fill(waitingId, outsiderToken);
    expect(hostGoneDenied.statusCode).toBe(404);
    expect(hostGoneDenied.json()).toMatchObject({ code: "ROOM_UNAVAILABLE" });
    expect(server.runtime.rooms.get(waitingId)?.seats).toHaveLength(1);

    server.runtime.connect(waitingId, outsider.json().id);
    server.runtime.leaveWaitingRoom(waitingId, outsider.json().id);
    const finishedDenied = await fill(waitingId, outsiderToken);
    expect(finishedDenied.statusCode).toBe(404);
    expect(finishedDenied.json()).toMatchObject({ code: "ROOM_UNAVAILABLE" });
    expect(server.runtime.rooms.get(waitingId)?.seats.some((s) => s.bot)).toBe(false);
    expect(server.runtime.rooms.get(waitingId)?.state.phase).toBe("finished");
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
