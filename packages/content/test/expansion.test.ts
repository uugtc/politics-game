import { expect, it } from "vitest";
import { scenarios } from "../src/index.js";

it("gives each scenario a distinct population composition, with minority views retained", () => {
  const signatures = scenarios.map((s) => JSON.stringify(s.districts.map((d) =>
    d.groups.map((g) => [g.share, ...g.types.map((t) => t.share)]),
  )));
  expect(new Set(signatures).size).toBe(scenarios.length);
  for (const s of scenarios) {
    for (const d of s.districts) {
      expect(d.groups.reduce((n, g) => n + g.share, 0)).toBeCloseTo(1);
      for (const g of d.groups) {
        expect(g.share).toBeGreaterThan(0);
        expect(g.types.reduce((n, t) => n + t.share, 0)).toBeCloseTo(1);
        for (const t of g.types) expect(t.share).toBeGreaterThan(0);
      }
    }
  }
});

it("provides a budget-compatible demand shuttle with a commuter/access tradeoff", () => {
  for (const s of scenarios) {
    const policy = s.policies.find((p) => p.id === "transit.demand");
    expect(policy).toBeDefined();
    expect(policy!.issue).toBe("transit");
    const cost = Object.entries(s.defaultPolicies).reduce((n, [issue, id]) =>
      n + (issue === "transit" ? policy!.cost : s.policies.find((p) => p.id === id)!.cost), 0);
    expect(cost).toBeLessThanOrEqual(s.budget);
    const groups = s.districts.flatMap((d) => d.groups);
    const commuter = groups.find((g) => g.id === "commuters")!.types[0]!;
    const elderly = groups.find((g) => g.id === "elderly")!.types[0]!;
    expect(commuter.ratings["transit.demand"]).toBeLessThan(commuter.ratings["transit.expand"]!);
    expect(elderly.ratings["transit.demand"]).toBeGreaterThan(elderly.ratings["transit.maintain"]!);
    for (const g of groups) for (const t of g.types) {
      expect(Object.keys(t.ratings).sort()).toEqual(s.policies.map((p) => p.id).sort());
      expect(Object.values(t.ratings).every((v) => Number.isFinite(v) && v >= -1 && v <= 1)).toBe(true);
    }
  }
});
