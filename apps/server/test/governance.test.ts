import { afterEach, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/create-app.js";
import { MemoryRepository } from "../src/repository.js";

const origin = "http://localhost:3001";
const servers: Awaited<ReturnType<typeof createApp>>[] = [];
async function setup(repository = new MemoryRepository()) {
  const server = await createApp({ repository, autoStart: false, origin, adminToken: "admin" });
  servers.push(server);
  return server;
}
async function guest(server: Awaited<ReturnType<typeof createApp>>) {
  const r = await server.app.inject({ url: "/api/session" });
  return { id: r.json().id as string, cookie: (r.headers["set-cookie"] as string).split(";")[0]! };
}
function post(server: Awaited<ReturnType<typeof createApp>>, path: string, cookie: string, payload: unknown = {}) {
  return server.app.inject({ method: "POST", url: `/api/governance/${path}`, headers: { origin, cookie }, payload });
}
async function create(server: Awaited<ReturnType<typeof createApp>>, cookie: string, humanSeats = 1, visibility = "public") {
  return post(server, "rooms", cookie, { name: "議会対戦", humanSeats, visibility });
}
afterEach(async () => { await Promise.all(servers.splice(0).map(s => s.close())); });

it("governance requires a session, same-origin writes, and bounded strict settings", async () => {
  const s = await setup();
  const body = { name: "議会", humanSeats: 1, visibility: "public" };
  expect((await post(s, "rooms", "", body)).statusCode).toBe(401);
  const g = await guest(s);
  expect((await s.app.inject({ method: "POST", url: "/api/governance/rooms", headers: { cookie: g.cookie }, payload: body })).statusCode).toBe(403);
  expect((await post(s, "rooms", g.cookie, { ...body, humanSeats: 5 })).statusCode).toBe(400);
  expect((await post(s, "rooms", g.cookie, { ...body, config: {} })).statusCode).toBe(400);
  expect((await create(s, g.cookie)).statusCode).toBe(201);
});

it("private invites are required for strangers but members can resume without them", async () => {
  const s = await setup(), a = await guest(s), b = await guest(s);
  const created = await create(s, a.cookie, 2, "private");
  expect(created.statusCode).toBe(201);
  const { matchId, inviteCode } = created.json();
  const lobby = await s.app.inject({ url: "/api/governance/lobby", headers: { cookie: b.cookie } });
  expect(lobby.json().rooms).toEqual([]);
  expect(lobby.body).not.toContain(inviteCode);
  expect((await post(s, `rooms/${matchId}/join`, b.cookie)).statusCode).toBe(404);
  expect((await post(s, `rooms/${matchId}/join`, b.cookie, { inviteCode })).statusCode).toBe(200);
  expect((await post(s, `rooms/${matchId}/join`, b.cookie)).statusCode).toBe(200);
});

it("only the host starts after all configured human seats fill and simultaneous joins cannot overfill", async () => {
  const s = await setup(), a = await guest(s), b = await guest(s), c = await guest(s);
  const { matchId } = (await create(s, a.cookie, 2)).json();
  expect((await post(s, `rooms/${matchId}/start`, a.cookie)).statusCode).toBe(409);
  const joins = await Promise.all([post(s, `rooms/${matchId}/join`, b.cookie), post(s, `rooms/${matchId}/join`, c.cookie)]);
  expect(joins.map(r => r.statusCode).sort()).toEqual([200, 404]);
  const joined = joins[0]!.statusCode === 200 ? b : c;
  expect((await post(s, `rooms/${matchId}/start`, joined.cookie)).statusCode).toBe(403);
  expect((await post(s, `rooms/${matchId}/start`, a.cookie)).statusCode).toBe(200);
  expect(s.governance.rooms.get(matchId)!.started).toBe(true);
});

it("generations reject stale sockets, receipts belong to one party, and retries survive restart", async () => {
  const repo = new MemoryRepository(), s = await setup(repo), a = await guest(s), b = await guest(s);
  const { matchId } = (await create(s, a.cookie, 2)).json();
  await post(s, `rooms/${matchId}/join`, b.cookie);
  await post(s, `rooms/${matchId}/start`, a.cookie);
  const first = await s.governance.connect(matchId, a.id);
  const second = await s.governance.connect(matchId, a.id);
  const other = await s.governance.connect(matchId, b.id);
  const commandId = randomUUID();
  const input = { commandId, connectionEpoch: second.epoch, command: { type: "ready" } };
  expect((await s.governance.command(matchId, first.partyId, first.epoch, { ...input, connectionEpoch: first.epoch })).code).toBe("STALE_CONNECTION");
  const receipt = await s.governance.command(matchId, second.partyId, second.epoch, input);
  expect(receipt.status).toBe("applied");
  expect(await s.governance.command(matchId, second.partyId, second.epoch, input)).toEqual(receipt);
  expect(s.governance.receipts(matchId, other.partyId, other.epoch, [commandId])[0]!.status).toBe("unknown");
  expect(() => s.governance.view(matchId, "party-9")).toThrow();
  await s.close(); servers.splice(servers.indexOf(s), 1);
  const recovered = await setup(repo), connection = await recovered.governance.connect(matchId, a.id);
  expect(connection.partyId).toBe(first.partyId);
  expect(connection.epoch).toBeGreaterThan(second.epoch);
  expect(recovered.governance.receipts(matchId, connection.partyId, connection.epoch, [commandId])).toEqual([receipt]);
  expect((await recovered.governance.command(matchId, connection.partyId, connection.epoch, { ...input, connectionEpoch: connection.epoch })).status).toBe("applied");
});

it("failed snapshot writes never acknowledge an applied command and stop admissions", async () => {
  class FailingRepository extends MemoryRepository { fail = false; override async saveGovernance(record: Parameters<MemoryRepository["saveGovernance"]>[0]) { if (this.fail) throw Error("database unavailable"); return super.saveGovernance(record); } }
  const repo = new FailingRepository(), s = await setup(repo), a = await guest(s);
  const { matchId } = (await create(s, a.cookie)).json();
  await post(s, `rooms/${matchId}/start`, a.cookie);
  const c = await s.governance.connect(matchId, a.id);
  repo.fail = true;
  const receipt = await s.governance.command(matchId, c.partyId, c.epoch, { commandId: randomUUID(), connectionEpoch: c.epoch, command: { type: "ready" } });
  expect(receipt.status).toBe("unknown");
  expect(receipt.code).toBe("UNAVAILABLE");
  expect(s.governance.accepting).toBe(false);
  expect(s.governance.rooms.get(matchId)!.state.parties.find(p => p.id === c.partyId)!.ready).toBe(false);
});

it("four human seats survive a disconnect and reconnect without admitting a fifth party", async () => {
  const s = await setup(), people = await Promise.all(Array.from({ length: 5 }, () => guest(s)));
  const { matchId } = (await create(s, people[0]!.cookie, 4)).json();
  for (const person of people.slice(1, 4)) expect((await post(s, `rooms/${matchId}/join`, person.cookie)).statusCode).toBe(200);
  expect((await post(s, `rooms/${matchId}/join`, people[4]!.cookie)).statusCode).toBe(404);
  expect((await post(s, `rooms/${matchId}/start`, people[0]!.cookie)).statusCode).toBe(200);
  const before = await s.governance.connect(matchId, people[2]!.id);
  await s.governance.disconnect(matchId, before.partyId, before.epoch);
  await s.governance.advance(45);
  const after = await s.governance.connect(matchId, people[2]!.id);
  expect(after.partyId).toBe(before.partyId);
  expect(s.governance.rooms.get(matchId)!.state.parties).toHaveLength(4);
  expect(s.governance.view(matchId, after.partyId).parties.find(p => p.id === after.partyId)!.connected).toBe(true);
  await s.governance.disconnect(matchId, before.partyId, before.epoch);
  expect(s.governance.view(matchId, after.partyId).parties.find(p => p.id === after.partyId)!.connected).toBe(true);
});

it("maintenance prevents start and command writes and HTTP cannot override clocks", async () => {
  const s = await setup(), a = await guest(s);
  const { matchId } = (await create(s, a.cookie)).json();
  expect((await post(s, `rooms/${matchId}/start`, a.cookie, { seconds: 1 })).statusCode).toBe(400);
  const c = await s.governance.connect(matchId, a.id);
  s.runtime.setMaintenance(true);
  expect((await post(s, `rooms/${matchId}/start`, a.cookie)).statusCode).toBe(503);
  const result = await s.governance.command(matchId, c.partyId, c.epoch, { commandId: randomUUID(), connectionEpoch: c.epoch, command: { type: "ready" } });
  expect(result.code).toBe("UNAVAILABLE");
  expect(s.governance.receipts(matchId, c.partyId, c.epoch, ["invalid"])).toEqual([]);
});

it("snapshot versions reject stale writers and stored objects cannot be mutated through live views", async () => {
  const repo = new MemoryRepository(), s = await setup(repo), a = await guest(s);
  const { matchId } = (await create(s, a.cookie)).json();
  const current = (await repo.loadGovernance())[0]!;
  await expect(repo.saveGovernance(current)).rejects.toThrow("STALE_SNAPSHOT");
  current.name = "outside mutation";
  expect((await repo.loadGovernance())[0]!.name).toBe("議会対戦");
  await post(s, `rooms/${matchId}/start`, a.cookie);
  const c = await s.governance.connect(matchId, a.id);
  const view = s.governance.view(matchId, c.partyId);
  expect(view).not.toHaveProperty("receipts");
  expect(view).not.toHaveProperty("seats");
  expect(view).not.toHaveProperty("seed");
});

it("a rejected command stays rejected after a phase change and spoofed actor fields fail schema validation", async () => {
  const s = await setup(), a = await guest(s);
  const { matchId } = (await create(s, a.cookie)).json();
  const c = await s.governance.connect(matchId, a.id);
  const command = { commandId: randomUUID(), connectionEpoch: c.epoch, command: { type: "ready" } };
  const rejected = await s.governance.command(matchId, c.partyId, c.epoch, command);
  expect(rejected.code).toBe("WAITING");
  await post(s, `rooms/${matchId}/start`, a.cookie);
  expect(await s.governance.command(matchId, c.partyId, c.epoch, command)).toEqual(rejected);
  const spoofed = await s.governance.command(matchId, c.partyId, c.epoch, { ...command, commandId: randomUUID(), partyId: "party-2" });
  expect(spoofed.code).toBe("INVALID_REQUEST");
  expect(s.governance.rooms.get(matchId)!.state.parties.find(p => p.id === c.partyId)!.ready).toBe(false);
});

it("maintenance does not disable controls in an ongoing governance term", async () => {
  const s = await setup(), a = await guest(s);
  const { matchId } = (await create(s, a.cookie)).json();
  await post(s, `rooms/${matchId}/start`, a.cookie);
  const c = await s.governance.connect(matchId, a.id);
  await s.governance.advance(120 + 360 + 60);
  expect(s.governance.rooms.get(matchId)!.state.phase).toBe("governing");
  s.runtime.setMaintenance(true);
  const response = await s.governance.command(matchId, c.partyId, c.epoch, { commandId: randomUUID(), connectionEpoch: c.epoch, command: { type: "supportGovernment", partyId: c.partyId, join: true } });
  expect(response.status).toBe("applied");
});

it("database readiness freezes the ongoing clock and rejects new commands", async () => {
  const s = await setup(), a = await guest(s);
  const { matchId } = (await create(s, a.cookie)).json();
  await post(s, `rooms/${matchId}/start`, a.cookie);
  const c = await s.governance.connect(matchId, a.id);
  await s.governance.advance(540);
  const elapsed = s.governance.rooms.get(matchId)!.state.elapsed;
  s.runtime.databaseHealthy = false;
  await s.governance.advance(10);
  expect(s.governance.rooms.get(matchId)!.state.elapsed).toBe(elapsed);
  const result = await s.governance.command(matchId, c.partyId, c.epoch, { commandId: randomUUID(), connectionEpoch: c.epoch, command: { type: "supportGovernment", partyId: c.partyId, join: true } });
  expect(result.code).toBe("UNAVAILABLE");
  expect(s.governance.accepting).toBe(false);
});

it("cancelling a four-seat waiting room durably frees members to create a solo game", async () => {
  const repo = new MemoryRepository(), s = await setup(repo), a = await guest(s), b = await guest(s), outsider = await guest(s);
  const { matchId } = (await create(s, a.cookie, 4)).json();
  await post(s, `rooms/${matchId}/join`, b.cookie);
  expect((await post(s, `rooms/${matchId}/leave`, outsider.cookie)).statusCode).toBe(403);
  const cancelled = await post(s, `rooms/${matchId}/leave`, b.cookie);
  expect(cancelled.statusCode).toBe(200);
  const view = s.governance.view(matchId, "party-1");
  expect(view.phase).toBe("finished");
  expect(view.cancelled).toBe(true);
  expect(view.winners).toEqual([]);
  expect(view.parties.every(p => p.scores.length === 0)).toBe(true);
  expect((await post(s, `rooms/${matchId}/start`, a.cookie)).statusCode).toBe(404);
  expect((await post(s, `rooms/${matchId}/join`, outsider.cookie)).statusCode).toBe(404);
  const lobby = await s.app.inject({ url: "/api/governance/lobby", headers: { cookie: a.cookie } });
  expect(lobby.json().rooms).toEqual([]);
  expect(lobby.json().resumeMatchId).toBeNull();
  expect((await create(s, a.cookie)).statusCode).toBe(201);
  await s.close(); servers.splice(servers.indexOf(s), 1);
  const restored = await setup(repo);
  expect((await post(restored, `rooms/${matchId}/join`, b.cookie)).statusCode).toBe(200);
  expect(restored.governance.view(matchId, "party-2").cancelled).toBe(true);
});

it("solo may abort a started game while started multiplayer cannot be cancelled by one member", async () => {
  const s = await setup(), solo = await guest(s), a = await guest(s), b = await guest(s);
  const soloId = (await create(s, solo.cookie)).json().matchId;
  await post(s, `rooms/${soloId}/start`, solo.cookie);
  expect((await post(s, `rooms/${soloId}/leave`, solo.cookie)).statusCode).toBe(200);
  expect(s.governance.view(soloId, "party-1").cancelled).toBe(true);
  expect((await create(s, solo.cookie)).statusCode).toBe(201);
  const onlineId = (await create(s, a.cookie, 2)).json().matchId;
  await post(s, `rooms/${onlineId}/join`, b.cookie);
  await post(s, `rooms/${onlineId}/start`, a.cookie);
  expect((await post(s, `rooms/${onlineId}/leave`, b.cookie)).statusCode).toBe(409);
  expect(s.governance.rooms.get(onlineId)!.state.phase).toBe("preparation");
  expect(s.governance.rooms.get(onlineId)!.cancelled).not.toBe(true);
});

it("abandoned waiting rooms expire after thirty minutes while connected members keep their room", async () => {
  const s = await setup(), a = await guest(s), b = await guest(s);
  const abandoned = (await create(s, a.cookie, 4)).json().matchId;
  const occupied = (await create(s, b.cookie, 4)).json().matchId;
  await s.governance.connect(occupied, b.id);
  const createdAt = s.governance.rooms.get(abandoned)!.updatedAt;
  await s.governance.cleanup(createdAt + 30 * 60_000 - 1);
  expect(s.governance.rooms.get(abandoned)!.cancelled).not.toBe(true);
  await s.governance.cleanup(createdAt + 30 * 60_000);
  expect(s.governance.rooms.get(abandoned)!.cancelled).toBe(true);
  expect(s.governance.rooms.get(occupied)!.cancelled).not.toBe(true);
  expect((await create(s, a.cookie)).statusCode).toBe(201);
});

it("a transient save failure recovers only after the durable snapshots can be confirmed", async () => {
  class FlakyRepository extends MemoryRepository {
    fail = false;
    override async saveGovernance(record: Parameters<MemoryRepository["saveGovernance"]>[0]) {
      if (this.fail) throw Error("temporary outage");
      return super.saveGovernance(record);
    }
  }
  const repo = new FlakyRepository(), s = await setup(repo), a = await guest(s);
  const waitingGuest = await guest(s);
  const waitingRoomId = (await create(s, waitingGuest.cookie)).json().matchId;
  const { matchId } = (await create(s, a.cookie)).json();
  await post(s, `rooms/${matchId}/start`, a.cookie);
  const c = await s.governance.connect(matchId, a.id);
  const input = { commandId: randomUUID(), connectionEpoch: c.epoch, command: { type: "ready" } };
  repo.fail = true;
  expect((await s.governance.command(matchId, c.partyId, c.epoch, input)).status).toBe("unknown");
  await s.governance.flush();
  expect(s.governance.accepting).toBe(false);
  expect(s.governance.rooms.get(matchId)!.state.parties[0]!.ready).toBe(false);
  repo.fail = false;
  await s.governance.flush();
  expect(s.governance.accepting).toBe(true);
  expect(s.governance.rooms.get(waitingRoomId)!.state.parties[0]!.connected).toBe(false);
  expect(s.governance.rooms.get(matchId)!.state.parties[0]!.ready).toBe(false);
  expect((await s.governance.command(matchId, c.partyId, c.epoch, input)).status).toBe("applied");
});

it("recovery respects a snapshot that committed before its write reported failure", async () => {
  class AmbiguousRepository extends MemoryRepository {
    failAfterWrite = false;
    override async saveGovernance(record: Parameters<MemoryRepository["saveGovernance"]>[0]) {
      await super.saveGovernance(record);
      if (this.failAfterWrite) throw Error("connection closed after commit");
    }
  }
  const repo = new AmbiguousRepository(), s = await setup(repo), a = await guest(s);
  const { matchId } = (await create(s, a.cookie)).json();
  await post(s, `rooms/${matchId}/start`, a.cookie);
  const c = await s.governance.connect(matchId, a.id);
  const input = { commandId: randomUUID(), connectionEpoch: c.epoch, command: { type: "ready" } };
  repo.failAfterWrite = true;
  expect((await s.governance.command(matchId, c.partyId, c.epoch, input)).status).toBe("unknown");
  expect(s.governance.receipts(matchId, c.partyId, c.epoch, [input.commandId])[0]).toMatchObject({ status: "unknown", code: "UNAVAILABLE" });
  expect(s.governance.rooms.get(matchId)!.state.parties[0]!.ready).toBe(false);
  repo.failAfterWrite = false;
  await s.governance.flush();
  expect(s.governance.accepting).toBe(true);
  expect(s.governance.rooms.get(matchId)!.state.parties[0]!.ready).toBe(true);
  expect(s.governance.receipts(matchId, c.partyId, c.epoch, [input.commandId])[0]!.status).toBe("applied");
  expect((await s.governance.command(matchId, c.partyId, c.epoch, input)).status).toBe("applied");
});

it("never-connected human seats get NPC control after the start grace and reclaim the same party", async () => {
  const s = await setup(), a = await guest(s), b = await guest(s);
  const { matchId } = (await create(s, a.cookie, 2)).json();
  await post(s, `rooms/${matchId}/join`, b.cookie);
  await s.governance.connect(matchId, a.id);
  await post(s, `rooms/${matchId}/start`, a.cookie);
  await s.governance.advance(29);
  expect(s.governance.view(matchId, "party-1").parties.find(p => p.id === "party-2")!.isNpc).toBe(false);
  await s.governance.advance(1);
  const abandoned = s.governance.rooms.get(matchId)!.state.parties.find(p => p.id === "party-2")!;
  expect(abandoned.pledges).toHaveLength(2);
  expect(s.governance.view(matchId, "party-1").parties.find(p => p.id === "party-2")!.isNpc).toBe(true);
  const returned = await s.governance.connect(matchId, b.id);
  expect(returned.partyId).toBe("party-2");
  expect(s.governance.view(matchId, returned.partyId).parties.find(p => p.id === returned.partyId)!.isNpc).toBe(false);
});
