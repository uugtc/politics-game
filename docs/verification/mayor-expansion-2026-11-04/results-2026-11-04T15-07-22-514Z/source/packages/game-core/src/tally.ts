import type { MatchState, ElectionResult } from "./types.js";
export function tally(state: MatchState): ElectionResult {
  const votes: Record<string, number> = {},
    districts: Record<string, Record<string, number>> = {};
  for (const c of [...state.candidates].sort((a, b) =>
    a.id.localeCompare(b.id),
  ))
    votes[c.id] = Math.floor(
      state.voters.reduce((a, v) => a + v.population * v.support[c.id]!, 0),
    );
  for (const d of state.config.districts) {
    districts[d.id] = {};
    for (const c of state.candidates)
      districts[d.id]![c.id] = Math.floor(
        state.voters
          .filter((v) => v.districtId === d.id)
          .reduce((a, v) => a + v.population * v.support[c.id]!, 0),
      );
  }
  const maximum = Math.max(...Object.values(votes));
  const winners = Object.keys(votes).filter((id) => votes[id] === maximum);
  return {
    reason: "vote",
    winners,
    votes,
    districts,
    abstention: Math.floor(
      state.voters.reduce((a, v) => a + v.population * v.abstention, 0),
    ),
    message:
      winners.length > 1 ? "同票のため引き分けです。" : "開票が確定しました。",
  };
}
