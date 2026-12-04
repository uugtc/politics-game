import { governanceBaseline, governanceConfig, govDistricts, govIdeologies, govPolicies } from "@politics/content";
import type { GovernanceConfig } from "@politics/protocol";
import type { GovernanceState } from "./types.js";
import { campaignTick, tallyElection, updateOutlook } from "./campaign.js";
import { applyGovernanceCommand } from "./commands.js";
import { forecastFinance, scoreParty } from "./finance.js";
import { cityMetrics, clamp, districtMetrics, event, hash, metricKeys, repayment, revenue, seededShuffle, upkeep } from "./helpers.js";
import { formGovernment, settleDebates, startDebates } from "./legislature.js";
import { npcCommands } from "./npc.js";
import { governanceView, phaseDuration } from "./view.js";

export function createGovernanceMatch(options: { id: string; seed: number; humanPartyIds: string[]; config?: Partial<GovernanceConfig> }): GovernanceState {
  const config = { ...governanceConfig, ...options.config };
  const positive = [config.preparationSeconds, config.campaignSeconds, config.formationSeconds, config.governingSeconds, config.yearSeconds, config.debateSeconds, config.debtYears, config.electionSeats];
  if (positive.some((n) => !Number.isSafeInteger(n) || n < 1) || config.freezeSeconds < 0 || config.freezeSeconds >= config.debateSeconds || config.governingSeconds % config.yearSeconds !== 0) throw Error("Invalid governance timing");
  if (options.humanPartyIds.some((id) => !["party-1", "party-2", "party-3", "party-4"].includes(id)) || new Set(options.humanPartyIds).size !== options.humanPartyIds.length) throw Error("Invalid party roster");
  const ideologies = seededShuffle(govIdeologies, options.seed, "ideologies");
  const s: GovernanceState = {
    id: options.id, rulesVersion: "governance-0.1.0", seed: options.seed, config, phase: "preparation", elapsed: 0,
    phaseElapsed: 0, term: 1, governanceSeconds: 0, paused: false,
    parties: ideologies.map((ideology, i) => {
      const id = `party-${i + 1}`;
      const best = [...govPolicies].sort((a, b) => {
        const merit = (p: typeof a) => metricKeys.reduce((n, k) => n + (ideology.weights[k] ?? 0) * (p.effects[k] ?? 0), 0) / p.cost;
        return merit(b) - merit(a);
      });
      return {
        id, name: `${ideology.name}の党`, color: ["#24777b", "#aa693b", "#6b68a2", "#a34d64"][i]!, ideology: structuredClone(ideology), seats: 0,
        credibility: 60, pledges: best.slice(0, 2).map((p) => ({ policyId: p.id, districtId: "all", scale: 1 as const })),
        scores: [], scoreHistory: [], supportFor: null, joinCoalition: false, isHuman: options.humanPartyIds.includes(id),
        connected: false, disconnectedAt: null, ready: !options.humanPartyIds.includes(id), tieRank: i,
        funds: config.partyFunds, allocations: Object.fromEntries(govDistricts.map((d) => [d.id, 1])),
        allocationReadyAt: 0, leaderAction: null, leaderActionsUsed: 0, regularBillsUsed: 0, priorityBillsUsed: 0,
        trust: {}, contribution: 0, lastNpcAt: -15,
      };
    }),
    districts: govDistricts.map((d) => ({ id: d.id, name: d.name, population: d.population, metrics: { ...governanceBaseline }, support: Object.fromEntries(ideologies.map((_, i) => [`party-${i + 1}`, .2])), reach: {} })),
    governmentId: null, coalition: [], bills: [], projects: [], loans: [], taxLevel: 0, cash: config.initialCash,
    metrics: { ...governanceBaseline }, offers: [], events: [], winners: [], eventDamage: {}, warnedTerms: [], eventTerms: [],
    sequence: 0, agendaCursor: 0, lastAgendaParty: null, elections: [], outlook: { at: 0, support: {} },
  };
  updateOutlook(s); event(s, "理念を確認し、次の任期に何を実現するか重点公約を選んでください。");
  return s;
}

