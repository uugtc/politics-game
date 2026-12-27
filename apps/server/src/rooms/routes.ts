import { z } from "zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { GameConfig } from "@politics/content";
import type { Runtime } from "../runtime.js";
import type { Sessions } from "../auth/sessions.js";
import { ROOM_NAMES } from "../runtime.js";
import { SESSION_COOKIE } from "../auth/sessions.js";

const idSchema = z.string().uuid();
const roomBodySchema = z
  .object({
    scenarioId: z.string().min(1).max(80),
    visibility: z.enum(["public", "private"]),
    name: z.enum(ROOM_NAMES),
  })
  .strict();
const joinBodySchema = z
  .object({ inviteCode: z.string().min(1).max(80).optional() })
  .strict();

interface RouteDependencies {
  runtime: Runtime;
  sessions: Sessions;
  configs: GameConfig[];
  allowWrite(request: FastifyRequest, reply: FastifyReply): boolean;
  limit(
    request: FastifyRequest,
    key: string,
    count: number,
    windowMs: number,
  ): boolean;
}

function publicError(error: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const code = error instanceof Error ? error.message : "";
  switch (code) {
    case "ALREADY_SEATED":
      return { status: 409, code, message: "すでに別の試合に参加しています。" };
    case "MATCH_INVALIDATED":
      return {
        status: 410,
        code,
        message:
          "サーバー再起動など運営上の理由により、前回の試合は無効になりました。新しい対戦を開始できます。",
      };
    case "ROOM_UNAVAILABLE":
      return { status: 404, code, message: "この部屋には参加できません。" };
    case "INVALID_ROOM":
      return { status: 400, code, message: "部屋の設定を確認してください。" };
    case "UNAVAILABLE":
      return {
        status: 503,
        code,
        message: "現在、新しい試合を受け付けていません。",
      };
    default:
      return {
        status: 500,
        code: "INTERNAL_ERROR",
        message: "処理に失敗しました。",
      };
  }
}

async function requireSession(
  request: FastifyRequest,
  reply: FastifyReply,
  sessions: Sessions,
) {
  const session = await sessions.resolve(request.cookies[SESSION_COOKIE]);
  if (!session) {
    reply.code(401).send({
      code: "SESSION_REQUIRED",
      message: "セッションを確認できません。ページを再読み込みしてください。",
    });
    return null;
  }
  return session;
}

