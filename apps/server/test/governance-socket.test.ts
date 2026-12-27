import { expect, it } from "vitest";
import { io, type Socket } from "socket.io-client";
import { randomUUID } from "node:crypto";
import type { GovernanceView } from "@politics/protocol";
import { createApp } from "../src/create-app.js";

it("governance socket authorizes cookie ownership, keeps private views separate, and replaces old sockets", async () => {
  const origin = "http://127.0.0.1:3001";
  const s = await createApp({ autoStart: false, origin });
  const sockets: Socket[] = [];
  try {
    await s.app.listen({ port: 0, host: "127.0.0.1" });
    const address = s.app.server.address();
    if (!address || typeof address === "string") throw Error("missing server address");
    const url = `http://127.0.0.1:${address.port}/governance`;
    async function guest() {
      const r = await s.app.inject({ url: "/api/session" });
      return { id: r.json().id as string, cookie: (r.headers["set-cookie"] as string).split(";")[0]! };
    }
    const a = await guest(), b = await guest(), outsider = await guest();
    const made = await s.app.inject({ method: "POST", url: "/api/governance/rooms", headers: { origin, cookie: a.cookie }, payload: { name: "議会", humanSeats: 2, visibility: "private" } });
    const { matchId, inviteCode } = made.json();
    await s.app.inject({ method: "POST", url: `/api/governance/rooms/${matchId}/join`, headers: { origin, cookie: b.cookie }, payload: { inviteCode } });
    function client(cookie?: string) {
      const socket = io(url, { transports: ["websocket"], forceNew: true, reconnection: false, auth: { matchId, partyId: "party-1" }, extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) } });
      sockets.push(socket); return socket;
    }
    const unauthenticated = client();
    await expect(new Promise<string>(resolve => unauthenticated.once("connect_error", e => resolve(e.message)))).resolves.toBe("認証が必要です。");
    const denied = client(outsider.cookie);
    await expect(new Promise<string>(resolve => denied.once("connect_error", e => resolve(e.message)))).resolves.toBe("接続できません。");
    const first = client(a.cookie);
    const firstView = await new Promise<GovernanceView>(resolve => first.once("view", resolve));
    expect(firstView.partyId).toBe("party-1");
    expect(firstView.phase).toBe("waiting");
    expect(JSON.stringify(firstView)).not.toContain(a.id);
    expect(JSON.stringify(firstView)).not.toContain(b.id);
    const secondParty = client(b.cookie);
    const otherView = await new Promise<GovernanceView>(resolve => secondParty.once("view", resolve));
    expect(otherView.partyId).toBe("party-2");
    const disconnected = new Promise<void>(resolve => first.once("disconnect", () => resolve()));
    const replacement = client(a.cookie);
    const replacementView = await new Promise<GovernanceView>(resolve => replacement.once("view", resolve));
    await disconnected;
    expect(replacementView.connectionEpoch).toBeGreaterThan(firstView.connectionEpoch);
    await s.app.inject({ method: "POST", url: `/api/governance/rooms/${matchId}/start`, headers: { origin, cookie: a.cookie }, payload: {} });
    const commandId = randomUUID();
    const result = await replacement.timeout(2000).emitWithAck("command", { commandId, connectionEpoch: replacementView.connectionEpoch, command: { type: "ready" } });
    expect(result.status).toBe("applied");
    const receipts = await secondParty.timeout(2000).emitWithAck("receipts", { commandIds: [commandId] });
    expect(receipts).toMatchObject([{ commandId, status: "unknown" }]);
  } finally {
    for (const socket of sockets) socket.disconnect();
    await s.close();
  }
}, 10_000);
