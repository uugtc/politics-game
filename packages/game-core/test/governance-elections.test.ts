import { describe, expect, it } from "vitest";
import { governanceBaseline } from "@politics/content";
import { createGovernanceMatch, applyGovernanceCommand, advanceGovernance, governanceView } from "../src/governance/index.js";
import { campaignTick, tallyElection } from "../src/governance/campaign.js";

const create = () => createGovernanceMatch({ id: "election", seed: 41, humanPartyIds: ["party-1", "party-2", "party-3", "party-4"] });
describe("governance election accountability", () => {
  it("lets residents' lived outcomes affect the incumbent at reelection", () => {
    const a = create(); a.phase = "campaign"; a.term = 2; a.governmentId = "party-1"; a.coalition = ["party-1"];
    const b = structuredClone(a);
    for (const d of b.districts) for (const key of Object.keys(governanceBaseline) as (keyof typeof governanceBaseline)[]) d.metrics[key] -= 8;
    for (let i = 0; i < 60; i++) { campaignTick(a); campaignTick(b); }
    expect(a.districts[0]!.support["party-1"]!).toBeGreaterThan(b.districts[0]!.support["party-1"]!);
  });
  it("draws tied subsets reproducibly without a fixed party-ID advantage", () => {
    for (const excluded of ["party-1", "party-4"]) {
      const counts: Record<string, number> = {};
      const s = create();
      for (let seed = 1; seed <= 6000; seed++) {
        s.seed = seed;
        for (const d of s.districts) for (const p of s.parties) d.support[p.id] = p.id === excluded ? 0 : .25;
        tallyElection(s);
        const winner = s.parties.find((p) => p.seats === 14)!;
        counts[winner.id] = (counts[winner.id] ?? 0) + 1;
      }
      expect(Object.values(counts)).toHaveLength(3);
      for (const n of Object.values(counts)) { expect(n).toBeGreaterThan(1740); expect(n).toBeLessThan(2260); }
    }
    const a = create(), b = create(); tallyElection(a); tallyElection(b); expect(a.elections).toEqual(b.elections);
  });
  it("keeps the historical voting weights after seats change in the next election", () => {
    const s = create(); s.phase = "governing";
    s.parties.forEach((p) => p.seats = 10);
    applyGovernanceCommand(s, "party-1", { type: "propose", proposal: { kind: "tax", level: 1 } });
    const bill = s.bills[0]!;
    for (const p of s.parties.slice(0, 3)) applyGovernanceCommand(s, p.id, { type: "vote", billId: bill.id, revision: 1, choice: "yes" });
    advanceGovernance(s, 90); expect(bill.status).toBe("passed");
    s.parties[0]!.seats = 25; s.parties[1]!.seats = 5; s.parties[2]!.seats = 5; s.parties[3]!.seats = 5;
    expect(governanceView(s, "party-1").bills[0]!.seatWeights).toEqual({ "party-1": 10, "party-2": 10, "party-3": 10, "party-4": 10 });
  });
});
