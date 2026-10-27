import { it, expect, vi } from "vitest";
import { config } from "@politics/content";
import {
  createMatch,
  step,
  tally,
  type MatchState,
  type AppliedInput,
} from "@politics/game-core";
import { buildPlayerView } from "../src/views.js";
import { Runtime } from "../src/runtime.js";
import { MemoryRepository } from "../src/repository.js";
import { Sessions } from "../src/auth/sessions.js";
import { createHash } from "node:crypto";
import type { GameCommand } from "@politics/protocol";
const context = {
  matchId: "m",
  candidateId: "a",
  connectionEpoch: 1,
  persistence: "volatile" as const,
};
let sequence = 0;
function act(s: MatchState, id: string, command: GameCommand) {
  return step(s, [
    {
      candidateId: id,
      commandId: `reg-${++sequence}`,
      applyAt: s.elapsed + 1,
      command,
    },
  ]).state;
}
function advance(s: MatchState, n: number) {
  for (let i = 0; i < n; i++) s = step(s, []).state;
  return s;
}
function playing() {
  let s = createMatch(config, ["a", "b"], 7);
  for (const c of s.candidates) {
    c.ready = true;
    c.policies = {
      development: "development.large",
      transit: "transit.maintain",
      service: "service.maintain",
    };
  }
  return step(s, []).state;
}
it("all participant JSON is independent of unexposed opponent funding, including own identifiers", () => {
  function world(hidden: boolean) {
    let s = advance(playing(), 119);
    s = hidden
      ? act(s, "b", {
          type: "acceptFunding",
          organizationId: config.organizations[0]!.id,
        })
      : advance(s, 1);
    s = act(s, "a", {
      type: "acceptFunding",
      organizationId: config.organizations[0]!.id,
    });
    return buildPlayerView(s, context);
  }
  expect(world(true)).toEqual(world(false));
});
it("one session cannot concurrently create/create, join/join, or create/join across rooms", async () => {
  const session = (id: string) => ({
      id,
      tokenHash: id,
      expiresAt: Date.now() + 1e6,
    }),
    data = {
      name: "だれでも歓迎",
      scenarioId: config.scenarioId,
      visibility: "public" as const,
    };
  for (const mode of ["create-create", "join-join", "create-join"]) {
    const r = new Runtime(new MemoryRepository(), [config]);
    await r.initialize();
    const hosts = await Promise.all([
      r.createRoom(session("host1"), data),
      r.createRoom(session("host2"), data),
    ]);
    const guest = session("racer");
    const requests =
      mode === "create-create"
        ? [r.createRoom(guest, data), r.createRoom(guest, data)]
        : mode === "join-join"
          ? [r.joinRoom(guest, hosts[0]!.id), r.joinRoom(guest, hosts[1]!.id)]
          : [r.createRoom(guest, data), r.joinRoom(guest, hosts[0]!.id)];
    const results = await Promise.allSettled(requests);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(
      [...r.rooms.values()].filter((room) =>
        room.seats.some((s) => s.sessionId === guest.id),
      ),
    ).toHaveLength(1);
  }
});
it("scheduled retention removes both durable copies and finished private runtime state", async () => {
  const repo = new MemoryRepository(),
    r = new Runtime(repo, [config]);
  await r.initialize();
  const room = await r.createRoom(
    { id: "a", tokenHash: "hash", expiresAt: Date.now() + 1e6 },
    {
      name: "だれでも歓迎",
      scenarioId: config.scenarioId,
      visibility: "private",
    },
  );
  r.stall();
  await r.flush();
  await r.cleanup(Date.now() + 31 * 86400_000);
  expect(r.rooms.has(room.id)).toBe(false);
  expect(await repo.history(room.id, "a")).toBeNull();
});
it("periodic session cleanup evicts expired cached authentication", async () => {
  vi.useFakeTimers();
  try {
    const now = Date.now(),
      repo = new MemoryRepository(),
      token = "b".repeat(64),
      hash = createHash("sha256").update(token).digest("hex"),
      sessions = new Sessions(repo, false);
    await repo.saveSession({
      id: "cached",
      tokenHash: hash,
      expiresAt: now + 100,
    });
    await sessions.resolve(token);
    vi.setSystemTime(now + 101);
    expect(sessions.cleanup(Date.now())).toBe(1);
    expect(await sessions.resolve(token)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
it("public policy history and final private action/resource records survive allowlisting", () => {
  let s = playing();
  const changed = {
    ...s.candidates[0]!.policies,
    development: "development.phased",
  };
  s = act(s, "a", { type: "changePolicies", policies: changed });
  s = advance(s, 60);
  const back = { ...changed, development: "development.large" };
  s = act(s, "a", { type: "changePolicies", policies: back });
  s = advance(s, 60);
  const districtId = config.districts[1]!.id;
  s = act(s, "a", {
    type: "startAction",
    slot: "staff1",
    action: { kind: "outreach", districtId, issue: "transit" },
  });
  s = advance(s, 16);
  const during = buildPlayerView(s, context);
  expect(during.review).toBeNull();
  expect(
    during.timeline
      .filter((e) => e.kind === "policy")
      .map((e) => e.details?.policies),
  ).toEqual([changed, back]);
  s.phase = "finished";
  s.result = tally(s);
  const review = buildPlayerView(s, context).review!.find(
    (r) => r.candidateId === "a",
  )!;
  expect(
    review.events.some(
      (e) =>
        e.details?.action?.districtId === districtId &&
        e.details.action.issue === "transit" &&
        e.details.slotId === "staff1",
    ),
  ).toBe(true);
  expect(review.resources.finalFunds).toBe(s.candidates[0]!.funds / 60);
  expect(review.resources.totalSpent).toBeGreaterThan(0);
});
it("outlook explains visible policy and credit effects without exposing covert opponent activity", () => {
  let s = playing();
  s = act(s, "a", {
    type: "changePolicies",
    policies: {
      ...s.candidates[0]!.policies,
      development: "development.preserve",
    },
  });
  s = advance(s, 89);
  const v = buildPlayerView(s, context);
  const text = JSON.stringify(v.outlook);
  expect(text).toContain("信用");
  expect(text).toContain("政策");
  expect(text).not.toContain("秘密");
  expect(v.outlook.at).toBe(90);
});
