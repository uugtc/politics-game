import { describe, it, expect } from "vitest";
import { mayorScenarios } from "@politics/content";
import { createMatch, step, type MatchState, type AppliedInput } from "../src/index.js";
import type { GameCommand } from "@politics/protocol";
import { mayorInput, mayorStart, mayorRun } from "./mayor-helpers.js";
describe("mayor workforce and donations", () => {
  it("creates the new state and rejects staffing beyond the shared pool", () => {
    let s = mayorStart();
    expect(s.mayor).toBeDefined();
    const first = step(s, [mayorInput(s, "a", { type: "mayorOrder", id: "one", kind: "outreach", people: 70, districtId: "suburban", issue: "education" })]);
    expect(first.results[0]!.status).toBe("applied"); s = first.state;
    const next = step(s, [mayorInput(s, "a", { type: "mayorOrder", id: "two", kind: "poll", people: 31, districtId: "hillside" })]);
    expect(next.results[0]).toMatchObject({ status: "rejected", code: "insufficient_people" });
    expect(next.state.mayor!.candidates[0]!.tasks).toHaveLength(1);
  });
  it("has no spontaneous donation and funds remain unchanged when idle", () => {
    const s = mayorRun(mayorStart(), 180);
    expect(s.mayor!.candidates.map(c => c.funds)).toEqual([100, 100]);
  });
  it("does not amplify outreach by splitting one assignment", () => {
    let a = mayorStart(), b = mayorStart();
    a = step(a, [mayorInput(a, "a", { type: "mayorOrder", id: "one", kind: "outreach", people: 40, districtId: "suburban", issue: "education" })]).state;
    b = step(b, [mayorInput(b, "a", { type: "mayorOrder", id: "one", kind: "outreach", people: 20, districtId: "suburban", issue: "education" }), mayorInput(b, "a", { type: "mayorOrder", id: "two", kind: "outreach", people: 20, districtId: "suburban", issue: "education" })]).state;
    a = mayorRun(a, 60); b = mayorRun(b, 60);
    expect(a.mayor!.voters.map(v => v.support.a)).toEqual(b.mayor!.voters.map(v => v.support.a));
    expect(a.mayor!.candidates[0]!.funds).toBeCloseTo(b.mayor!.candidates[0]!.funds, 8);
  });
  it("collects shared finite donation pools symmetrically for equal campaigns", () => {
    let s = mayorStart();
    s = step(s, ["a", "b"].map(id => mayorInput(s, id, { type: "mayorOrder", id: "fund", kind: "fundraise", people: 30, districtId: "suburban" }))).state;
    s = mayorRun(s, 180);
    expect(s.mayor!.candidates[0]!.funds).toBeGreaterThan(100);
    expect(s.mayor!.candidates[0]!.funds).toBeCloseTo(s.mayor!.candidates[1]!.funds, 8);
    expect(s.mayor!.voters.every(v => v.donationRemaining >= 0)).toBe(true);
  });
  it("retains research progress on stop and restart and respects movement", () => {
    let s = mayorStart();
    s = step(s, [mayorInput(s, "a", { type: "mayorOrder", id: "poll", kind: "poll", people: 10, districtId: "suburban" })]).state;
    s = mayorRun(s, 30);
    expect(s.mayor!.candidates[0]!.polls).toHaveLength(0);
    const p = s.mayor!.candidates[0]!.research[0]!.progress;
    expect(p).toBeGreaterThan(0);
    s = step(s, [mayorInput(s, "a", { type: "mayorStop", id: "poll" })]).state;
    s = step(s, [mayorInput(s, "a", { type: "mayorOrder", id: "restart", kind: "poll", people: 10, districtId: "suburban" })]).state;
    expect(s.mayor!.candidates[0]!.research[0]!.progress).toBeGreaterThanOrEqual(p);
    s = mayorRun(s, 65);
    expect(s.mayor!.candidates[0]!.polls).toHaveLength(1);
    expect(s.mayor!.candidates[0]!.tasks).toHaveLength(0);
  });
  it("applies pledge changes atomically with a delay", () => {
    let s = mayorStart(["education.meals"]);
    s = step(s, [mayorInput(s, "a", { type: "mayorPledges", pledges: ["tax.raise", "housing.public"] })]).state;
    expect(s.mayor!.candidates[0]!.pledges).toEqual(["education.meals"]);
    s = mayorRun(s, 60);
    expect(s.mayor!.candidates[0]!.pledges).toEqual(["housing.public", "tax.raise"]);
    expect(s.mayor!.candidates[0]!.credibility).toBe(55);
  });
  it("ends by votes while preserving support and population totals", () => {
    const s = mayorRun(mayorStart(), 1200);
    expect(s.phase).toBe("finished");
    expect(s.result!.reason).toBe("vote");
    expect(s.result!.votes.a).toBe(s.result!.votes.b);
    expect(s.mayor!.voters.reduce((n, v) => n + v.population, 0)).toBeCloseTo(10000, 5);
    for (const v of s.mayor!.voters) expect(v.support.a! + v.support.b! + v.abstention).toBeCloseTo(1, 8);
  });
});
