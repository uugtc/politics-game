import { mayorIssues, mayorPolicyRating } from "@politics/content";
import type { MayorCandidateState, MayorTask } from "@politics/protocol";
import type { MatchState } from "../types.js";
import type { MayorCase, MayorState } from "./types.js";
import { record } from "../events.js";
export const cfg = (s: MatchState) => s.config.mayor!;
export const mayor = (s: MatchState) => s.mayor!;
export const people = (t: MayorTask) => t.normal + t.hires.reduce((n, h) => n + h.people, 0);
export const findMayor = (s: MatchState, id: string) => mayor(s).candidates.find(c => c.id === id)!;
export function notice(s: MatchState, c: MayorCandidateState, text: string, important = true) {
  record(s, "mayor", text, c.id, "private");
  if (important) c.notices.push({ id: `notice-${++s.sequence}`, at: s.elapsed, text });
}
export function credit(c: MayorCandidateState, amount: number) {
  const repay = Math.min(c.debt, amount); c.debt -= repay; c.funds += amount - repay;
}
export function penalty(c: MayorCandidateState, amount: number) {
  const paid = Math.min(c.funds, amount); c.funds -= paid; c.debt += amount - paid;
}
export function newCase(s: MatchState, c: MayorCandidateState, data: Omit<MayorCase, "id" | "ownerId" | "at" | "exposed" | "active">) {
  const crime: MayorCase = { ...data, id: `case-${++s.sequence}`, ownerId: c.id, at: s.elapsed, exposed: false, active: false };
  mayor(s).cases.push(crime); return crime;
}
export function refreshRatings(s: MatchState, c: MayorCandidateState) {
  mayor(s).policyScores[c.id] = Object.fromEntries(cfg(s).residents.map(v => [v.id, Object.fromEntries(mayorIssues.map(issue => [issue, mayorPolicyRating(cfg(s), v, c.pledges, issue)]))])) as MayorState["policyScores"][string];
}
export function initializeMayor(s: MatchState) {
  const config = cfg(s);
  s.mayor = { candidates: s.candidates.map(c => ({ id: c.id, pledges: [...config.defaultPledges].sort(), pendingPledges: null, funds: config.initialFunds, debt: 0, credibility: 60, donations: 0, spent: 0, funding: 0, tasks: [], hires: [], contracts: [], evidence: [], research: [], surveyed: [], polls: [], notices: [], blockedOrganizations: [], location: null, action: null })),
    voters: config.residents.map(v => ({ id: v.id, districtId: v.districtId, population: v.population, abstention: 1 / 3,
      support: Object.fromEntries(s.candidates.map(c => [c.id, 1 / 3])), awareness: Object.fromEntries(s.candidates.map(c => [c.id, .25])),
      understanding: Object.fromEntries(s.candidates.map(c => [c.id, Object.fromEntries(mayorIssues.map(i => [i, .25]))])) as Record<string, Record<typeof mayorIssues[number], number>>,
      donationRemaining: v.population * v.donationCapacity })), cases: [], policyScores: {}, outlook: { at: 0, districts: [] } };
  for (const c of mayor(s).candidates) refreshRatings(s, c);
}
export function syncMayorShell(s: MatchState) {
  for (const c of mayor(s).candidates) { const legacy = s.candidates.find(x => x.id === c.id)!; legacy.funds = c.funds * 60; legacy.credibility = c.credibility; }
}