export function registerRoomRoutes(
  app: FastifyInstance,
  dependencies: RouteDependencies,
): void {
  const { runtime, sessions, configs, allowWrite, limit } = dependencies;

  app.get("/api/lobby", async (request, reply) => {
    try {
      const existing = await sessions.resolve(request.cookies[SESSION_COOKIE]);
      if (!existing && !limit(request, "session", 120, 60 * 60_000)) {
        return reply.code(429).send({
          code: "RATE_LIMIT",
          message: "セッション発行の回数が上限に達しました。",
        });
      }
      const session = existing ?? (await sessions.getOrCreate(request, reply));
      return runtime.lobby(session.id);
    } catch {
      return reply.code(503).send({
        code: "UNAVAILABLE",
        message: "ロビーを読み込めませんでした。",
      });
    }
  });

  app.post("/api/rooms", async (request, reply) => {
    if (!allowWrite(request, reply)) return;
    if (!limit(request, "rooms", 30, 60_000))
      return reply.code(429).send({
        code: "RATE_LIMIT",
        message: "部屋の作成回数が上限に達しました。",
      });
    const parsed = roomBodySchema.safeParse(request.body);
    if (
      !parsed.success ||
      !configs.some((config) => config.scenarioId === parsed.data.scenarioId)
    ) {
      return reply.code(400).send({
        code: "INVALID_ROOM",
        message: "部屋の設定を確認してください。",
      });
    }
    const session = await requireSession(request, reply, sessions);
    if (!session) return;
    if (!limit(request, `room-session:${session.id}`, 3, 60_000))
      return reply
        .code(429)
        .send({ message: "部屋の作成回数が上限に達しました。" });
    try {
      const room = await runtime.createRoom(session, parsed.data);
      reply.code(201);
      return {
        matchId: room.id,
        ...(room.visibility === "private"
          ? { inviteCode: room.inviteCode }
          : {}),
      };
    } catch (error) {
      const result = publicError(error);
      return reply
        .code(result.status)
        .send({ code: result.code, message: result.message });
    }
  });

  app.post("/api/rooms/:matchId/join", async (request, reply) => {
    if (!allowWrite(request, reply)) return;
    if (!limit(request, "join", 120, 60_000))
      return reply.code(429).send({
        code: "RATE_LIMIT",
        message: "参加の試行回数が上限に達しました。",
      });
    const params = request.params as { matchId?: string };
    const id = idSchema.safeParse(params.matchId);
    const body = joinBodySchema.safeParse(request.body ?? {});
    if (!id.success || !body.success)
      return reply.code(400).send({
        code: "INVALID_REQUEST",
        message: "部屋の指定を確認してください。",
      });
    const session = await requireSession(request, reply, sessions);
    if (!session) return;
    if (!limit(request, `join-session:${session.id}`, 20, 60_000))
      return reply
        .code(429)
        .send({ message: "参加の試行回数が上限に達しました。" });
    try {
      const room = await runtime.joinRoom(
        session,
        id.data,
        body.data.inviteCode,
      );
      reply.code(200);
      return {
        matchId: room.id,
        ...(room.visibility === "private"
          ? { inviteCode: room.inviteCode }
          : {}),
      };
    } catch (error) {
      const result = publicError(error);
      return reply
        .code(result.status)
        .send({ code: result.code, message: result.message });
    }
  });

  app.post("/api/rooms/:matchId/fill-bot", async (request, reply) => {
    if (!allowWrite(request, reply)) return;
    if (process.env.NODE_ENV === "production")
      return reply.code(404).send({
        code: "ROOM_UNAVAILABLE",
        message: "この部屋には参加できません。",
      });
    const session = await requireSession(request, reply, sessions);
    if (!session) return;
    const id = idSchema.safeParse(
      (request.params as { matchId?: string }).matchId,
    );
    if (!id.success)
      return reply.code(404).send({
        code: "ROOM_UNAVAILABLE",
        message: "この部屋には参加できません。",
      });
    try {
      const room = runtime.rooms.get(id.data);
      if (
        !room?.seats.some(
          (seat) => !seat.bot && seat.sessionId === session.id,
        ) ||
        room.seats.some((seat) => seat.bot)
      )
        throw Error("ROOM_UNAVAILABLE");
      await runtime.fillBotSeat(id.data, { ignoreDeadline: true });
      const filled = runtime.rooms.get(id.data);
      if (
        filled?.seats.length !== 2 ||
        !filled.seats.some((seat) => seat.bot)
      )
        throw Error("ROOM_UNAVAILABLE");
      return { ok: true };
    } catch (error) {
      const result = publicError(error);
      return reply
        .code(result.status)
        .send({ code: result.code, message: result.message });
    }
  });

  app.post("/api/rooms/:matchId/leave", async (request, reply) => {
    if (!allowWrite(request, reply)) return;
    const session = await requireSession(request, reply, sessions);
    if (!session) return;
    const id = idSchema.safeParse(
      (request.params as { matchId: string }).matchId,
    );
    if (!id.success)
      return reply.code(404).send({ message: "部屋が見つかりません。" });
    try {
      runtime.leaveWaitingRoom(id.data, session.id);
      return { ok: true };
    } catch {
      return reply
        .code(409)
        .send({ message: "この待合室を閉じることはできません。" });
    }
  });

  app.get("/api/matches/:matchId/history", async (request, reply) => {
    const params = request.params as { matchId?: string };
    const id = idSchema.safeParse(params.matchId);
    if (!id.success)
      return reply
        .code(404)
        .send({ code: "NOT_FOUND", message: "試合記録が見つかりません。" });
    const session = await requireSession(request, reply, sessions);
    if (!session) return;
    try {
      const record = await runtime.repository.history(id.data, session.id);
      if (record?.status === "invalid" && !record.views)
        return {
          status: "invalid",
          view: null,
          message:
            "サーバー再起動など運営上の理由により無効試合になりました。勝敗はありません。",
        };
      if (!record?.views || !["finished", "invalid"].includes(record.status)) {
        return reply
          .code(404)
          .send({ code: "NOT_FOUND", message: "試合記録が見つかりません。" });
      }
      const seat = record.seats.find(
        (candidate) => candidate.sessionId === session.id,
      );
      const view = seat ? record.views[seat.candidateId] : undefined;
      if (!view)
        return reply
          .code(404)
          .send({ code: "NOT_FOUND", message: "試合記録が見つかりません。" });
      return {
        view: {
          ...view,
          persistence:
            runtime.repository.persistence === "durable" ? "saved" : "volatile",
        },
      };
    } catch {
      return reply.code(503).send({
        code: "UNAVAILABLE",
        message: "試合記録を読み込めませんでした。",
      });
    }
  });
}
