import { it, expect } from "vitest";
import { campaign, command, advance, district } from "./helpers.js";
import { step } from "../src/index.js";
import { config } from "@politics/content";
it("poll completes after 45 seconds with acquisition time and five-point ranges", () => {
  let s = command(campaign(), {
    type: "startAction",
    slot: "staff1",
    action: { kind: "poll", districtId: district },
  });
  s = advance(s, 44);
  expect(s.candidates[0]!.polls).toHaveLength(0);
  s = advance(s, 1);
  const poll = s.candidates[0]!.polls[0]!;
  expect(poll.at).toBe(46);
  for (const [low, high] of Object.values(poll.ranges)) {
    expect(high - low).toBe(5);
    expect(low % 5).toBe(0);
  }
  expect(s.candidates[0]!.funds).toBe(6000 + 46 * 4 - 240);
});
it("poll captures population-weighted issue importance and all policy approval buckets", () => {
  let s = campaign();
  const policyIds = config.policies.map((policy) => policy.id);
  const base = structuredClone(s.voters[0]!);
  s.voters = [-0.5, -0.25, 0, 0.25, 0.5].map((rating, index) => ({
    ...structuredClone(base),
    districtId: district,
    population: index + 1,
    weights:
      index === 0
        ? { development: 1, transit: 0, service: 0 }
        : { development: 0, transit: 0.25, service: 0.75 },
    ratings: Object.fromEntries(
      policyIds.map((policyId) => [policyId, rating]),
    ),
    support: { a: 0.4, b: 0.3 },
    abstention: 0.3,
    typeId: `poll-fixture-${index}`,
  }));

  s = command(s, {
    type: "startAction",
    slot: "staff1",
    action: { kind: "poll", districtId: district },
  });
  s = advance(s, 45);
  const research = s.candidates[0]!.polls[0]!.research!;
  expect(research.issueWeights.development).toBeCloseTo(1 / 15);
  expect(research.issueWeights.transit).toBeCloseTo(7 / 30);
  expect(research.issueWeights.service).toBeCloseTo(0.7);
  expect(research.policies.map((policy) => policy.policyId)).toEqual(policyIds);
  expect(research.policies.map(({ approval }) => approval)).toEqual(
    policyIds.map(() => [1 / 15, 2 / 15, 3 / 15, 4 / 15, 5 / 15]),
  );
  expect(s.candidates[0]!.polls[0]!.concerns).toEqual([
    "service",
    "transit",
    "development",
  ]);
});
it("recovery completes after 90 seconds, gains five credit, and caps at the initial credit", () => {
  let s = campaign();
  s.candidates[0]!.credibility = 40;
  s = command(s, {
    type: "startAction",
    slot: "candidate",
    action: { kind: "recover" },
  });
  s = advance(s, 89);
  expect(s.candidates[0]!.credibility).toBe(40);
  s = advance(s, 1);
  expect(s.candidates[0]!.credibility).toBe(45);
  s.candidates[0]!.credibility = 58;
  s = command(s, {
    type: "startAction",
    slot: "candidate",
    action: { kind: "recover" },
  });
  s = advance(s, 90);
  expect(s.candidates[0]!.credibility).toBe(60);
});
it("advertisements prepare 15 seconds without billing or contact, then start both", () => {
  let s = command(campaign(), {
    type: "startAction",
    slot: "advertising",
    action: { kind: "advertise", districtId: district, issue: "transit" },
  });
  const awareness = s.voters[0]!.awareness.a;
  s = advance(s, 14);
  expect(s.candidates[0]!.funds).toBe(6060);
  expect(s.voters[0]!.awareness.a).toBe(awareness);
  s = advance(s, 1);
  expect(s.candidates[0]!.slots.advertising.action?.stage).toBe("working");
  expect(s.voters[0]!.awareness.a).toBe(awareness);
  s = advance(s, 1);
  expect(s.candidates[0]!.funds).toBe(6062);
  expect(s.voters[0]!.awareness.a).toBeGreaterThan(awareness!);
});
it("overlapping district outreach has diminishing contact returns", () => {
  const one = campaign(),
    two = campaign();
  for (const [state, count] of [
    [one, 1],
    [two, 2],
  ] as const)
    for (let i = 1; i <= count; i++)
      state.candidates[0]!.slots[i === 1 ? "staff1" : "staff2"].action = {
        kind: "outreach",
        districtId: district,
        issue: "transit",
        startedAt: 0,
        endsAt: null,
        stage: "working",
      };
  const initial = one.voters[0]!.awareness.a!;
  const oneGain = step(one, []).state.voters[0]!.awareness.a! - initial,
    twoGain = step(two, []).state.voters[0]!.awareness.a! - initial;
  expect(twoGain).toBeGreaterThan(oneGain);
  expect(twoGain).toBeLessThan(2 * oneGain);
});
