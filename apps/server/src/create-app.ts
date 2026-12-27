import { existsSync } from "node:fs";
import { resolve } from "node:path";
import cookie from "@fastify/cookie";
import fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import type {} from "@fastify/static";
import { Server as SocketServer } from "socket.io";
import { mayorScenarios, type GameConfig } from "@politics/content";
import { z } from "zod";
import { GovernanceRuntime } from "./governance/runtime.js";
import { registerGovernanceRoutes } from "./governance/routes.js";
import { FixedClock } from "./clock.js";
import { Sessions, readCookie, SESSION_COOKIE } from "./auth/sessions.js";
import { registerRoomRoutes } from "./rooms/routes.js";
import { MemoryRepository, type Repository } from "./repository.js";
import { Runtime, type Room } from "./runtime.js";

export interface CreateAppOptions {
  repository?: Repository;
  configs?: GameConfig[];
  autoStart?: boolean;
  secureCookies?: boolean;
  adminToken?: string;
  origin?: string;
}

export interface CreatedApp {
  app: ReturnType<typeof fastify>;
  io: SocketServer;
  runtime: Runtime;
  governance: GovernanceRuntime;
  clock: FixedClock;
  close(): Promise<void>;
}

const adminBody = z.object({ enabled: z.boolean() }).strict();
const matchIdSchema = z.string().uuid();

function originMatches(
  request: FastifyRequest,
  configuredOrigin?: string,
): boolean {
  const origin = request.headers.origin;
  if (!origin) return false;
  if (configuredOrigin) return origin === configuredOrigin;
  try {
    const parsed = new URL(origin);
    return (
      parsed.host === request.headers.host &&
      parsed.protocol === `${request.protocol}:`
    );
  } catch {
    return false;
  }
}

function socketOriginMatches(
  headers: Record<string, string | string[] | undefined>,
  configuredOrigin?: string,
): boolean {
  const originHeader = headers.origin;
  const hostHeader = headers.host;
  if (typeof hostHeader !== "string") return false;
  // Same-origin polling GETs omit Origin; browser Fetch Metadata still identifies them.
  // Cross-site/same-site requests and non-browser clients without an explicit Origin fail closed.
  if (
    originHeader === undefined &&
    headers["sec-fetch-site"] === "same-origin"
  ) {
    return !configuredOrigin || new URL(configuredOrigin).host === hostHeader;
  }
  if (typeof originHeader !== "string") return false;
  if (configuredOrigin) return originHeader === configuredOrigin;
  try {
    const parsed = new URL(originHeader);
    return (
      parsed.host === hostHeader &&
      ["http:", "https:"].includes(parsed.protocol)
    );
  } catch {
    return false;
  }
}

