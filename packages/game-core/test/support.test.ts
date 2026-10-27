import { describe, it, expect } from "vitest";
import { config } from "@politics/content";
import { createMatch, updateSupport, tally } from "../src/index.js";
describe("population support", () => {
  it.each([2, 4])("preserves symmetry and mass with %i candidates", (n) => {
    let s = createMatch(
      config,
      Array.from({ length: n }, (_, i) => `c${i}`),
      7,
    );
    for (let i = 0; i < 90; i++) s = updateSupport(s, 1);
    for (const v of s.voters) {
      expect(
        Object.values(v.support).reduce((a, b) => a + b, v.abstention),
      ).toBeCloseTo(1, 12);
      const supports = Object.values(v.support);
      expect(supports.every((x) => x > 0)).toBe(true);
      for (const x of supports) expect(x).toBeCloseTo(supports[0]!, 12);
    }
  });
  it("candidate order cannot determine the votes", () => {
    const a = createMatch(config, ["a", "b", "c", "d"], 3),
      b = createMatch(config, ["d", "b", "a", "c"], 3);
    expect(tally(a).votes).toEqual(tally(b).votes);
  });
  it("understanding an unpopular policy can reduce support", () => {
    let s = createMatch(config, ["a", "b"], 3);
    const v = s.voters[0]!;
    v.weights = { development: 1, transit: 0, service: 0 };
    v.ratings[s.candidates[0]!.policies.development] = -1;
    v.understanding.a!.development = 1;
    v.understanding.b!.development = 0;
    for (let i = 0; i < 180; i++) s = updateSupport(s, 1);
    expect(s.voters[0]!.support.a).toBeLessThan(s.voters[0]!.support.b!);
  });
  it("does not mutate previous snapshots", () => {
    const s = createMatch(config, ["a", "b"], 1);
    const previous = structuredClone(s);
    updateSupport(s, 1);
    expect(s).toEqual(previous);
  });
});
