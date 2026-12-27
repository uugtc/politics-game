import { createMatch, step, type AppliedInput, type MatchState } from "@politics/game-core";
import { mayorScenarios } from "@politics/content";
import type { GameCommand } from "@politics/protocol";

export type DebugMatch = {
  state: MatchState;
  pending: AppliedInput[];
  paused: boolean;
  message: string;
};

export function enqueue(debug: DebugMatch, command: GameCommand, candidateId = "candidate1"): DebugMatch {
  const { state, pending } = debug;
  const time = state.phase === "preparation" ? state.preparationElapsed : state.elapsed;
  const input = {
    candidateId,
    commandId: `local-${state.phase}-${time}-${pending.length}`,
    applyAt: time + 1,
    command,
  };
  return { ...debug, pending: [...pending, input] };
}

export function advance(debug: DebugMatch, seconds: number): DebugMatch {
  let { state, pending, message } = debug;
  for (let i = 0; i < seconds && state.phase !== "finished"; i++) {
    const result = step(state, pending);
    if (pending.length) {
      const rejected = result.results.find((r) => r.status === "rejected");
      message = rejected ? "指示を実行できませんでした " + rejected.code : "";
    }
    state = result.state;
    pending = [];
  }
  return { ...debug, state, pending, message };
}

export function startDebug(preparation = false): DebugMatch {
  const state = createMatch(mayorScenarios[0]!, ["candidate1", "candidate2"], 7);
  let match = enqueue({ state, paused: true, pending: [], message: "" }, { type: "ready" }, "candidate2");
  if (preparation) return advance(match, 1);
  match = advance(enqueue(match, { type: "ready" }), 1);
  const districtId = "station-oldtown";
  match = enqueue(match, { type: "mayorOrder", kind: "poll", id: "survey", districtId, people: 20 });
  match = enqueue(match, {
    type: "mayorOrder",
    kind: "outreach",
    id: "outreach",
    districtId,
    issue: "employment",
    people: 20,
  });
  match = enqueue(match, {
    type: "mayorOrder",
    kind: "fundraise",
    id: "fund",
    districtId: "hillside",
    people: 10,
  });
  match = enqueue(
    match,
    {
      type: "mayorCandidate",
      kind: "speech",
      districtId: "factory-riverside",
      issue: "employment",
      repeat: true,
    },
    "candidate2",
  );
  return advance(match, 45);
}
