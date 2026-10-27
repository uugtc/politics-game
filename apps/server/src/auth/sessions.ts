import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Repository, SessionRecord } from "../repository.js";

export const SESSION_COOKIE = "kawase_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function tokenHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export class Sessions {
  private readonly cache = new Map<string, SessionRecord>();
  constructor(
    private readonly repository: Repository,
    private readonly secureCookies: boolean,
  ) {}

  async resolve(token: string | undefined): Promise<SessionRecord | null> {
    if (!token || token.length > 128 || !/^[a-f0-9]+$/i.test(token))
      return null;
    const hash = tokenHash(token),
      now = Date.now();
    const cached = this.cache.get(hash);
    if (cached && cached.expiresAt > now) return cached;
    this.cache.delete(hash);
    const session = await this.repository.findSession(hash, now);
    if (session) this.cache.set(hash, session);
    return session;
  }

  cleanup(now: number) {
    let removed = 0;
    for (const [hash, session] of this.cache)
      if (session.expiresAt <= now) {
        this.cache.delete(hash);
        removed++;
      }
    return removed;
  }

  async getOrCreate(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<SessionRecord> {
    const current = await this.resolve(request.cookies[SESSION_COOKIE]);
    if (current) return current;

    const token = randomBytes(32).toString("hex");
    const session: SessionRecord = {
      id: randomUUID(),
      tokenHash: tokenHash(token),
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    await this.repository.saveSession(session);
    this.cache.set(session.tokenHash, session);
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: this.secureCookies,
      sameSite: "strict",
      path: "/",
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    });
    return session;
  }
}

export function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}
