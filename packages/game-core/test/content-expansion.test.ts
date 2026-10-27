import { it, expect } from "vitest";
import { getConfig } from "@politics/content";
import { createMatch, step } from "../src/index.js";
import { input, advance } from "./helpers.js";

it("surveys the new policy using the scenario's real population mix", () => {
  const config = getConfig("services");
  let s = createMatch(config, ["a", "b"], 7);
  expect(s.voters.reduce((n, voter) => n + voter.population, 0)).toBeCloseTo(10_000);
  for (const v of s.voters) expect(v.awareness.a).toBe(v.awareness.b);
  const result = step(s, [
    input(s, { type: "selectPolicies", policies: { ...config.defaultPolicies, transit: "transit.demand" }, focus: "transit" }),
    input(s, { type: "ready" }),
    input(s, { type: "ready" }, "b"),
  ]);
  expect(result.results.every((r) => r.status === "applied")).toBe(true);
  s = result.state;
  s = step(s, [input(s, { type: "startAction", slot: "staff1", action: { kind: "poll", districtId: "hillside" } })]).state;
  s = advance(s, 45);
  const bins = s.candidates[0]!.polls[0]!.research!.policies.find((p) => p.policyId === "transit.demand")!.approval;
  // 80% elderly * 85% type 1 + 20% self-employed * 70% type 2.
  expect(bins[4]).toBeCloseTo(0.82);
  expect(bins[3]).toBeCloseTo(0.18);
  expect(bins.slice(0, 3)).toEqual([0, 0, 0]);
  expect(s.candidates[1]!.polls).toHaveLength(0);
});
