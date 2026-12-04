import { mayorIssues, type MayorIssue } from "@politics/content";
import type { MatchState } from "../types.js";
export function mayorNewsIssue(id: string, legacyIssue: string): MayorIssue {
  const specific: Record<string, MayorIssue> = { "employment.station": "development", "employment.jobs": "employment", "services.childcare": "education", "services.care": "health", "small-2": "education", "small-5": "employment", "small-9": "health", "medium-3": "employment" };
  return specific[id] ?? (legacyIssue === "transit" ? "transit" : legacyIssue === "service" ? "health" : "development");
}
export function mayorActiveNews(s: MatchState) {
  const active: { id: string; label: string; issue: MayorIssue; boost: number }[] = [];
  for (const n of s.config.news) if (s.elapsed >= n.at && s.elapsed < n.at + n.duration) active.push({ id: n.id, label: n.label, issue: mayorNewsIssue(n.id, n.issue), boost: n.weightBoost / 2 });
  for (const n of s.config.transientNews ?? []) {
    const age = s.elapsed - n.at;
    if (age >= 0 && age < n.riseSeconds + n.decaySeconds) active.push({ id: n.id, label: n.label, issue: mayorNewsIssue(n.id, n.issue), boost: n.weightBoost * (age <= n.riseSeconds ? age / Math.max(1, n.riseSeconds) : 1 - (age - n.riseSeconds) / n.decaySeconds) });
  }
  return active;
}
export function mayorNewsBoosts(s: MatchState) {
  const boosts = Object.fromEntries(mayorIssues.map(i => [i, 0])) as Record<MayorIssue, number>;
  for (const n of mayorActiveNews(s)) boosts[n.issue] += n.boost;
  for (const issue of mayorIssues) boosts[issue] = Math.min(s.config.newsBoostCap ?? .2, boosts[issue]);
  return boosts;
}
