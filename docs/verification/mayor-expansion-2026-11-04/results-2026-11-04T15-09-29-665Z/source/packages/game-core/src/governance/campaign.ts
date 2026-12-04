import { governanceBaseline, govDistricts, govPolicies } from "@politics/content";
import type { GovernanceState } from "./types.js";
import { clamp, event, metricKeys, seededShuffle } from "./helpers.js";

export function updateOutlook(s: GovernanceState) {
  s.outlook = { at: s.elapsed, support: Object.fromEntries(s.districts.map((d) => [d.id, Object.fromEntries(s.parties.map((p) => [p.id, Math.round((d.support[p.id] ?? .2) * 1000) / 10]))])) };
}
export function campaignTick(s: GovernanceState) {
  for (const party of s.parties) {
    const spending = Object.values(party.allocations).reduce((n, v) => n + v, 0) * .025;
    if (party.funds >= spending) {
      party.funds -= spending;
      for (const d of s.districts) d.reach[party.id] = clamp((d.reach[party.id] ?? 0) + (party.allocations[d.id] ?? 0) * .14 * (1 - (d.reach[party.id] ?? 0) / 100));
    }
    if (party.leaderAction && party.leaderAction.endsAt <= s.elapsed) {
      const d = s.districts.find((x) => x.id === party.leaderAction!.districtId)!;
      const multiplier = party.leaderAction.kind === "record" ? 1 + Math.min(1, party.contribution * .1) : 1;
      d.reach[party.id] = clamp((d.reach[party.id] ?? 0) + 12 * multiplier);
      event(s, `${party.name}が${d.name}での活動を完了しました。`, "election");
      party.leaderAction = null;
    }
  }
  for (const d of s.districts) {
    const needs = govDistricts.find((x) => x.id === d.id)!.needs as Partial<Record<(typeof metricKeys)[number], number>>;
    const weights = s.parties.map((p) => {
      let agenda = 0;
      for (const pledge of p.pledges) {
        if (pledge.districtId !== "all" && pledge.districtId !== d.id) continue;
        const policy = govPolicies.find((x) => x.id === pledge.policyId)!;
        agenda += metricKeys.reduce((n, k) => n + (needs[k] ?? 0) * (policy.effects[k] ?? 0), 0) * pledge.scale / 12;
      }
      const affinity = metricKeys.reduce((n, k) => n + (needs[k] ?? 0) * (p.ideology.weights[k] ?? 0), 0);
      // Credit depends on completed local outcomes and public votes, not the number of bills passed.
      const delivered = s.projects.filter((project) => project.completed && (project.districtId === "all" || project.districtId === d.id) &&
        (project.billId ? s.bills.find((bill) => bill.id === project.billId)?.ballots[p.id] === "yes" : project.proposerId === p.id));
      const merit = clamp(delivered.reduce((sum, project) => {
        const policy = govPolicies.find((policy) => policy.id === project.policyId)!;
        return sum + metricKeys.reduce((n, k) => n + (needs[k] ?? 0) * (policy.effects[k] ?? 0), 0) * (project.scale === 2 ? 1.8 : 1) / 20;
      }, 0), -.8, .8);
      // Residents judge the governing parties partly on their lived circumstances, including shocks.
      const responsibility = s.term === 2 ? (s.governmentId === p.id ? .6 : s.coalition.includes(p.id) ? .3 : 0) : 0;
      const livedChange = clamp(metricKeys.reduce((n, k) => n + (needs[k] ?? 0) * (d.metrics[k] - governanceBaseline[k]) / 25, 0), -1, 1);
      const reach = (d.reach[p.id] ?? 0) / 100;
      return Math.exp(affinity + agenda * (.25 + .75 * reach) + reach * .9 + (p.credibility - 60) / 45 + merit + responsibility * livedChange);
    });
    const total = 1.5 + weights.reduce((a, b) => a + b, 0);
    s.parties.forEach((p, i) => { d.support[p.id] = (d.support[p.id] ?? .2) + (weights[i]! / total - (d.support[p.id] ?? .2)) * (1 - Math.exp(-1 / 35)); });
  }
  if (s.phaseElapsed % 30 === 0) updateOutlook(s);
}
export function tallyElection(s: GovernanceState) {
  const votes = Object.fromEntries(s.parties.map((p) => [p.id, s.districts.reduce((n, d) => n + d.population * (d.support[p.id] ?? 0) * 10000, 0)]));
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  const draw = seededShuffle(s.parties.map((p) => p.id), s.seed, `election-${s.term}`);
  event(s, `端数同率時の抽選順：${draw.map((id) => s.parties.find((p) => p.id === id)!.name).join(" → ")}`, "election");
  const shares = s.parties.map((p) => ({ id: p.id, exact: total > 0 ? votes[p.id]! / total * s.config.electionSeats : s.config.electionSeats / s.parties.length, tie: draw.indexOf(p.id) }));
  const seats = Object.fromEntries(shares.map((p) => [p.id, Math.floor(p.exact)]));
  const left = s.config.electionSeats - Object.values(seats).reduce((a, b) => a + b, 0);
  const order = [...shares].sort((a, b) => (b.exact % 1) - (a.exact % 1) || a.tie - b.tie);
  for (let i = 0; i < left; i++) seats[order[i % order.length]!.id]!++;
  const ranking = [...shares].sort((a, b) => (seats[b.id]! - seats[a.id]!) || a.tie - b.tie);
  for (const p of s.parties) { p.seats = seats[p.id]!; p.tieRank = ranking.findIndex((x) => x.id === p.id); p.supportFor = null; p.joinCoalition = false; p.leaderAction = null; }
  s.elections.push({ term: s.term, votes, seats });
  s.governmentId = null; s.coalition = [];
  updateOutlook(s);
  event(s, `第${s.term}回選挙を開票：${s.parties.map((p) => `${p.name}${p.seats}議席`).join("、")}`, "election");
}
