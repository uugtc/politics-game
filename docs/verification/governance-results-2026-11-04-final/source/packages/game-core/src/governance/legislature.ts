import { govPolicies } from "@politics/content";
import type { PolicyProposal } from "@politics/protocol";
import type { GovernanceBill, GovernanceState } from "./types.js";
import { clamp, event, policyTitle, proposalCost, repayment, revenue } from "./helpers.js";

export function validateProposal(s: GovernanceState, proposal: PolicyProposal): string | null {
  if (proposal.kind === "tax") return proposal.level === s.taxLevel ? "no_change" : null;
  if (proposal.kind === "repeal") return s.projects.some((p) => p.id === proposal.projectId) ? null : "invalid_project";
  if (!govPolicies.some((p) => p.id === proposal.policyId)) return "invalid_policy";
  if (proposal.districtId !== "all" && !s.districts.some((d) => d.id === proposal.districtId)) return "invalid_district";
  const targets = s.districts.filter((d) => proposal.districtId === "all" || d.id === proposal.districtId);
  if (targets.some((d) => s.projects.filter((p) => p.policyId === proposal.policyId && (p.districtId === "all" || p.districtId === d.id)).reduce((n, p) => n + p.scale, 0) + proposal.scale > 3)) return "capacity_limit";
  const { cost } = proposalCost(proposal);
  if (proposal.funding === "cash" && s.cash < cost) return "insufficient_city_funds";
  if (proposal.funding === "debt" && repayment(s) + cost / s.config.debtYears + cost * s.config.interestRate > revenue(s) * s.config.maxDebtServiceRatio + .00001) return "debt_limit";
  return null;
}
export function formGovernment(s: GovernanceState) {
  const required = Math.floor(s.config.electionSeats / 2) + 1;
  for (const candidate of s.parties) {
    const supporters = s.parties.filter((p) => p.supportFor === candidate.id);
    if (supporters.reduce((n, p) => n + p.seats, 0) < required) continue;
    const changed = s.governmentId !== candidate.id;
    s.governmentId = candidate.id;
    s.coalition = supporters.filter((p) => p.joinCoalition || p.id === candidate.id).map((p) => p.id);
    if (changed) event(s, `${candidate.name}を代表とする政府が発足しました。`, "info");
    return;
  }
  // Withdrawal can leave a minority government. Replacement needs a new majority.
  if (s.governmentId) s.coalition = s.parties.filter((p) => p.supportFor === s.governmentId && (p.joinCoalition || p.id === s.governmentId)).map((p) => p.id);
}
export function startDebates(s: GovernanceState) {
  if (s.phase !== "governing" || s.phaseElapsed + s.config.debateSeconds > s.config.governingSeconds) return;
  let available = 2 - s.bills.filter((b) => b.status === "debating").length;
  while (available-- > 0) {
    const queue = s.bills.filter((b) => b.status === "queued" && b.term === s.term);
    if (!queue.length) break;
    // Normal guaranteed submissions are drained first; government gets additional slots, never vetoes another party's queue.
    const regular = queue.filter((b) => !b.priority);
    let next: GovernanceBill | undefined;
    if (regular.length) {
      for (let offset = 0; offset < s.parties.length; offset++) {
        const idx = (s.agendaCursor + offset) % s.parties.length;
        next = regular.find((b) => b.proposerId === s.parties[idx]!.id);
        if (next) { s.agendaCursor = (idx + 1) % s.parties.length; break; }
      }
    }
    if (!next) {
      const priority = queue[0];
      if (priority && s.phaseElapsed < s.config.guaranteedSubmissionSeconds) {
        const active = s.bills.filter((b) => b.status === "debating");
        const lanes = [s.elapsed, s.elapsed];
        active.forEach((b, i) => { lanes[i] = b.deadline!; });
        lanes.sort((a, b) => a - b); lanes[0] = s.elapsed + s.config.debateSeconds;
        const arrival = s.elapsed + s.config.guaranteedSubmissionSeconds - s.phaseElapsed;
        const reserved = s.parties.reduce((n, p) => n + Math.max(0, 2 - p.regularBillsUsed), 0);
        for (let i = 0; i < reserved; i++) { lanes.sort((a, b) => a - b); lanes[0] = Math.max(lanes[0]!, arrival) + s.config.debateSeconds; }
        if (Math.max(...lanes) > s.elapsed + s.config.governingSeconds - s.phaseElapsed) break;
      }
      next = priority;
    }
    if (!next) break;
    next.status = "debating"; next.startsAt = s.elapsed;
    next.deadline = s.elapsed + s.config.debateSeconds; next.freezeAt = next.deadline - s.config.freezeSeconds;
    event(s, `審議開始：${next.title}`, "bill");
  }
}
function enact(s: GovernanceState, bill: GovernanceBill): string | null {
  const proposal = bill.proposal, error = validateProposal(s, proposal);
  if (error) return error;
  if (proposal.kind === "tax") { s.taxLevel = proposal.level; return null; }
  if (proposal.kind === "repeal") {
    const project = s.projects.find((p) => p.id === proposal.projectId)!;
    const removalCost = project.cost * .05;
    if (s.cash < removalCost) return "insufficient_city_funds";
    s.cash -= removalCost; s.projects = s.projects.filter((p) => p.id !== proposal.projectId); return null;
  }
  const cost = proposalCost(proposal);
  if (proposal.funding === "debt") {
    s.loans.push({ id: `loan-${++s.sequence}`, principal: cost.cost, remaining: cost.cost, annualPrincipal: cost.cost / s.config.debtYears, yearsLeft: s.config.debtYears, rate: s.config.interestRate });
    s.cash += cost.cost;
  }
  s.cash -= cost.cost;
  s.projects.push({ id: `project-${++s.sequence}`, policyId: proposal.policyId, districtId: proposal.districtId, scale: proposal.scale, cost: cost.cost, upkeep: cost.upkeep, startsAt: s.governanceSeconds, completesAt: s.governanceSeconds + cost.buildSeconds, completed: false, proposerId: bill.proposerId, billId: bill.id });
  return null;
}
export function settleDebates(s: GovernanceState) {
  for (const bill of s.bills.filter((b) => b.status === "debating" && b.deadline! <= s.elapsed)) {
    bill.seatWeights = Object.fromEntries(s.parties.map((p) => [p.id, p.seats]));
    const yes = s.parties.reduce((n, p) => n + (bill.ballots[p.id] === "yes" ? p.seats : 0), 0);
    const majority = yes > s.config.electionSeats / 2;
    const error = majority ? enact(s, bill) : null;
    bill.status = majority && !error ? "passed" : "rejected";
    const reason: Record<string, string> = { insufficient_city_funds: "市の資金不足", debt_limit: "返済負担の上限超過", capacity_limit: "同じ事業の整備上限", no_change: "すでに同じ税負担", invalid_project: "対象事業がすでに廃止済み" };
    bill.resultMessage = error ? `財源・実施条件を満たさず不成立（${reason[error] ?? "実施条件の変更"}）` : bill.status === "passed" ? `賛成${yes}議席で可決` : `賛成${yes}議席で否決`;
    for (const party of s.parties) {
      if (bill.announcements[party.id] && bill.announcements[party.id] !== (bill.ballots[party.id] ?? "abstain")) {
        party.credibility = clamp(party.credibility - 8);
        event(s, `${party.name}の公開した賛否と実際の採決が異なりました。`, "warning");
      }
      if (bill.status === "passed" && bill.ballots[party.id] === "yes") party.contribution += 1;
    }
    for (const offer of s.offers.filter((o) => o.billId === bill.id)) {
      for (const recipient of offer.acceptedBy) {
        const sender = s.parties.find((p) => p.id === offer.from)!;
        const respected = (bill.ballots[recipient] ?? "abstain") === offer.requestedVote;
        sender.trust[recipient] = clamp((sender.trust[recipient] ?? 50) + (respected ? 5 : -20));
      }
    }
    for (const offer of s.offers.filter((o) => o.conditionBillId === bill.id)) {
      const respected = (bill.ballots[offer.from] ?? "abstain") === offer.conditionVote;
      for (const id of offer.acceptedBy) {
        const recipient = s.parties.find((p) => p.id === id)!;
        recipient.trust[offer.from] = clamp((recipient.trust[offer.from] ?? 50) + (respected ? 5 : -20));
      }
    }
    event(s, `${bill.title}：${bill.resultMessage}`, "bill");
  }
}
export function makeBill(s: GovernanceState, proposerId: string, proposal: PolicyProposal, priority: boolean): GovernanceBill {
  return { id: `bill-${++s.sequence}`, title: policyTitle(proposal), proposerId, proposal: structuredClone(proposal), revision: 1, status: "queued", startsAt: null, deadline: null, freezeAt: null, priority, ballots: {}, seatWeights: null, announcements: {}, term: s.term, resultMessage: "", revisions: [{ revision: 1, proposal: structuredClone(proposal), at: s.elapsed }] };
}
