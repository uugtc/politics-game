import { mayorScenarios } from "@politics/content";
import { createMatch, step, type MatchState, type AppliedInput } from "../src/index.js";
import type { GameCommand } from "@politics/protocol";
let serial = 0;
export function mayorInput(s: MatchState, id: string, command: GameCommand): AppliedInput {
  return { candidateId: id, commandId: `m-${++serial}`, applyAt: (s.phase === "preparation" ? s.preparationElapsed : s.elapsed) + 1, command };
}
export function mayorStart(pledges: string[] = []) {
  const s = createMatch(mayorScenarios[0]!, ["a", "b"], 7);
  return step(s, [mayorInput(s, "a", { type: "mayorPledges", pledges }), mayorInput(s, "b", { type: "mayorPledges", pledges }), mayorInput(s, "a", { type: "ready" }), mayorInput(s, "b", { type: "ready" })]).state;
}
export function mayorRun(s: MatchState, seconds: number) { for (let i = 0; i < seconds; i++) s = step(s, []).state; return s; }
