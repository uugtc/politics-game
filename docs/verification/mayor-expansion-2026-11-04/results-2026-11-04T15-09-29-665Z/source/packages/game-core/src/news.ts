import type { NewsEffectsView } from "@politics/protocol";
import type { MatchState } from "./types.js";

/** News changes attention only; original preferences remain immutable. No future stories leave this function. */
export function newsEffects(state: MatchState): NewsEffectsView {
  const boosts = { development: 0, transit: 0, service: 0 };
  const active: NewsEffectsView["active"] = [];
  const major = state.config.news.find(n => n.id === state.newsId);
  if (major) {
    const boost = major.weightBoost * state.newsProgress;
    boosts[major.issue] += boost;
    active.push({ id: major.id, label: major.label, description: major.description, issue: major.issue,
      tier: "major", stage: state.newsProgress < 1 ? "rising" : "steady", boost, at: major.at, endsAt: null });
  }
  for (const item of state.config.transientNews ?? []) {
    const age = state.elapsed - item.at;
    if (age < 0 || age >= item.riseSeconds + item.decaySeconds) continue;
    const rising = age < item.riseSeconds;
    const strength = rising ? age / item.riseSeconds : 1 - (age - item.riseSeconds) / item.decaySeconds;
    const boost = item.weightBoost * strength;
    boosts[item.issue] += boost;
    active.push({ id: item.id, label: item.label, description: item.description, issue: item.issue,
      tier: item.tier, stage: rising ? "rising" : "fading", boost, at: item.at, endsAt: item.at + item.riseSeconds + item.decaySeconds });
  }
  for (const issue of ["development", "transit", "service"] as const)
    boosts[issue] = Math.min(state.config.newsBoostCap ?? Infinity, boosts[issue]);
  return { active, boosts };
}
