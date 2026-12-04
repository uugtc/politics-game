import { mayorIssues, mayorOrganizationEligible, type MayorIssue } from "@politics/content";
import type { MatchState } from "../types.js";
import { cfg, mayor, people } from "./state.js";
import { mayorNewsBoosts } from "./news.js";
export function mayorDistricts(s: MatchState) {
  return s.config.districts.map(d => {
    const voters = mayor(s).voters.filter(v => v.districtId === d.id);
    const population = voters.reduce((n, v) => n + v.population, 0);
    return { id: d.id, support: Object.fromEntries(mayor(s).candidates.map(c => [c.id, voters.reduce((n, v) => n + v.population * v.support[c.id]!, 0) / population])), abstention: voters.reduce((n, v) => n + v.population * v.abstention, 0) / population };
  });
}
export function updateMayorSupport(s: MatchState, instant = false) {
  const config = cfg(s), state = mayor(s), alpha = instant ? 1 : 1 - Math.exp(-1 / config.supportSeconds);
  const candidates = [...state.candidates].sort((a, b) => a.id.localeCompare(b.id));
  const boosts = mayorNewsBoosts(s);
  const total = 1 + Object.values(boosts).reduce((n, b) => n + b, 0);
  for (let index = 0; index < state.voters.length; index++) {
    const v = state.voters[index]!, prototype = config.residents[index]!;
    const scores = candidates.map(c => {
      let score = 0;
      for (const issue of mayorIssues) score += (prototype.weights[issue] + boosts[issue]) / total * state.policyScores[c.id]![v.id]![issue] * (.25 + .75 * v.understanding[c.id]![issue]);
      score += .3 * v.awareness[c.id]! + prototype.credibilitySensitivity * (c.credibility - 60) / 100;
      let pressure = 0;
      for (const crime of state.cases) if (crime.kind === "bribe" && crime.ownerId === c.id && crime.active && !crime.exposed && crime.districtId === v.districtId) {
        const org = config.organizations.find(o => o.id === crime.organizationId)!;
        pressure += org.bribeReach * .8 * (1 - prototype.integrity) * (prototype.affiliations.includes(org.id) ? 1.2 : 1);
      }
      return score + Math.min(.2, pressure);
    });
    const max = Math.max(0, ...scores.map(n => n / .5));
    const exps = scores.map(n => Math.exp(n / .5 - max));
    const uncommitted = Math.exp(-max), sum = uncommitted + exps.reduce((a, b) => a + b, 0);
    candidates.forEach((c, i) => { v.support[c.id]! += (exps[i]! / sum - v.support[c.id]!) * alpha; });
    v.abstention += (uncommitted / sum - v.abstention) * alpha;
  }
  if (instant || s.elapsed % 30 === 0) state.outlook = { at: s.elapsed, districts: mayorDistricts(s) };
}
export function applyMayorContacts(s: MatchState) {
  const config = cfg(s);
  for (const c of mayor(s).candidates) for (const d of s.config.districts) {
    const contacts = Object.fromEntries(mayorIssues.map(i => [i, 0])) as Record<MayorIssue, number>;
    for (const issue of mayorIssues) {
      const n = c.tasks.filter(t => t.readyAt <= s.elapsed && t.districtId === d.id && t.issue === issue && t.kind === "outreach").reduce((n, t) => n + people(t), 0);
      contacts[issue] += 1.8 * n / (n + 100);
      if (c.tasks.some(t => t.kind === "advertise" && t.readyAt <= s.elapsed && t.districtId === d.id && t.issue === issue)) contacts[issue] += .6;
      if (c.action?.kind === "speech" && c.action.readyAt <= s.elapsed && c.action.districtId === d.id && c.action.issue === issue) contacts[issue] += 1;
    }
    const raw = Object.values(contacts).reduce((n, v) => n + v, 0); if (!raw) continue;
    for (let i = 0; i < mayor(s).voters.length; i++) {
      const v = mayor(s).voters[i]!; if (v.districtId !== d.id) continue;
      const proto = config.residents[i]!;
      const endorsed = config.organizations.filter(o => o.publicSupport && proto.affiliations.includes(o.id) && !c.blockedOrganizations.includes(o.id) && mayorOrganizationEligible(o, c.pledges)).length;
      const contact = 1 - Math.exp(-raw * (1 + Math.min(.12, endorsed * .04)));
      v.awareness[c.id]! += (1 - v.awareness[c.id]!) * config.awarenessRate * contact;
      for (const issue of mayorIssues) v.understanding[c.id]![issue] += (1 - v.understanding[c.id]![issue]) * config.understandingRate * (.75 + .25 * Math.max(0, Math.min(1, c.credibility / 60))) * contact * contacts[issue] / raw;
    }
  }
}
export function mayorTally(s: MatchState) {
  const votes = Object.fromEntries(mayor(s).candidates.map(c => [c.id, Math.floor(mayor(s).voters.reduce((n, v) => n + v.population * v.support[c.id]!, 0) + 1e-8)]));
  const districts = Object.fromEntries(s.config.districts.map(d => [d.id, Object.fromEntries(mayor(s).candidates.map(c => [c.id, Math.floor(mayor(s).voters.filter(v => v.districtId === d.id).reduce((n, v) => n + v.population * v.support[c.id]!, 0) + 1e-8)]))]));
  const best = Math.max(...Object.values(votes));
  return { reason: "vote" as const, winners: Object.keys(votes).filter(id => votes[id] === best).sort(), votes, districts, abstention: Math.floor(mayor(s).voters.reduce((n, v) => n + v.population * v.abstention, 0)), message: "投票を締め切り、得票を確定しました。" };
}
