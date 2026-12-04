import { describe, expect, it } from "vitest";
import { createGovernanceMatch, forecastFinance, applyGovernanceCommand, advanceGovernance } from "../src/governance/index.js";

const create = () => createGovernanceMatch({ id: "finance", seed: 42, humanPartyIds: ["party-1", "party-2", "party-3", "party-4"] });
describe("governance finance", () => {
  it("does not count a loan as recurring revenue and projects every remaining repayment", () => {
    const state = create();
    state.loans.push({ id: "loan", principal: 40, remaining: 40, rate: .03, yearsLeft: 4, annualPrincipal: 10 });
    state.cash += 40;
    const forecast = forecastFinance(state);
    expect(forecast.rows.length).toBeGreaterThanOrEqual(4);
    expect(forecast.rows[0]!.revenue).toBe(100);
    expect(forecast.rows.slice(0, 4).reduce((sum, row) => sum + row.repayment, 0)).toBeCloseTo(43);
    expect(forecast.debt).toBe(40);
    expect(forecast.affordable).toBe(true);
  });
  it("permits a useful school loan supported by general taxes", () => {
    const state = create(); state.phase = "governing";
    for (const p of state.parties) p.seats = 10;
    expect(applyGovernanceCommand(state, "party-1", { type: "propose", proposal: { kind: "policy", policyId: "school", districtId: "residential", scale: 1, funding: "debt" } }).ok).toBe(true);
    advanceGovernance(state, 1);
    const bill = state.bills[0]!;
    for (const p of state.parties.slice(0, 3)) expect(applyGovernanceCommand(state, p.id, { type: "vote", billId: bill.id, revision: bill.revision, choice: "yes" }).ok).toBe(true);
    advanceGovernance(state, state.config.debateSeconds + 250);
    expect(state.projects.some((p) => p.policyId === "school" && p.completed)).toBe(true);
    expect(state.metrics.education).toBeGreaterThan(43);
    expect(forecastFinance(state).affordable).toBe(true);
    expect(forecastFinance(state).coverage).toBe(1);
  });
  it("discounts service that cannot be maintained rather than rewarding last-minute borrowing", () => {
    const state = create(); state.cash = 0;
    state.projects.push({ id: "overspend", policyId: "clinic", districtId: "all", scale: 2, cost: 80, upkeep: 70, startsAt: 0, completesAt: 0, completed: true, proposerId: "party-1" });
    state.loans.push({ id: "late-loan", principal: 80, remaining: 80, rate: .03, yearsLeft: 4, annualPrincipal: 20 });
    const forecast = forecastFinance(state);
    expect(forecast.affordable).toBe(false);
    expect(forecast.minCash).toBeLessThan(0);
    expect(forecast.coverage).toBeLessThan(1);
    expect(forecast.sustainableMetrics.care).toBeLessThan(70);
  });
  it("does not award unfinished construction its completed benefits", () => {
    const state = create();
    state.projects.push({ id: "future", policyId: "school", districtId: "all", scale: 2, cost: 80, upkeep: 4, startsAt: 0, completesAt: 999, completed: false, proposerId: "party-1" });
    expect(forecastFinance(state).sustainableMetrics.education).toBeCloseTo(43);
  });
  it("does not treat temporary cash reserves as permanent funding for recurring deficits", () => {
    const state = create(); state.taxLevel = -2; state.cash = 100;
    state.projects.push({ id: "ongoing", policyId: "transfer", districtId: "station", scale: 1, cost: 4, upkeep: 1, startsAt: 0, completesAt: 0, completed: true, proposerId: "party-1" });
    const forecast = forecastFinance(state);
    expect(forecast.minCash).toBeGreaterThan(0);
    expect(forecast.structuralBalance).toBe(-1);
    expect(forecast.affordable).toBe(false);
    expect(forecast.coverage).toBeCloseTo(80 / 81);
  });
});
