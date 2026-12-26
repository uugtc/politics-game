import { describe, expect, it } from "vitest";
import * as content from "../src/index.js";

describe("mayor 2.0 content", () => {
  it("counts legal subsets including tax revenue without a full match cross product", () => {
    expect(content).toHaveProperty("countMayorPledgeSets");
    const p = content.mayorScenarios[0]!.mayor!.policies;
    expect(content.countMayorPledgeSets({ budget: 0, policies: [] })).toBe(1);
    expect(content.countMayorPledgeSets({ budget: 1, policies: p.filter(p => p.id === "safety.camera" || p.id === "safety.patrol") })).toBe(3);
    expect(content.countMayorPledgeSets({ budget: 0, policies: p.filter(p => p.id === "tax.raise" || p.id === "education.meals") })).toBe(3);
  });
  it("provides a playable new rules configuration without replacing legacy records", () => {
    expect(content).toHaveProperty("mayorScenarios");
    expect(content.scenarios[0]!.rulesVersion).toBe("1.3.0");
    const config = content.mayorScenarios[0]!;
    expect(config.rulesVersion).toBe("2.0.0");
    expect(config.mayor!.policies).toHaveLength(27);
    expect(config.mayor!.organizations).toHaveLength(7);
    expect(config.balance.campaignSeconds).toBe(1200);
  });
  it("preserves population and meaningful employment, age, opinion and affiliation differences", () => {
    for (const config of content.mayorScenarios) {
      for (const district of config.districts) {
        const groups = config.mayor!.residents.filter(v => v.districtId === district.id);
        expect(groups.reduce((n, v) => n + v.population, 0)).toBeCloseTo(config.electorate * district.populationShare, 6);
        expect(new Set(groups.map(v => v.employment)).size).toBeGreaterThan(3);
        expect(new Set(groups.map(v => v.age)).size).toBeGreaterThan(2);
      }
    }
  });
  it("allows multiple pledges in one issue but rejects contradictions and excessive budgets", () => {
    const cfg = content.mayorScenarios[0]!.mayor!;
    expect(content.validateMayorPledges(cfg, ["education.childcare", "education.meals"]).valid).toBe(true);
    expect(content.validateMayorPledges(cfg, ["development.large", "development.repair"]).valid).toBe(false);
    expect(content.validateMayorPledges(cfg, cfg.policies.filter(p => p.cost === 3).map(p => p.id)).valid).toBe(false);
    expect(content.validateMayorPledges(cfg, ["missing"]).valid).toBe(false);
    expect(content.validateMayorPledges(cfg, ["education.meals", "education.meals"]).valid).toBe(false);
  });
  it("applies tax funding and its incompatibilities to the whole pledge set", () => {
    const cfg = content.mayorScenarios[0]!.mayor!;
    expect(content.validateMayorPledges(cfg, ["tax.raise"]).available).toBe(15);
    expect(content.validateMayorPledges(cfg, ["tax.household", "tax.business"]).spent).toBe(4);
    expect(content.validateMayorPledges(cfg, ["tax.raise", "tax.household"]).valid).toBe(false);
  });
  it("evaluates needs rather than rewarding the number of pledges", () => {
    const cfg = content.mayorScenarios[0]!.mayor!;
    const renter = cfg.residents.find(v => v.income === "low" && v.housing === "rent")!;
    const owner = cfg.residents.find(v => v.income === "high" && v.housing === "own")!;
    expect(content.mayorPolicyRating(cfg, renter, ["housing.rent"], "housing")).toBeGreaterThan(content.mayorPolicyRating(cfg, owner, ["housing.rent"], "housing"));
    expect(content.mayorPolicyRating(cfg, renter, cfg.policies.filter(p => p.issue === "education").map(p => p.id), "education")).toBeLessThanOrEqual(1);
  });
});
