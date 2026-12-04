import { governanceBaseline, govMetricLabels, govPolicies } from "@politics/content";
import type { GovernanceView } from "@politics/protocol";
import type { GovernanceState } from "./types.js";
import { forecastFinance, scoreParty } from "./finance.js";
import { revenue } from "./helpers.js";

export function phaseDuration(s: GovernanceState): number {
  if (s.phase === "preparation") return s.config.preparationSeconds;
  if (s.phase === "campaign") return s.config.campaignSeconds;
  if (s.phase === "formation") return s.config.formationSeconds;
  if (s.phase === "governing") return s.config.governingSeconds;
  return 0;
}
export function governanceView(s: GovernanceState, partyId: string): GovernanceView {
  const self = s.parties.find((p) => p.id === partyId);
  if (!self) throw Error("FORBIDDEN");
  const forecast = forecastFinance(s);
  // Construct explicitly: never serialize the internal state and redact it later.
  return structuredClone({
    mode: "governance", matchId: s.id, phase: s.phase, term: s.term,
    elapsed: s.elapsed, phaseElapsed: s.phaseElapsed, phaseDuration: phaseDuration(s),
    year: Math.min(8, Math.floor(s.governanceSeconds / s.config.yearSeconds) + 1),
    paused: s.paused, canPause: s.parties.filter((p) => p.isHuman).length === 1,
    partyId, connectionEpoch: 0, config: s.config, governmentId: s.governmentId, coalition: s.coalition,
    parties: s.parties.map((p) => ({
      id: p.id, name: p.name, color: p.color, ideology: p.ideology, seats: p.seats,
      support: s.districts.reduce((n, d) => n + d.population * (s.outlook.support[d.id]?.[p.id] ?? 20), 0),
      credibility: p.credibility, pledges: p.pledges, scores: p.scores, scoreHistory: p.scoreHistory, totalScore: p.scores.reduce((a, b) => a + b, 0),
      supportFor: p.supportFor, joinCoalition: p.joinCoalition, isNpc: !p.isHuman || (p.disconnectedAt !== null && s.elapsed - p.disconnectedAt >= 30),
      connected: p.connected, ready: p.ready, tieRank: p.tieRank, scorePreview: scoreParty(s, p.ideology, forecast),
    })),
    districts: s.districts.map((d) => ({ id: d.id, name: d.name, population: d.population, metrics: d.metrics, support: s.outlook.support[d.id] ?? {} })),
    city: { cash: s.cash, revenue: revenue(s), baseExpense: s.config.initialBaseExpense, taxLevel: s.taxLevel, metrics: s.metrics, forecast, loans: s.loans },
    self: { funds: self.funds, allocations: self.allocations, leaderAction: self.leaderAction, leaderActionsUsed: self.leaderActionsUsed, regularBillsUsed: self.regularBillsUsed, priorityBillsUsed: self.priorityBillsUsed, trust: self.trust },
    policies: govPolicies, metricLabels: govMetricLabels, baselineMetrics: governanceBaseline, projects: s.projects,
    bills: s.bills.map((b) => ({
      id: b.id, title: b.title, proposerId: b.proposerId, proposal: b.proposal, revision: b.revision,
      status: b.status, startsAt: b.startsAt, deadline: b.deadline, freezeAt: b.freezeAt,
      priority: b.priority, votes: ["passed", "rejected", "withdrawn"].includes(b.status) ? b.ballots : null,
      seatWeights: b.seatWeights,
      selfVote: b.ballots[partyId] ?? null, announcements: b.announcements, term: b.term, resultMessage: b.resultMessage, revisions: b.revisions,
    })),
    offers: s.offers.filter((o) => o.published || o.from === partyId || o.to.includes(partyId)),
    events: s.events, winners: s.winners,
  });
}
