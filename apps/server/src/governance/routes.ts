import { z } from "zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sessions } from "../auth/sessions.js";
import { SESSION_COOKIE } from "../auth/sessions.js";
import type { GovernanceRuntime } from "./runtime.js";
import type { GovernanceSnapshot } from "./storage.js";

const roomBody = z.object({ name: z.string().trim().min(1).max(40), humanSeats: z.number().int().min(1).max(4), visibility: z.enum(["public", "private"]) }).strict();
const joinBody = z.object({ inviteCode: z.string().min(1).max(80).optional() }).strict();
const idSchema = z.string().uuid();
interface Dependencies {
  runtime: GovernanceRuntime;
  sessions: Sessions;
  allowWrite(request: FastifyRequest, reply: FastifyReply): boolean;
  limit(request: FastifyRequest, key: string, count: number, windowMs: number): boolean;
}
const entry = (room: GovernanceSnapshot) => ({ matchId: room.id, ...(room.visibility === "private" ? { inviteCode: room.inviteCode } : {}) });
function fail(reply: FastifyReply, code: string) {
  const status = ({ UNAVAILABLE: 503, FORBIDDEN: 403, NOT_FULL: 409, MULTIPLAYER_ACTIVE: 409, ALREADY_SEATED: 409, ROOM_UNAVAILABLE: 404, INVALID_REQUEST: 400, SESSION_REQUIRED: 401, RATE_LIMIT: 429 } as Record<string, number>)[code] ?? 503;
  return reply.code(status).send({ code, message: code === "NOT_FULL" ? "人間の参加枠が埋まってから開始できます。" : code === "UNAVAILABLE" ? "現在この操作を受け付けていません。" : "入力と参加権限を確認してください。" });
}
export function registerGovernanceRoutes(app: FastifyInstance, { runtime, sessions, allowWrite, limit }: Dependencies) {
  app.get("/api/governance/lobby", async (request, reply) => {
    try {
      const existing = await sessions.resolve(request.cookies[SESSION_COOKIE]);
      if (!existing && !limit(request, "session", 120, 3600_000)) return fail(reply, "RATE_LIMIT");
      const session = existing ?? await sessions.getOrCreate(request, reply);
      return runtime.lobby(session.id);
    } catch { return fail(reply, "UNAVAILABLE"); }
  });
  const write = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!allowWrite(request, reply)) return null;
    if (!limit(request, "governance-write", 90, 60_000)) { fail(reply, "RATE_LIMIT"); return null; }
    try {
      const session = await sessions.resolve(request.cookies[SESSION_COOKIE]);
      if (!session) { fail(reply, "SESSION_REQUIRED"); return null; }
      return session;
    } catch { fail(reply, "UNAVAILABLE"); return null; }
  };
  app.post("/api/governance/rooms", async (request, reply) => {
    const session = await write(request, reply); if (!session) return;
    const body = roomBody.safeParse(request.body);
    if (!body.success) return fail(reply, "INVALID_REQUEST");
    if (!limit(request, `governance-create:${session.id}`, 3, 60_000)) return fail(reply, "RATE_LIMIT");
    try { const room = await runtime.createRoom(session.id, body.data); return reply.code(201).send(entry(room)); }
    catch (error) { return fail(reply, error instanceof Error ? error.message : "UNAVAILABLE"); }
  });
  app.post("/api/governance/rooms/:id/join", async (request, reply) => {
    const session = await write(request, reply); if (!session) return;
    const id = idSchema.safeParse((request.params as { id: string }).id), body = joinBody.safeParse(request.body ?? {});
    if (!id.success || !body.success) return fail(reply, "INVALID_REQUEST");
    try { return entry(await runtime.joinRoom(session.id, id.data, body.data.inviteCode)); }
    catch (error) { return fail(reply, error instanceof Error ? error.message : "UNAVAILABLE"); }
  });
  app.post("/api/governance/rooms/:id/leave", async (request, reply) => {
    const session = await write(request, reply); if (!session) return;
    const id = idSchema.safeParse((request.params as { id: string }).id);
    if (!id.success || !z.object({}).strict().safeParse(request.body ?? {}).success) return fail(reply, "INVALID_REQUEST");
    try { return entry(await runtime.leaveRoom(session.id, id.data)); }
    catch (error) { return fail(reply, error instanceof Error ? error.message : "UNAVAILABLE"); }
  });
  app.post("/api/governance/rooms/:id/start", async (request, reply) => {
    const session = await write(request, reply); if (!session) return;
    const id = idSchema.safeParse((request.params as { id: string }).id);
    if (!id.success || !z.object({}).strict().safeParse(request.body ?? {}).success) return fail(reply, "INVALID_REQUEST");
    try { return entry(await runtime.startRoom(session.id, id.data)); }
    catch (error) { return fail(reply, error instanceof Error ? error.message : "UNAVAILABLE"); }
  });
}
