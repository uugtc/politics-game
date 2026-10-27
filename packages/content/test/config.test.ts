import { describe, expect, it } from "vitest";
import { config, getConfig, scenarios } from "../src/index.js";

describe("content scenarios", () => {
  it("exports three valid scenarios with policy-compatible default budgets", () => {
    expect(scenarios.map(({ scenarioId }) => scenarioId)).toEqual([
      "employment",
      "traffic",
      "services",
    ]);
    for (const scenario of scenarios) {
      const byId = new Map(
        scenario.policies.map((policy) => [policy.id, policy]),
      );
      expect(scenario.cityName).toBe("川瀬市");
      expect(scenario.districts).toHaveLength(4);
      expect(scenario.districts.map(({ label }) => label)).toEqual([
        "駅前地区",
        "工場地区",
        "住宅地区",
        "丘陵地区",
      ]);
      expect(
        scenario.districts.reduce(
          (sum, district) => sum + district.populationShare,
          0,
        ),
      ).toBeCloseTo(1);
      expect(
        scenario.districts.every((district) => district.groups.length === 2),
      ).toBe(true);
      for (const district of scenario.districts) {
        expect(
          district.groups.reduce((sum, group) => sum + group.share, 0),
        ).toBeCloseTo(1);
        for (const group of district.groups) {
          expect(group.types.length).toBeGreaterThanOrEqual(2);
          expect(group.types.length).toBeLessThanOrEqual(3);
          expect(
            group.types.reduce((sum, type) => sum + type.share, 0),
          ).toBeCloseTo(1);
          for (const type of group.types) {
            expect(
              Object.values(type.weights).reduce(
                (sum, weight) => sum + weight,
                0,
              ),
            ).toBeCloseTo(1);
            expect(
              Object.values(type.ratings).every(
                (rating) => rating >= -1 && rating <= 1,
              ),
            ).toBe(true);
            for (const issue of [
              "development",
              "transit",
              "service",
            ] as const) {
              expect(
                type.ratings[scenario.defaultPolicies[issue]],
              ).toBeDefined();
            }
          }
        }
      }
      expect(
        Object.entries(scenario.defaultPolicies).every(
          ([issue, id]) => byId.get(id)?.issue === issue,
        ),
      ).toBe(true);
      expect(
        Object.values(scenario.defaultPolicies).reduce(
          (sum, id) => sum + (byId.get(id)?.cost ?? Infinity),
          0,
        ),
      ).toBeLessThanOrEqual(scenario.budget);
      expect(
        scenario.organizations.every((organization) =>
          byId.has(organization.policyId),
        ),
      ).toBe(true);
      expect(
        scenario.news.every(
          (news) => news.weightBoost > 0 && news.duration > 0,
        ),
      ).toBe(true);
      expect(scenario.news.every((news) => news.at === 480)).toBe(true);
    }
  });

  it("changes resident issue priorities across scenario alternatives", () => {
    const signature = scenarios.map((scenario) =>
      JSON.stringify(
        scenario.districts.flatMap((district) =>
          district.groups.flatMap((group) =>
            group.types.map((type) => type.weights),
          ),
        ),
      ),
    );
    expect(new Set(signature).size).toBe(scenarios.length);
  });

  it("provides employment as the default and rejects unknown scenario IDs", () => {
    expect(config).toBe(getConfig("employment"));
    expect(() => getConfig("unknown")).toThrow(/unknown scenario/i);
  });
});

it("temporary news has valid timing and unique ids and medium news is rarer and stronger", () => {
  for (const scenario of scenarios) {
    const all = scenario.transientNews ?? [];
    const small = all.filter(n => n.tier === 'small'), medium = all.filter(n => n.tier === 'medium');
    expect(small.length).toBeGreaterThan(medium.length);
    expect(medium.length).toBeGreaterThan(0);
    expect(new Set(all.map(n=>n.id)).size).toBe(all.length);
    expect(all.every(n=>n.at>0 && n.at<scenario.balance.campaignSeconds && n.riseSeconds>0 && n.decaySeconds>0)).toBe(true);
    expect(Math.max(...small.map(n=>n.weightBoost))).toBeLessThan(Math.min(...medium.map(n=>n.weightBoost)));
  }
});
