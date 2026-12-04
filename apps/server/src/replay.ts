import {
  createMatch,
  step,
  invalidateMatch,
  type MatchState,
} from "@politics/game-core";
import type { MatchRecord } from "./repository.js";
export function replayRecordedMatch(record: MatchRecord): MatchState {
  // Replay uses the complete saved config; absent 1.2 coefficients retain legacy behavior.
  if (!["1.0.0", "1.1.0", "1.2.0", "1.3.0", "2.0.0"].includes(record.config.rulesVersion))
    throw Error("UNSUPPORTED_RULES_VERSION");
  if ((record.config.rulesVersion === "2.0.0") !== !!record.config.mayor)
    throw Error("INVALID_RULES_CONFIG");
  if (record.inputs.some((i) => i.appliedTick === undefined))
    throw Error("MISSING_APPLIED_BOUNDARY");
  let state = createMatch(
    record.config,
    ["candidate1", "candidate2"],
    record.seed,
  );
  for (
    let tick = 1;
    tick <= record.elapsedTicks && state.phase !== "finished";
    tick++
  )
    state = step(
      state,
      record.inputs.filter((input) => input.appliedTick === tick),
    ).state;
  if (record.status === "invalid" && state.phase !== "finished")
    state = invalidateMatch(state, "運営上の理由により無効試合です。");
  return state;
}