export function setGovernanceConnection(s: GovernanceState, partyId: string, connected: boolean): void {
  const p = s.parties.find((x) => x.id === partyId); if (!p || !p.isHuman) return;
  p.connected = connected;
  p.disconnectedAt = connected ? null : (p.disconnectedAt ?? s.elapsed);
  if (connected) p.lastNpcAt = s.elapsed;
}
function beginCampaign(s: GovernanceState) {
  s.phase = "campaign"; s.phaseElapsed = 0;
  for (const p of s.parties) { p.funds = s.config.partyFunds; p.leaderAction = null; p.leaderActionsUsed = 0; p.allocationReadyAt = 0; }
  event(s, `第${s.term}回選挙が始まりました。実績・支持・信用は引き継いでいます。`, "election");
}
function beginGoverning(s: GovernanceState) {
  s.phase = "governing"; s.phaseElapsed = 0; s.agendaCursor = s.term % 4;
  for (const p of s.parties) { p.regularBillsUsed = 0; p.priorityBillsUsed = 0; }
  event(s, s.governmentId ? "政治運営が始まりました。" : "組閣がまとまらず、暫定運営で政治運営を開始します。途中で過半数を集めれば政府を作れます。");
}
function operationalTick(s: GovernanceState) {
  s.governanceSeconds++;
  settleDebates(s);
  for (const project of s.projects) if (!project.completed && project.completesAt <= s.governanceSeconds) {
    project.completed = true;
    event(s, `${govPolicies.find((p) => p.id === project.policyId)!.name}が稼働しました。`, "info");
  }
  const fullExpense = s.config.initialBaseExpense + upkeep(s);
  const coverage = s.cash >= 0 ? 1 : clamp((revenue(s) - repayment(s) - Math.min(-s.cash, revenue(s) * .1)) / Math.max(1, fullExpense), 0, 1);
  s.cash += (revenue(s) - fullExpense * coverage) / s.config.yearSeconds;
  if (s.governanceSeconds % s.config.yearSeconds === 0) {
    let paid = 0;
    for (const loan of s.loans) {
      const principal = Math.min(loan.annualPrincipal, loan.remaining);
      paid += principal + loan.remaining * loan.rate; loan.remaining = Math.max(0, loan.remaining - principal); loan.yearsLeft--;
    }
    s.cash -= paid; s.loans = s.loans.filter((l) => l.remaining > .000001);
    event(s, `${Math.floor(s.governanceSeconds / s.config.yearSeconds)}年度の決算。手元資金${s.cash.toFixed(1)}、元利返済${paid.toFixed(1)}。`, s.cash < 0 ? "warning" : "finance");
  }
  if (s.config.eventsEnabled) {
    const eventAt = Math.floor(s.config.governingSeconds / 2), warnAt = Math.max(1, eventAt - s.config.eventWarningSeconds);
    const flood = hash(s.seed, `event-${s.term}`) % 2 === 0;
    if (s.phaseElapsed >= warnAt && !s.warnedTerms.includes(s.term)) {
      s.warnedTerms.push(s.term); event(s, flood ? "大雨のリスクが高まっています。防災整備による備えが効果を持ちます。" : "景況悪化の兆候があります。雇用と生活基盤の備えを確認してください。", "warning");
    }
    if (s.phaseElapsed >= eventAt && !s.eventTerms.includes(s.term)) {
      s.eventTerms.push(s.term);
      const preparedness = flood ? Math.max(0, s.metrics.safety - governanceBaseline.safety) : Math.max(0, s.metrics.employment - governanceBaseline.employment);
      const damage = Math.max(.5, 4 - preparedness * .12);
      if (flood) { s.eventDamage.safety = (s.eventDamage.safety ?? 0) - damage; s.eventDamage.mobility = (s.eventDamage.mobility ?? 0) - damage * .5; }
      else { s.eventDamage.employment = (s.eventDamage.employment ?? 0) - damage; s.eventDamage.affordability = (s.eventDamage.affordability ?? 0) - damage * .5; }
      event(s, flood ? "大雨が発生しました。備えの規模に応じて被害が軽減されました。" : "景況悪化が生活に影響しています。雇用政策による備えが影響を和らげました。", "warning");
    }
  }
  s.metrics = cityMetrics(s, coverage);
  for (const d of s.districts) d.metrics = districtMetrics(s, d.id, coverage);
  startDebates(s);
}
function endTerm(s: GovernanceState) {
  const forecast = forecastFinance(s);
  for (const p of s.parties) {
    const score = scoreParty(s, p.ideology, forecast); p.scores.push(score.score); p.scoreHistory.push(score);
    const unfulfilled = p.pledges.filter((pledge) => !s.projects.some((project) => project.policyId === pledge.policyId && project.completed && (pledge.districtId === "all" ? project.districtId === "all" : project.districtId === "all" || project.districtId === pledge.districtId) && project.scale >= pledge.scale)).length;
    p.credibility = clamp(p.credibility - unfulfilled * 2);
    event(s, `${p.name}：第${s.term}期${score.score.toFixed(1)}点（実現した改善${score.raw.toFixed(1)}点、持続性を反映）。`, "score");
  }
  for (const bill of s.bills.filter((b) => b.status === "queued" || b.status === "debating")) { bill.status = "withdrawn"; bill.seatWeights = Object.fromEntries(s.parties.map((p) => [p.id, p.seats])); bill.resultMessage = "任期末で審議終了"; }
  if (s.term === 1) { s.term = 2; beginCampaign(s); return; }
  s.phase = "finished"; s.phaseElapsed = 0;
  const totals = s.parties.map((p) => p.scores.reduce((a, b) => a + b, 0));
  const best = Math.max(...totals); s.winners = s.parties.filter((_, i) => Math.abs(totals[i]! - best) < .00001).map((p) => p.id);
  event(s, "2期の政治運営が終了しました。社会の変化と持続性の評価を確認してください。", "score");
}
export function advanceGovernance(s: GovernanceState, seconds = 1): void {
  if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds > 100_000) throw Error("Invalid elapsed seconds");
  for (let i = 0; i < seconds; i++) {
    if (s.paused || s.phase === "finished") break;
    s.elapsed++; s.phaseElapsed++;
    if (s.phase === "campaign") campaignTick(s);
    else if (s.phase === "governing") operationalTick(s);
    if (s.phaseElapsed >= phaseDuration(s)) {
      if (s.phase === "preparation") beginCampaign(s);
      else if (s.phase === "campaign") { tallyElection(s); s.phase = "formation"; s.phaseElapsed = 0; }
      else if (s.phase === "formation") { formGovernment(s); beginGoverning(s); }
      else if (s.phase === "governing") endTerm(s);
    }
    if (s.winners.length > 0) break;
    for (const p of s.parties) {
      const npc = !p.isHuman || (p.disconnectedAt !== null && s.elapsed - p.disconnectedAt >= 30);
      if (!npc || s.elapsed - p.lastNpcAt < 15) continue;
      p.lastNpcAt = s.elapsed;
      const view = governanceView(s, p.id);
      for (const command of npcCommands(view)) applyGovernanceCommand(s, p.id, command);
    }
  }
}
