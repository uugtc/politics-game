import { expect, it } from "vitest";
import { config } from "@politics/content";
import { createMatch, step, tally, type MatchState } from "@politics/game-core";
import type { GameCommand } from "@politics/protocol";
import { buildPlayerView } from "../src/views.js";

const context = {
  matchId: "m",
  candidateId: "a",
  connectionEpoch: 1,
  persistence: "volatile" as const,
};
let sequence = 0;
function act(s: MatchState, id: string, command: GameCommand) {
  return step(s, [
    {
      candidateId: id,
      commandId: `view-${++sequence}`,
      applyAt: s.elapsed + 1,
      command,
    },
  ]).state;
}
function advance(s: MatchState, n: number) {
  for (let i = 0; i < n; i++) s = step(s, []).state;
  return s;
}
function playing() {
  let s = createMatch(config, ["a", "b"], 7);
  for (const c of s.candidates) c.ready = true;
  return step(s, []).state;
}

it("shows focused ads publicly and keeps fundraising yield private until the review", () => {
  const district = config.districts[0]!.id;
  let s = act(playing(), "a", {
    type: "startAction",
    slot: "advertising",
    action: {
      kind: "advertise",
      districtId: district,
      issue: "transit",
      intensity: "focused",
    },
  });
  s = act(s, "a", {
    type: "startAction",
    slot: "candidate",
    action: { kind: "fundraise", repeat: true },
  });
  s = advance(s, 15);
  const owner = buildPlayerView(s, context);
  const opponent = buildPlayerView(s, { ...context, candidateId: "b" });
  expect(owner.candidates.find((c) => c.id === "a")!.advertising).toEqual({
    districtId: district,
    issue: "transit",
    intensity: "focused",
  });
  expect(opponent.candidates.find((c) => c.id === "a")!.advertising?.intensity).toBe(
    "focused",
  );
  expect(owner.self.fundraising.lockedIncome).toBe(12);
  expect(owner.self.fundraising.chainIncome).toBe(9);
  expect(opponent.self.fundraising.lockedIncome).toBeNull();
  expect(JSON.stringify(opponent.candidates)).not.toContain("fundraiseFatigue");
  expect(JSON.stringify(opponent.timeline)).not.toContain("資金集め");
  expect(opponent.self.slots.candidate.action).toBeNull();
  s = advance(s, 60);
  s.phase = "finished";
  s.result = tally(s);
  const review = buildPlayerView(s, { ...context, candidateId: "b" }).review!.find(
    (row) => row.candidateId === "a",
  )!;
  expect(review.resources.totalFundraising).toBe(12);
  expect(review.events.some((event) => event.details?.payout === 12)).toBe(true);
});
