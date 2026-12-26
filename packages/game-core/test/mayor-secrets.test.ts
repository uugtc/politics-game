import { describe, it, expect } from "vitest";
import { step } from "../src/index.js";
import { mayorInput, mayorStart, mayorRun } from "./mayor-helpers.js";
const coalition = ["development.large", "employment.attract", "health.clinic", "education.learning"];
describe("mayor multiple secrets and evidence", () => {
  it("requires fresh bribery work when reusing a task ID for a different case", () => {
    let s = mayorStart(["health.clinic"]);
    s = step(s, [mayorInput(s, "a", { type: "mayorOrder", id: "reuse", kind: "bribe", people: 10, districtId: "suburban", organizationId: "care" })]).state;
    s = mayorRun(s, 55);
    s = step(s, [mayorInput(s, "a", { type: "mayorOrder", id: "reuse", kind: "bribe", people: 10, districtId: "hillside", organizationId: "care" })]).state;
    s = mayorRun(s, 40);
    expect(s.mayor!.cases.find(c => c.districtId === "hillside")!.active).toBe(false);
  });
  it("does not change bribery speed when a task ID equals its district ID", () => {
    const run = (id: string) => {
      let s = mayorStart(["health.clinic"]);
      s = step(s, [mayorInput(s, "a", { type: "mayorOrder", id, kind: "bribe", people: 10, districtId: "suburban", organizationId: "care" })]).state;
      return mayorRun(s, 50);
    };
    const plain = run("ordinary"), named = run("suburban");
    expect(named.mayor!.cases[0]!.active).toBe(plain.mayor!.cases[0]!.active);
    expect(named.mayor!.candidates[0]!.funds).toBeCloseTo(plain.mayor!.candidates[0]!.funds, 8);
  });
  it("gives independent important notices unique acknowledgement IDs", () => {
    let s = mayorRun(mayorStart(coalition), 120);
    s = step(s, [mayorInput(s, "a", { type: "mayorDeal", organizationId: "builders" }), mayorInput(s, "a", { type: "mayorDeal", organizationId: "foreign" })]).state;
    s = step(s, [mayorInput(s, "a", { type: "mayorEndDeal", organizationId: "builders" }), mayorInput(s, "a", { type: "mayorEndDeal", organizationId: "foreign" })]).state;
    const notices = s.mayor!.candidates[0]!.notices;
    expect(new Set(notices.map(n => n.id)).size).toBe(notices.length);
  });
  it("does not permanently skip a crime commanded on the investigation completion second", () => {
    let s = mayorRun(mayorStart(coalition), 120);
    s = step(s, [mayorInput(s, "b", { type: "mayorOrder", id: "first", kind: "financeInvestigate", people: 100 })]).state;
    s = mayorRun(s, 29);
    s = step(s, [mayorInput(s, "a", { type: "mayorDeal", organizationId: "builders" }), mayorInput(s, "b", { type: "mayorOrder", id: "second", kind: "financeInvestigate", people: 100 })]).state;
    s = mayorRun(s, 31);
    expect(s.mayor!.candidates[1]!.evidence).toHaveLength(1);
  });
  it("supports multiple independent contracts, and cannot pay twice for the same contract", () => {
    let s = mayorRun(mayorStart(coalition), 120);
    let r = step(s, [mayorInput(s, "a", { type: "mayorDeal", organizationId: "builders" }), mayorInput(s, "a", { type: "mayorDeal", organizationId: "foreign" })]);
    expect(r.results.every(r => r.status === "applied")).toBe(true); s = r.state;
    expect(s.mayor!.candidates[0]!.funds).toBe(140);
    r = step(s, [mayorInput(s, "a", { type: "mayorDeal", organizationId: "builders" })]);
    expect(r.results[0]!.status).toBe("rejected");
    expect(r.state.mayor!.candidates[0]!.contracts).toHaveLength(2);
  });
  it("finds multiple funding contracts without revealing unrelated field evidence", () => {
    let s = mayorRun(mayorStart(coalition), 120);
    s = step(s, [mayorInput(s, "a", { type: "mayorDeal", organizationId: "builders" }), mayorInput(s, "a", { type: "mayorDeal", organizationId: "foreign" }), mayorInput(s, "a", { type: "mayorHire", districtId: "suburban" }), mayorInput(s, "b", { type: "mayorOrder", id: "invest", kind: "financeInvestigate", people: 10 })]).state;
    s = mayorRun(s, 95);
    const evidence = s.mayor!.candidates[1]!.evidence;
    expect(evidence).toHaveLength(2);
    expect(evidence.every(e => e.kind === "funding")).toBe(true);
    const e = evidence.find(e => s.mayor!.cases.find(c => c.id === e.caseId)!.organizationId === "builders")!;
    s = step(s, [mayorInput(s, "b", { type: "mayorPublish", evidenceId: e.id })]).state;
    expect(s.mayor!.candidates[0]!.contracts.find(c => c.organizationId === "builders")!.stopped).toBe(true);
    expect(s.mayor!.candidates[0]!.contracts.find(c => c.organizationId === "foreign")!.stopped).toBe(false);
    const credibility = s.mayor!.candidates[0]!.credibility;
    const repeat = step(s, [mayorInput(s, "b", { type: "mayorPublish", evidenceId: e.id })]);
    expect(repeat.results[0]!.status).toBe("rejected");
    expect(repeat.state.mayor!.candidates[0]!.credibility).toBe(credibility);
    expect(repeat.state.phase).toBe("campaign");
  });
  it("captures offences committed during an ongoing investigation", () => {
    let s = mayorRun(mayorStart(coalition), 120);
    s = step(s, [mayorInput(s, "b", { type: "mayorOrder", id: "invest", kind: "financeInvestigate", people: 10 })]).state;
    s = mayorRun(s, 30);
    s = step(s, [mayorInput(s, "a", { type: "mayorDeal", organizationId: "builders" })]).state;
    s = mayorRun(s, 65);
    expect(s.mayor!.candidates[1]!.evidence).toHaveLength(1);
    expect(s.mayor!.candidates[1]!.evidence[0]!.through).toBeGreaterThanOrEqual(210);
  });
  it("expires only temporary workers, including after assignment changes", () => {
    let s = mayorRun(mayorStart(), 120);
    s = step(s, [mayorInput(s, "a", { type: "mayorHire", districtId: "suburban" })]).state;
    s = mayorRun(s, 60);
    const hire = s.mayor!.candidates[0]!.hires[0]!;
    const r = step(s, [mayorInput(s, "a", { type: "mayorOrder", id: "all", kind: "outreach", people: 120, districtId: "suburban", issue: "housing" })]);
    expect(r.results[0]!.status).toBe("applied"); s = r.state;
    s = mayorRun(s, hire.endsAt - s.elapsed);
    const task = s.mayor!.candidates[0]!.tasks[0]!;
    expect(task.normal).toBe(100); expect(task.hires).toHaveLength(0);
  });
  it("records unpaid restitution as debt and repays it from later income", () => {
    let s = mayorRun(mayorStart(coalition), 120);
    s = step(s, [mayorInput(s, "a", { type: "mayorDeal", organizationId: "builders" }), mayorInput(s, "b", { type: "mayorOrder", id: "invest", kind: "financeInvestigate", people: 20 })]).state;
    s = mayorRun(s, 46);
    s.mayor!.candidates[0]!.funds = 0;
    const evidence = s.mayor!.candidates[1]!.evidence[0]!;
    s = step(s, [mayorInput(s, "b", { type: "mayorPublish", evidenceId: evidence.id })]).state;
    const debt = s.mayor!.candidates[0]!.debt;
    expect(debt).toBeGreaterThan(0);
    s = step(s, [mayorInput(s, "a", { type: "mayorOrder", id: "fund", kind: "fundraise", people: 100, districtId: "suburban" })]).state;
    s = mayorRun(s, 120);
    expect(s.mayor!.candidates[0]!.debt).toBeLessThan(debt);
    expect(s.mayor!.candidates[0]!.funds).toBeGreaterThanOrEqual(0);
  });
  it("prevents late new offences and leaves no unsupported loss condition", () => {
    const s = mayorRun(mayorStart(), 1051);
    const r = step(s, [mayorInput(s, "a", { type: "mayorHire", districtId: "suburban" })]);
    expect(r.results[0]).toMatchObject({ status: "rejected", code: "illegal_closed" });
    expect(r.state.phase).toBe("campaign");
  });
});
