import { governanceBaseline, govMetricLabels, govPolicies, type GovMetric, type GovMetrics } from "@politics/content";
import type { PolicyProposal } from "@politics/protocol";
import type { GovernanceState } from "./types.js";
export const metricKeys = Object.keys(govMetricLabels) as GovMetric[];
export const clamp = (n: number, low = 0, high = 100) => Math.max(low, Math.min(high, n));
export function hash(seed: number, text: string): number {
  let h = seed | 0; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
/** Reproducible Fisher–Yates draw with a mixed 32-bit stream, independent of ID sorting. */
export function seededShuffle<T>(values: readonly T[], seed: number, purpose: string): T[] {
  let state = hash(seed, purpose);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ state >>> 15, 1 | state);
    n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
    return (n ^ n >>> 14) >>> 0;
  };
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const limit = Math.floor(0x100000000 / (i + 1)) * (i + 1);
    let draw = next(); while (draw >= limit) draw = next();
    const j = draw % (i + 1); [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
export function event(s: GovernanceState, text: string, kind: GovernanceState["events"][number]["kind"] = "info") {
  s.events.push({ at: s.elapsed, text, kind });
  if (s.events.length > 400) s.events.splice(0, s.events.length - 400);
}
export const revenue = (s: GovernanceState) => s.config.initialRevenue + s.taxLevel * 10;
export const repayment = (s: GovernanceState) => s.loans.reduce((n, l) => n + Math.min(l.annualPrincipal, l.remaining) + l.remaining * l.rate, 0);
export const upkeep = (s: GovernanceState, time = s.governanceSeconds) => s.projects.filter((p) => p.completesAt <= time).reduce((n, p) => n + p.upkeep, 0);
export function proposalCost(proposal: PolicyProposal): { cost: number; upkeep: number; buildSeconds: number } {
  if (proposal.kind !== "policy") return { cost: 0, upkeep: 0, buildSeconds: 0 };
  const policy = govPolicies.find((p) => p.id === proposal.policyId);
  if (!policy) return { cost: Infinity, upkeep: 0, buildSeconds: 0 };
  const size = proposal.scale * (proposal.districtId === "all" ? 2.6 : 1);
  return { cost: policy.cost * size, upkeep: policy.upkeep * size, buildSeconds: Math.ceil(policy.buildSeconds * (proposal.scale === 2 ? 1.25 : 1) * (proposal.districtId === "all" ? 1.25 : 1)) };
}
export function districtMetrics(s: GovernanceState, districtId: string, coverage = 1): GovMetrics {
  const m = { ...governanceBaseline };
  for (const p of s.projects) {
    if (!p.completed || (p.districtId !== "all" && p.districtId !== districtId)) continue;
    const policy = govPolicies.find((x) => x.id === p.policyId)!;
    for (const k of metricKeys) {
      const effect = (policy.effects[k] ?? 0) * (p.scale === 2 ? 1.8 : 1);
      m[k] += effect > 0 ? effect * coverage : effect;
    }
  }
  for (const k of ["mobility", "education", "care", "safety"] as GovMetric[]) m[k] -= governanceBaseline[k] * (1 - coverage) * .5;
  m.affordability -= s.taxLevel * 3;
  m.employment -= Math.max(0, s.taxLevel) * .75;
  for (const k of metricKeys) m[k] = clamp(m[k] + (s.eventDamage[k] ?? 0));
  return m;
}
export function cityMetrics(s: GovernanceState, coverage = 1): GovMetrics {
  const m = Object.fromEntries(metricKeys.map((k) => [k, 0])) as GovMetrics;
  for (const d of s.districts) { const dm = districtMetrics(s, d.id, coverage); for (const k of metricKeys) m[k] += dm[k] * d.population; }
  return m;
}
export function policyTitle(proposal: PolicyProposal): string {
  if (proposal.kind === "tax") return `税負担の見直し（${proposal.level > 0 ? "+" : ""}${proposal.level}）`;
  if (proposal.kind === "repeal") return "既存事業の廃止";
  return `${govPolicies.find((p) => p.id === proposal.policyId)?.name ?? "政策"}・${proposal.scale === 2 ? "重点" : "標準"}`;
}
