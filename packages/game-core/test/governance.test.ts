import { describe, expect, it } from "vitest";
import { createGovernanceMatch, advanceGovernance, applyGovernanceCommand, governanceView, npcCommands } from "../src/governance/index.js";

const create = () => createGovernanceMatch({ id: "test", seed: 19, humanPartyIds: ["party-1", "party-2", "party-3", "party-4"] });
const governing = () => { const s = create(); s.phase = "governing"; s.parties.forEach((p) => p.seats = 10); return s; };
describe("governance rules", () => {
  it("runs two elections and two complete terms without human input", () => {
    const s = create(); advanceGovernance(s, 2400);
    expect(s.phase).toBe("finished"); expect(s.elections).toHaveLength(2);
    expect(s.parties.every((p) => p.scores.length === 2)).toBe(true);
    expect(s.parties.reduce((n, p) => n + p.seats, 0)).toBe(40);
    expect(s.winners.length).toBeGreaterThan(0);
  });
  it("continues neutral administration when no majority forms", () => {
    const s = create(); s.phase = "formation"; s.parties.forEach((p) => p.seats = 10);
    advanceGovernance(s, 60);
    expect(s.phase).toBe("governing"); expect(s.governmentId).toBeNull();
    expect(applyGovernanceCommand(s, "party-1", { type: "supportGovernment", partyId: "party-1", join: true }).ok).toBe(true);
    for (const id of ["party-2", "party-3"]) applyGovernanceCommand(s, id, { type: "supportGovernment", partyId: "party-1", join: true });
    expect(s.governmentId).toBe("party-1");
  });
  it("votes on a fixed deadline and invalidates votes when the bill changes", () => {
    const s = governing(); applyGovernanceCommand(s, "party-1", { type: "propose", proposal: { kind: "tax", level: 1 } }); advanceGovernance(s, 1);
    const bill = s.bills[0]!;
    applyGovernanceCommand(s, "party-2", { type: "vote", billId: bill.id, revision: 1, choice: "yes" });
    expect(applyGovernanceCommand(s, "party-1", { type: "amend", billId: bill.id, revision: 1, proposal: { kind: "tax", level: 2 } }).ok).toBe(true);
    expect(bill.ballots).toEqual({});
    expect(governanceView(s, "party-3").bills[0]!.revisions).toHaveLength(2);
    expect(governanceView(s, "party-3").bills[0]!.revisions[0]!.proposal).toEqual({ kind: "tax", level: 1 });
    expect(applyGovernanceCommand(s, "party-2", { type: "vote", billId: bill.id, revision: 1, choice: "yes" }).code).toBe("stale_revision");
    advanceGovernance(s, 90); expect(bill.status).toBe("rejected");
    expect(applyGovernanceCommand(s, "party-2", { type: "vote", billId: bill.id, revision: 2, choice: "yes" }).ok).toBe(false);
  });
  it("protects private votes, funds and offers until their proper disclosure", () => {
    const s = governing(); applyGovernanceCommand(s, "party-1", { type: "propose", proposal: { kind: "tax", level: 1 } }); advanceGovernance(s, 1);
    const bill = s.bills[0]!;
    applyGovernanceCommand(s, "party-1", { type: "vote", billId: bill.id, revision: 1, choice: "yes" });
    applyGovernanceCommand(s, "party-1", { type: "offer", to: ["party-2"], billId: bill.id, requestedVote: "yes", conditionBillId: null, conditionVote: "yes", text: "この案をお願いします" });
    const outsider = governanceView(s, "party-3");
    expect(outsider.bills[0]!.votes).toBeNull(); expect(outsider.bills[0]!.selfVote).toBeNull();
    expect(outsider.offers).toHaveLength(0); expect("funds" in outsider.parties[0]!).toBe(false);
    expect(governanceView(s, "party-2").offers).toHaveLength(1);
  });
  it("does not turn accepting an offer into an enforced vote", () => {
    const s = governing(); applyGovernanceCommand(s, "party-1", { type: "propose", proposal: { kind: "tax", level: 1 } }); advanceGovernance(s, 1);
    const bill = s.bills[0]!;
    applyGovernanceCommand(s, "party-1", { type: "offer", to: ["party-2"], billId: bill.id, requestedVote: "yes", conditionBillId: null, conditionVote: "yes", text: "" });
    expect(applyGovernanceCommand(s, "party-2", { type: "respondOffer", offerId: s.offers[0]!.id, accept: true }).ok).toBe(true);
    expect(bill.ballots["party-2"]).toBeUndefined();
    expect(applyGovernanceCommand(s, "party-2", { type: "vote", billId: bill.id, revision: 1, choice: "no" }).ok).toBe(true);
  });
  it("only pauses a solo match and preserves the same party on reconnect", () => {
    const solo = createGovernanceMatch({ id: "solo", seed: 2, humanPartyIds: ["party-1"] });
    expect(applyGovernanceCommand(solo, "party-1", { type: "pause", paused: true }).ok).toBe(true);
    advanceGovernance(solo, 15); expect(solo.elapsed).toBe(0);
    expect(applyGovernanceCommand(create(), "party-1", { type: "pause", paused: true }).ok).toBe(false);
  });
  it("rejects malformed inputs and does not spend city funds on campaign actions", () => {
    const s = create(); s.phase = "campaign";
    const cash = s.cash;
    expect(applyGovernanceCommand(s, "party-1", { type: "allocate", allocations: { station: 4, bad: 0 } }).ok).toBe(false);
    expect(applyGovernanceCommand(s, "party-1", { type: "leader", districtId: "station", kind: "speech" }).ok).toBe(true);
    expect(s.cash).toBe(cash); expect(s.parties[0]!.funds).toBeLessThan(100);
  });
  it("reserves enough debate capacity for all guaranteed opposition submissions", () => {
    const s = governing(); s.phaseElapsed = 300; s.elapsed = 300; s.governanceSeconds = 300; s.governmentId = "party-1";
    for (let i = 0; i < 2; i++) expect(applyGovernanceCommand(s, "party-1", { type: "propose", priority: true, proposal: { kind: "tax", level: 1 } }).ok).toBe(true);
    advanceGovernance(s, 59);
    for (const party of s.parties) for (let i = 0; i < 2; i++) expect(applyGovernanceCommand(s, party.id, { type: "propose", proposal: { kind: "tax", level: 1 } }).ok).toBe(true);
    advanceGovernance(s, 361);
    expect(s.bills.filter((b) => !b.priority && b.status === "rejected")).toHaveLength(8);
    expect(s.bills.filter((b) => !b.priority && b.status === "withdrawn")).toHaveLength(0);
  });
  it("limits leader activity to four consequential choices per election", () => {
    const s = create(); s.phase = "campaign";
    for (let i = 0; i < 4; i++) {
      expect(applyGovernanceCommand(s, "party-1", { type: "leader", districtId: "station", kind: "speech" }).ok).toBe(true);
      advanceGovernance(s, 30);
    }
    expect(applyGovernanceCommand(s, "party-1", { type: "leader", districtId: "station", kind: "speech" }).code).toBe("leader_limit");
  });
  it("lets the computer government use its additional agenda opportunities", () => {
    const s = governing(); s.governmentId = "party-1"; s.parties[0]!.regularBillsUsed = 2;
    expect(npcCommands(governanceView(s, "party-1")).some((c) => c.type === "propose" && c.priority)).toBe(true);
  });
  it("does not let hidden rival votes or funds affect computer decisions", () => {
    const a = governing(); applyGovernanceCommand(a, "party-1", { type: "propose", proposal: { kind: "tax", level: 1 } });
    const b = structuredClone(a); b.parties[2]!.funds = 0; b.bills[0]!.ballots["party-3"] = "yes";
    expect(npcCommands(governanceView(a, "party-2"))).toEqual(npcCommands(governanceView(b, "party-2")));
  });
  it("lets a computer party request support with a structured reciprocal offer", () => {
    const s = governing();
    for (const id of ["party-1", "party-2"]) applyGovernanceCommand(s, id, { type: "propose", proposal: { kind: "policy", policyId: "transfer", districtId: "station", scale: 1, funding: "cash" } });
    const offer = npcCommands(governanceView(s, "party-1")).find((command) => command.type === "offer");
    expect(offer).toMatchObject({ type: "offer", to: ["party-2"], billId: s.bills[0]!.id, conditionBillId: s.bills[1]!.id });
    expect(offer && applyGovernanceCommand(s, "party-1", offer).ok).toBe(true);
    expect(s.bills[1]!.ballots["party-1"]).toBeUndefined();
  });
  it("does not have the computer promise unfunded ongoing services", () => {
    const s = governing(); s.taxLevel = -2; s.cash = 200;
    applyGovernanceCommand(s, "party-1", { type: "propose", proposal: { kind: "policy", policyId: "clinic", districtId: "all", scale: 1, funding: "cash" } });
    const commands = npcCommands(governanceView(s, "party-2"));
    expect(commands.find((c) => c.type === "vote" && c.billId === s.bills[0]!.id)).toMatchObject({ choice: "no" });
  });
  it("records betrayal of either side of a private exchange without automatic voter punishment", () => {
    const s = governing();
    applyGovernanceCommand(s, "party-1", { type: "propose", proposal: { kind: "tax", level: 1 } });
    applyGovernanceCommand(s, "party-2", { type: "propose", proposal: { kind: "tax", level: -1 } });
    applyGovernanceCommand(s, "party-1", { type: "offer", to: ["party-2"], billId: s.bills[0]!.id, requestedVote: "yes", conditionBillId: s.bills[1]!.id, conditionVote: "yes", text: "互いの法案に協力" });
    applyGovernanceCommand(s, "party-2", { type: "respondOffer", offerId: s.offers[0]!.id, accept: true });
    applyGovernanceCommand(s, "party-1", { type: "vote", billId: s.bills[1]!.id, revision: 1, choice: "no" });
    advanceGovernance(s, 90);
    expect(s.parties[1]!.trust["party-1"]).toBe(30);
    expect(s.parties[0]!.credibility).toBe(60);
    expect(governanceView(s, "party-3").self.trust).toEqual({});
  });
});
