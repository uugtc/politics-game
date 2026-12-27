import { describe, expect, it } from "vitest";
import { mayorScenarios } from "@politics/content";
import { createMatch, step } from "@politics/game-core";
import { buildPlayerView } from "../src/views.js";
import { mayorBotCommands } from "../src/mayor-bot.js";

function viewAt(state: ReturnType<typeof createMatch>) {
  return buildPlayerView(state, {
    matchId: "m",
    candidateId: "candidate2",
    connectionEpoch: 0,
    persistence: "volatile",
  });
}

describe("mayorBotCommands", () => {
  it("submits default pledges and ready during preparation", () => {
    const state = createMatch(mayorScenarios[0]!, ["candidate1", "candidate2"], 7);
    expect(mayorBotCommands(viewAt(state))).toEqual([
      { type: "mayorPledges", pledges: mayorScenarios[0]!.mayor!.defaultPledges },
      { type: "ready" },
    ]);
  });

  it("opens the campaign with the standard layout and repeating speech", () => {
    let state = createMatch(mayorScenarios[0]!, ["candidate1", "candidate2"], 7);
    state = step(state, [
      { candidateId: "candidate1", commandId: "a", applyAt: 1, command: { type: "ready" } },
      { candidateId: "candidate2", commandId: "b", applyAt: 1, command: { type: "ready" } },
    ]).state;
    expect(state.phase).toBe("campaign");
    expect(state.elapsed).toBe(0);
    const commands = mayorBotCommands(viewAt(state));
    expect(commands).toEqual([
      { type: "mayorOrder", id: "region-0", kind: "outreach", people: 30, districtId: "station-oldtown", issue: "development" },
      { type: "mayorOrder", id: "region-1", kind: "outreach", people: 30, districtId: "factory-riverside", issue: "development" },
      { type: "mayorOrder", id: "region-2", kind: "outreach", people: 30, districtId: "suburban", issue: "development" },
      { type: "mayorOrder", id: "fund", kind: "fundraise", people: 10, districtId: "hillside" },
      { type: "mayorCandidate", kind: "speech", districtId: "station-oldtown", issue: "development", repeat: true },
    ]);
  });
});
