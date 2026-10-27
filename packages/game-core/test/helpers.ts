import { config } from "@politics/content";
import { createMatch, step } from "../src/index.js";
import type { MatchState, AppliedInput } from "../src/types.js";
import type { GameCommand } from "@politics/protocol";
let id = 0;
export const district = config.districts[0]!.id;
export function input(
  s: MatchState,
  command: GameCommand,
  candidateId = "a",
): AppliedInput {
  return {
    candidateId,
    commandId: `test-${++id}`,
    applyAt: (s.phase === "preparation" ? s.preparationElapsed : s.elapsed) + 1,
    command,
  };
}
export function command(s: MatchState, c: GameCommand, who = "a") {
  return step(s, [input(s, c, who)]).state;
}
export function advance(s: MatchState, n: number) {
  for (let i = 0; i < n; i++) s = step(s, []).state;
  return s;
}
export function campaign() {
  let s = createMatch(config, ["a", "b"], 42);
  s = step(s, [
    input(s, { type: "ready" }),
    input(s, { type: "ready" }, "b"),
  ]).state;
  return s;
}