export async function createApp(
  options: CreateAppOptions = {},
): Promise<CreatedApp> {
  const repository = options.repository ?? new MemoryRepository();
  const configs = options.configs ?? mayorScenarios;
  const isProduction = process.env.NODE_ENV === "production";
  const secureCookies = isProduction || options.secureCookies === true;
  if (
    isProduction &&
    (repository.persistence !== "durable" ||
      !options.origin ||
      !options.adminToken)
  ) {
    throw new Error(
      "Production requires a durable repository, configured origin, and admin token.",
    );
  }
  if (options.origin) {
    try {
      const parsed = new URL(options.origin);
      if (parsed.origin !== options.origin)
        throw new Error(
          "Configured origin must contain only the scheme, host, and port.",
        );
    } catch {
      throw new Error("Configured origin must be a valid origin URL.");
    }
  }

  const app = fastify({
    logger: false,
    trustProxy: false,
    bodyLimit: 16 * 1024,
  });
  await app.register(cookie);
  const runtime = new Runtime(repository, configs);
  const sessions = new Sessions(repository, secureCookies);
  await runtime.initialize();
  const governance = new GovernanceRuntime(repository, () => runtime.accepting, () => runtime.databaseHealthy);
  await governance.initialize();

  const rateWindows = new Map<string, { startedAt: number; count: number }>();
  const limit = (
    request: FastifyRequest,
    key: string,
    count: number,
    windowMs: number,
  ): boolean => {
    const now = Date.now();
    const mapKey = `${request.ip}:${key}`;
    const current = rateWindows.get(mapKey);
    if (!current || now - current.startedAt >= windowMs) {
      rateWindows.set(mapKey, { startedAt: now, count: 1 });
      return true;
    }
    current.count += 1;
    return current.count <= count;
  };
  const allowWrite = (
    request: FastifyRequest,
    reply: FastifyReply,
  ): boolean => {
    if (originMatches(request, options.origin)) return true;
    reply.code(403).send({
      code: "ORIGIN_FORBIDDEN",
      message: "この操作は許可されていません。",
    });
    return false;
  };

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/"))
      return reply.code(404).send({
        code: "NOT_FOUND",
        message: "指定された情報が見つかりません。",
      });
    return reply
      .code(404)
      .send({ code: "NOT_FOUND", message: "ページが見つかりません。" });
  });
  app.setErrorHandler((error, _request, reply) => {
    if (typeof error === "object" && error !== null && "validation" in error)
      return reply.code(400).send({
        code: "INVALID_REQUEST",
        message: "入力内容を確認してください。",
      });
    return reply
      .code(500)
      .send({ code: "INTERNAL_ERROR", message: "処理に失敗しました。" });
  });

  app.get("/health", async () => ({
    db: runtime.databaseHealthy && governance.databaseHealthy ? "healthy" : "unavailable",
    accepting: runtime.accepting && governance.accepting,
    active: runtime.activeCount,
    connections: [...runtime.rooms.values()].reduce(
      (n, room) => n + room.connected.size,
      0,
    ),
    pending: [...runtime.rooms.values()].filter(
      (room) => room.dirty || room.saving,
    ).length,
    metrics: {
      rejectedCommands: runtime.metrics.rejected,
      saveFailures: runtime.metrics.saveFailures,
      stalls: runtime.metrics.stalls,
    },
  }));

  app.get("/api/session", async (request, reply) => {
    try {
      const existing = await sessions.resolve(request.cookies[SESSION_COOKIE]);
      if (!existing && !limit(request, "session", 120, 60 * 60_000)) {
        return reply.code(429).send({
          code: "RATE_LIMIT",
          message: "セッション発行の回数が上限に達しました。",
        });
      }
      const session = await sessions.getOrCreate(request, reply);
      return { id: session.id };
    } catch {
      return reply.code(503).send({
        code: "UNAVAILABLE",
        message: "セッションを発行できませんでした。",
      });
    }
  });

  registerRoomRoutes(app, { runtime, sessions, configs, allowWrite, limit });
  registerGovernanceRoutes(app, { runtime: governance, sessions, allowWrite, limit });

  app.post("/api/admin/maintenance", async (request, reply) => {
    if (!options.adminToken)
      return reply.code(404).send({
        code: "NOT_FOUND",
        message: "指定された情報が見つかりません。",
      });
    if (!allowWrite(request, reply)) return;
    if (!limit(request, "maintenance", 30, 60_000))
      return reply.code(429).send({
        code: "RATE_LIMIT",
        message: "操作の回数が上限に達しました。",
      });
    if (request.headers.authorization !== `Bearer ${options.adminToken}`)
      return reply
        .code(401)
        .send({ code: "UNAUTHORIZED", message: "認証できませんでした。" });
    const parsed = adminBody.safeParse(request.body);
    if (!parsed.success)
      return reply.code(400).send({
        code: "INVALID_REQUEST",
        message: "入力内容を確認してください。",
      });
    runtime.setMaintenance(parsed.data.enabled);
    return {
      maintenance: runtime.maintenance,
      activeMatches: runtime.activeCount,
    };
  });

  const webRoot = resolve(process.cwd(), "apps/web/dist");
  if (
    !process.env.VERCEL &&
    isProduction &&
    existsSync(resolve(webRoot, "index.html"))
  ) {
    const { default: fastifyStatic } = await import("@fastify/static");
    await app.register(fastifyStatic, {
      root: webRoot,
      prefix: "/",
      decorateReply: true,
      wildcard: false,
    });
    app.get("/*", async (request, reply) => {
      if (request.url.startsWith("/api/"))
        return reply.code(404).send({
          code: "NOT_FOUND",
          message: "指定された情報が見つかりません。",
        });
      return reply.sendFile("index.html");
    });
  }

  const io = new SocketServer(app.server, {
    serveClient: false,
    maxHttpBufferSize: 16 * 1024,
    allowRequest: (request, done) => {
      done(null, socketOriginMatches(request.headers, options.origin));
    },
  });
  const governanceNamespace = io.of("/governance");
  const governanceSockets = new Map<string, import("socket.io").Socket>();
  governanceNamespace.use(async (socket, next) => {
    const matchId = matchIdSchema.safeParse(socket.handshake.auth?.matchId);
    const token = readCookie(socket.handshake.headers.cookie, SESSION_COOKIE);
    if (!matchId.success || !token) return next(new Error("認証が必要です。"));
    try {
      const session = await sessions.resolve(token);
      if (!session) return next(new Error("認証が必要です。"));
      const connection = await governance.connect(matchId.data, session.id);
      socket.data.governance = { matchId: matchId.data, partyId: connection.partyId, epoch: connection.epoch };
      next();
    } catch { next(new Error("接続できません。")); }
  });
  governanceNamespace.on("connection", socket => {
    const { matchId, partyId, epoch } = socket.data.governance as { matchId: string; partyId: string; epoch: number };
    let packetWindow = Date.now(), packetCount = 0;
    socket.use((_packet, next) => {
      const now = Date.now();
      if (now - packetWindow >= 1000) { packetWindow = now; packetCount = 0; }
      if (++packetCount > 60) { socket.disconnect(true); return; }
      next();
    });
    const key = `${matchId}:${partyId}`, previous = governanceSockets.get(key);
    governanceSockets.set(key, socket);
    if (previous && previous.id !== socket.id) previous.disconnect(true);
    socket.emit("view", governance.view(matchId, partyId));
    governance.onUpdate(governance.rooms.get(matchId)!);
    socket.on("command", (input: unknown, ack?: (receipt: unknown) => void) => {
      void governance.command(matchId, partyId, epoch, input).then(receipt => { if (typeof ack === "function") ack(receipt); }).catch(() => socket.disconnect(true));
    });
    socket.on("receipts", (payload: unknown, ack?: (receipts: unknown) => void) => {
      const ids = payload && typeof payload === "object" ? (payload as { commandIds?: unknown }).commandIds : undefined;
      if (typeof ack === "function") ack(governance.receipts(matchId, partyId, epoch, ids));
    });
    socket.on("disconnect", () => {
      if (governanceSockets.get(key) === socket) governanceSockets.delete(key);
      void governance.disconnect(matchId, partyId, epoch).catch(() => {});
    });
  });
  governance.onUpdate = room => {
    for (const seat of room.seats) {
      const socket = governanceSockets.get(`${room.id}:${seat.partyId}`);
      if (socket?.connected) socket.emit("view", governance.view(room.id, seat.partyId));
    }
  };
  governance.onReceipt = (room, partyId, receipt) => governanceSockets.get(`${room.id}:${partyId}`)?.emit("receipt", receipt);

  const seatSockets = new Map<string, import("socket.io").Socket>();
  const seatKey = (matchId: string, candidateId: string) =>
    `${matchId}:${candidateId}`;
  const sendView = (
    socket: import("socket.io").Socket,
    room: Room,
    candidateId: string,
  ) => {
    try {
      socket.emit("view", runtime.view(room, candidateId));
    } catch {
      socket.disconnect(true);
    }
  };

  io.use(async (socket, next) => {
    const auth = socket.handshake.auth as { matchId?: unknown } | undefined;
    const matchId = matchIdSchema.safeParse(auth?.matchId);
    const token = readCookie(socket.handshake.headers.cookie, SESSION_COOKIE);
    if (!matchId.success || !token) return next(new Error("認証が必要です。"));
    try {
      const session = await sessions.resolve(token);
      if (!session) return next(new Error("認証が必要です。"));
      socket.data.matchId = matchId.data;
      socket.data.sessionId = session.id;
      return next();
    } catch {
      return next(new Error("接続できません。"));
    }
  });

  io.on("connection", (socket) => {
    const matchId = socket.data.matchId as string;
    const sessionId = socket.data.sessionId as string;
    try {
      const connection = runtime.connect(matchId, sessionId);
      const key = seatKey(matchId, connection.candidateId);
      const previous = seatSockets.get(key);
      seatSockets.set(key, socket);
      if (previous && previous.id !== socket.id) previous.disconnect(true);
      socket.data.candidateId = connection.candidateId;
      socket.data.epoch = connection.epoch;
      void socket.join(matchId);
      sendView(socket, connection.room, connection.candidateId);
      runtime.onUpdate(connection.room);

      socket.on(
        "command",
        (input: unknown, ack?: (receipt: unknown) => void) => {
          const receipt = runtime.command(
            matchId,
            connection.candidateId,
            connection.epoch,
            input,
          );
          if (typeof ack === "function") ack(receipt);
        },
      );
      socket.on(
        "receipts",
        (payload: unknown, ack?: (receipts: unknown) => void) => {
          const commandIds =
            payload && typeof payload === "object"
              ? (payload as { commandIds?: unknown }).commandIds
              : undefined;
          if (typeof ack === "function")
            ack(
              runtime.receipts(
                matchId,
                connection.candidateId,
                connection.epoch,
                commandIds,
              ),
            );
        },
      );
      socket.on("disconnect", () => {
        if (seatSockets.get(key) === socket) seatSockets.delete(key);
        runtime.disconnect(matchId, connection.candidateId, connection.epoch);
      });
    } catch {
      socket.disconnect(true);
    }
  });

  runtime.onExpire = (room) => {
    for (const seat of room.seats)
      seatSockets.get(seatKey(room.id, seat.candidateId))?.disconnect(true);
  };
  runtime.onUpdate = (room) => {
    for (const seat of room.seats) {
      const socket = seatSockets.get(seatKey(room.id, seat.candidateId));
      if (socket?.connected) sendView(socket, room, seat.candidateId);
    }
  };
  runtime.onReceipt = (room, candidateId, receipt) => {
    seatSockets.get(seatKey(room.id, candidateId))?.emit("receipt", receipt);
  };

  const clock = new FixedClock(
    () => { runtime.tick(); governance.tick(); },
    () => runtime.stall(),
  );
  let flushTimer: ReturnType<typeof setInterval> | undefined;
  let cleanupTimer: ReturnType<typeof setInterval> | undefined;
  if (options.autoStart !== false) {
    clock.start();
    flushTimer = setInterval(() => {
      void runtime.flush();
      void governance.flush();
    }, 2_000);
    cleanupTimer = setInterval(() => {
      sessions.cleanup(Date.now());
      void governance.cleanup(Date.now()).catch(() => {});
      void runtime.cleanup(Date.now()).catch(() => {
        runtime.databaseHealthy = false;
      });
      const cutoff = Date.now() - 60 * 60_000;
      for (const [key, value] of rateWindows)
        if (value.startedAt < cutoff) rateWindows.delete(key);
    }, 60 * 60_000);
    flushTimer.unref();
    cleanupTimer.unref();
  }

  app.addHook("onClose", async () => {
    clock.stop();
    if (flushTimer) clearInterval(flushTimer);
    if (cleanupTimer) clearInterval(cleanupTimer);
    try {
      await runtime.flush();
      await governance.flush();
    } catch {
      /* shutdown reports aggregate health through /health before exit */
    }
    await repository.close();
  });
  app.addHook("preClose", async () => {
    clock.stop();
    if (flushTimer) clearInterval(flushTimer);
    if (cleanupTimer) clearInterval(cleanupTimer);
    io.disconnectSockets(true);
    io.engine.close();
  });

  return { app, io, runtime, governance, clock, close: () => app.close() };
}
