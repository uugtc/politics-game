import { it, expect } from "vitest";
import { createMatch, step } from "@politics/game-core";
import { config } from "@politics/content";
import { buildPlayerView } from "../src/views.js";
const ctx = {
  matchId: "m",
  candidateId: "a",
  connectionEpoch: 1,
  persistence: "volatile" as const,
};
it("only refreshes free outlook every 30 seconds, no private cause reveals secret contracts", () => {
  let state = createMatch(config, ["a", "b"], 1);
  for (const c of state.candidates) c.ready = true;
  state = step(state, []).state;
  const first = buildPlayerView(state, ctx).outlook;
  expect(first.districts[0]).toMatchObject({
    support: state.outlook.districts[config.districts[0]!.id]!.support,
    abstentionShare:
      state.outlook.districts[config.districts[0]!.id]!.abstention,
  });
  state.candidates[1]!.contract = {
    organizationId: "SECRET_ORGANIZATION",
    acceptedAt: 0,
    payments: 1,
    stopped: false,
    exposed: false,
  };
  state.candidates[1]!.evidence = [
    {
      id: "SECRET_EVIDENCE",
      targetId: "a",
      through: 0,
      foundAt: 0,
      published: false,
      receiptIds: ["SECRET_RECEIPT"],
    },
  ];
  state.candidates[1]!.slots.staff1.queued = {
    kind: "investigate",
    targetId: "a",
  };
  state.events.push({
    at: 0,
    kind: "secret",
    message: "SECRET_REASON",
    candidateId: "b",
    visibility: "private",
  });
  for (let i = 0; i < 29; i++) state = step(state, []).state;
  const view = buildPlayerView(state, ctx);
  expect(view.outlook).toEqual(first);
  expect(JSON.stringify(view)).not.toContain("SECRET");
  expect(view.candidates[1]!.credibility).toBe("安定");
  state = step(state, []).state;
  expect(buildPlayerView(state, ctx).outlook.at).toBe(30);
  state.phase = "finished";
  expect(JSON.stringify(buildPlayerView(state, ctx).review)).toContain(
    "SECRET_ORGANIZATION",
  );
});

it("projects private poll research fields through an explicit allowlist and accepts old polls", () => {
  const state = createMatch(config, ["a", "b"], 1);
  const candidate = state.candidates[0]!;
  candidate.polls.push({
    districtId: config.districts[0]!.id,
    at: 10,
    ranges: { a: [40, 45], b: [30, 35] },
    abstention: [20, 25],
    concerns: ["service", "transit", "development"],
  });
  candidate.polls.push({
    districtId: config.districts[0]!.id,
    at: 20,
    ranges: { a: [40, 45], b: [30, 35] },
    abstention: [20, 25],
    concerns: ["service", "transit", "development"],
    research: {
      issueWeights: { development: 0.2, transit: 0.3, service: 0.5 },
      policies: [
        { policyId: "development.large", approval: [0.1, 0.2, 0.3, 0.2, 0.2] },
      ],
    },
    voters: [{ id: "MUST_NOT_LEAK" }],
  } as (typeof candidate.polls)[number] & { voters: unknown[] });

  const view = buildPlayerView(state, ctx);
  expect(view.self.polls[0]!.research).toBeUndefined();
  expect(view.self.polls[1]!.research).toEqual({
    issueWeights: { development: 0.2, transit: 0.3, service: 0.5 },
    policies: [
      { policyId: "development.large", approval: [0.1, 0.2, 0.3, 0.2, 0.2] },
    ],
  });
  expect(JSON.stringify(view)).not.toContain("MUST_NOT_LEAK");
});

it("exposes only started active opinion news equally to both candidates", () => {
  const state = createMatch(config, ["a","b"], 7);
  const first = buildPlayerView(state, ctx);
  expect(first.news.active).toHaveLength(0);
  expect(JSON.stringify(first)).not.toContain("市民団体が暮らしの相談状況を公表");
  state.phase = "campaign";
  state.elapsed = 270;
  const a = buildPlayerView(state, ctx).news;
  const b = buildPlayerView(state, {...ctx,candidateId:"b"}).news;
  expect(a).toEqual(b);
  expect(a.active.some(n=>n.tier==='medium')).toBe(true);
  expect(a.active.every(n=>n.at<=270)).toBe(true);
  expect(JSON.stringify(a)).not.toContain("地域経済の公開討論に関心");
});
