import { describe, it, expect } from "vitest";
import { mayorScenarios } from "@politics/content";
import { createMatch, step, type AppliedInput } from "@politics/game-core";
import { buildPlayerView } from "../src/views.js";
import { replayRecordedMatch } from "../src/replay.js";
import type { MatchRecord } from "../src/repository.js";
describe("mayor view and replay boundary", () => {
  it("hides preparations, remaining donor pools, scores, enemy orders, contracts and evidence", () => {
    let s = createMatch(mayorScenarios[0]!, ["candidate1", "candidate2"], 7);
    const view = buildPlayerView(s, { matchId: "match", candidateId: "candidate1", connectionEpoch: 1, persistence: "volatile" });
    expect(view.mayor).toBeDefined();
    expect(view.mayor!.candidates.find(c => c.id === "candidate2")!.pledges).toEqual([]);
    expect(view.mayor!.catalog).not.toHaveProperty("residents");
    const commands: AppliedInput[] = ["candidate1", "candidate2"].map(id => ({ candidateId: id, commandId: id, applyAt: 1, command: { type: "ready" } }));
    s = step(s, commands).state;
    const m = s.mayor!.candidates.find(c => c.id === "candidate2")!;
    m.tasks.push({ id: "SECRET-TASK", kind: "outreach", districtId: "suburban", issue: "housing", organizationId: null, normal: 20, hires: [], readyAt: 0, startedAt: 0, caseId: null });
    m.contracts.push({ organizationId: "gang", acceptedAt: 0, payments: 1, stopped: false, reason: null, caseId: "SECRET-CASE" });
    const safe = JSON.stringify(buildPlayerView(s, { matchId: "match", candidateId: "candidate1", connectionEpoch: 1, persistence: "volatile" }));
    expect(safe).not.toContain("SECRET-TASK"); expect(safe).not.toContain("SECRET-CASE");
    expect(safe).not.toContain("donationRemaining"); expect(safe).not.toContain("policyScores");
  });
  it("replays 2.0 using saved config and applied boundaries", () => {
    const config = mayorScenarios[0]!;
    const inputs: AppliedInput[] = ["candidate1", "candidate2"].map(id => ({ candidateId: id, commandId: id, applyAt: 1, appliedTick: 1, command: { type: "ready" } }));
    let s = createMatch(config, ["candidate1", "candidate2"], 7);
    for (let tick = 1; tick <= 50; tick++) s = step(s, inputs.filter(i => i.appliedTick === tick)).state;
    const record = { config, seed: 7, elapsedTicks: 50, inputs, status: "campaign" } as MatchRecord;
    expect(replayRecordedMatch(record)).toEqual(s);
  });
});
