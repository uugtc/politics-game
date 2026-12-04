import type { GovernanceCommand, GovernanceView, PolicyProposal } from "@politics/protocol";

// Uses only the displayed public forecast. No assumption that a future tax rise or refinancing will pass.
function fiscallyFits(v: GovernanceView, proposal: PolicyProposal, reservations: PolicyProposal[] = []): boolean {
  if (proposal.kind !== "policy") return true;
  const projects = [...reservations, proposal].filter((p): p is Extract<PolicyProposal, { kind: "policy" }> => p.kind === "policy").map((p) => {
    const policy = v.policies.find((x) => x.id === p.policyId)!;
    const size = p.scale * (p.districtId === "all" ? 2.6 : 1);
    return { cost: policy.cost * size, upkeep: policy.upkeep * size, debt: p.funding === "debt" };
  });
  if (v.city.forecast.structuralBalance - projects.reduce((n, p) => n + p.upkeep, 0) < 0) return false;
  const upfront = projects.filter((p) => !p.debt).reduce((n, p) => n + p.cost, 0);
  if (v.city.cash < upfront) return false;
  const rows = v.city.forecast.rows, last = rows.at(-1)!;
  let addedExpenses = upfront;
  for (let year = 1; year <= Math.max(rows.length, v.config.debtYears); year++) {
    for (const p of projects) {
      // Conservatively reserve a full year's upkeep from the start.
      addedExpenses += p.upkeep;
      if (p.debt && year <= v.config.debtYears) addedExpenses += p.cost / v.config.debtYears + (p.cost - p.cost / v.config.debtYears * (year - 1)) * v.config.interestRate;
    }
    const baseCash = rows[year - 1]?.cash ?? last.cash + (year - last.year) * v.city.forecast.structuralBalance;
    if (baseCash - addedExpenses < -.00001) return false;
  }
  return true;
}

export function policyUtility(v: GovernanceView, proposal: PolicyProposal, partyId = v.partyId): number {
  const party = v.parties.find((p) => p.id === partyId)!;
  if (proposal.kind === "tax") {
    const delta = proposal.level - v.city.taxLevel;
    return delta * (v.city.forecast.annualBalance < 4 ? 5 : -2) - Math.abs(delta) * (party.ideology.weights.affordability ?? 0) * 3;
  }
  if (proposal.kind === "repeal") {
    const project = v.projects.find((p) => p.id === proposal.projectId);
    if (!project) return -10;
    const policy = v.policies.find((p) => p.id === project.policyId)!;
    const lost = Object.entries(policy.effects).reduce((n, [k, e]) => n + (party.ideology.weights[k as keyof typeof party.ideology.weights] ?? 0) * e, 0);
    return (v.city.forecast.affordable ? -5 : project.upkeep * .5) - lost;
  }
  const policy = v.policies.find((p) => p.id === proposal.policyId);
  if (!policy) return -10;
  if (!fiscallyFits(v, proposal)) return -10;
  const population = proposal.districtId === "all" ? 1 : v.districts.find((d) => d.id === proposal.districtId)?.population ?? 0;
  const effect = Object.entries(policy.effects).reduce((n, [k, amount]) => {
    const key = k as keyof typeof v.city.metrics;
    const demand = v.city.metrics[key] >= 85 ? .2 : 1;
    return n + (party.ideology.weights[key] ?? 0) * amount * demand;
  }, 0) * population * proposal.scale;
  return effect - (!v.city.forecast.affordable ? policy.upkeep * .5 : 0);
}

// Decision inputs are exactly the same public/self view available to a human.
export function npcCommands(v: GovernanceView): GovernanceCommand[] {
  const self = v.parties.find((p) => p.id === v.partyId)!;
  if (v.phase === "preparation") {
    if (self.pledges.length) return [];
    const policies = [...v.policies].sort((a, b) => policyUtility(v, { kind: "policy", policyId: b.id, districtId: "all", scale: 1, funding: "cash" }) / b.cost - policyUtility(v, { kind: "policy", policyId: a.id, districtId: "all", scale: 1, funding: "cash" }) / a.cost);
    return [{ type: "platform", pledges: policies.slice(0, 2).map((p) => ({ policyId: p.id, districtId: "all", scale: 1 })) }];
  }
  if (v.phase === "campaign") {
    const district = [...v.districts].sort((a, b) => {
      const merit = (d: typeof a) => Object.entries(self.ideology.weights).reduce((n, [k, w]) => n + w * (100 - d.metrics[k as keyof typeof d.metrics]), 0) + (100 - (d.support[self.id] ?? 20)) * .15;
      return merit(b) - merit(a);
    })[0]!;
    const commands: GovernanceCommand[] = [];
    const allocations = Object.fromEntries(v.districts.map((d) => [d.id, d.id === district.id ? 2 : 0]));
    const rest = v.districts.filter((d) => d.id !== district.id);
    for (const d of rest.slice(0, 2)) allocations[d.id] = 1;
    if (JSON.stringify(allocations) !== JSON.stringify(v.self.allocations)) commands.push({ type: "allocate", allocations });
    if (!v.self.leaderAction && v.self.leaderActionsUsed < 4 && v.phaseElapsed >= v.self.leaderActionsUsed * 80 && v.self.funds >= 4) commands.push({ type: "leader", districtId: district.id, kind: v.term === 2 ? "record" : "explain" });
    return commands;
  }
  if (v.phase === "formation") {
    const leader = [...v.parties].sort((a, b) => {
      const power = (p: typeof a) => p.seats + v.parties.filter((q) => q.supportFor === p.id).reduce((n, q) => n + q.seats, 0) * .8 - p.tieRank * .01 + ((v.self.trust[p.id] ?? 50) - 50) * .03;
      return power(b) - power(a);
    })[0]!;
    return self.supportFor === leader.id ? [] : [{ type: "supportGovernment", partyId: leader.id, join: true }];
  }
  if (v.phase !== "governing") return [];
  const commands: GovernanceCommand[] = [];
  for (const offer of v.offers.filter((o) => o.to.includes(self.id) && !o.acceptedBy.includes(self.id))) {
    const bill = v.bills.find((b) => b.id === offer.billId && b.status === "debating");
    if (bill && (v.self.trust[offer.from] ?? 50) > 30 && policyUtility(v, bill.proposal) >= -1) commands.push({ type: "respondOffer", offerId: offer.id, accept: true });
  }
  for (const bill of v.bills.filter((b) => b.status === "debating" && b.deadline! > v.elapsed)) {
    const utility = policyUtility(v, bill.proposal);
    const earlier = v.bills.slice(0, v.bills.findIndex((b) => b.id === bill.id)).filter((b) => b.status === "debating" && policyUtility(v, b.proposal) >= -.1).map((b) => b.proposal);
    const funded = fiscallyFits(v, bill.proposal, earlier);
    let choice: "yes" | "no" = utility >= -.1 && funded ? "yes" : "no";
    const promise = v.offers.find((o) => o.billId === bill.id && o.acceptedBy.includes(self.id));
    if (promise && utility >= -1 && funded && promise.requestedVote !== "abstain") choice = promise.requestedVote;
    const ownPromise = v.offers.find((o) => o.from === self.id && o.conditionBillId === bill.id && o.acceptedBy.length > 0);
    if (ownPromise && utility >= -1 && funded && ownPromise.conditionVote !== "abstain") choice = ownPromise.conditionVote;
    if (bill.selfVote !== choice) commands.push({ type: "vote", billId: bill.id, revision: bill.revision, choice });
  }
  const ownBill = v.bills.find((b) => b.proposerId === self.id && b.status === "debating" && b.freezeAt! > v.elapsed && !v.offers.some((o) => o.from === self.id && o.billId === b.id));
  const exchange = v.bills.find((b) => b.proposerId !== self.id && b.status === "debating" && b.freezeAt! > v.elapsed && (v.self.trust[b.proposerId] ?? 50) > 30 && policyUtility(v, b.proposal) >= -1);
  if (ownBill && exchange) commands.push({ type: "offer", to: [exchange.proposerId], billId: ownBill.id, requestedVote: "yes", conditionBillId: exchange.id, conditionVote: "yes", text: "こちらの案への賛成をお願いできれば、貴党の案にも協力します。" });
  const priority = v.self.regularBillsUsed >= 2 && v.governmentId === self.id && v.self.priorityBillsUsed < 2;
  if (v.phaseElapsed > (priority ? v.config.governingSeconds : v.config.guaranteedSubmissionSeconds) - v.config.debateSeconds || (v.self.regularBillsUsed >= 2 && !priority)) return commands;
  if (v.bills.some((b) => b.proposerId === self.id && ["queued", "debating"].includes(b.status))) return commands;
  if (v.city.forecast.annualBalance < 0 && v.city.taxLevel < 2) {
    commands.push({ type: "propose", proposal: { kind: "tax", level: v.city.taxLevel + 1 }, priority }); return commands;
  }
  const options: { proposal: PolicyProposal; value: number }[] = [];
  for (const policy of v.policies) for (const district of ["all", ...v.districts.map((d) => d.id)]) {
    const capacity = v.projects.filter((p) => p.policyId === policy.id && (p.districtId === district || p.districtId === "all" || district === "all")).reduce((n, p) => n + p.scale, 0);
    if (capacity >= 3) continue;
    const cost = policy.cost * (district === "all" ? 2.6 : 1);
    const funding = v.city.cash >= cost ? "cash" : "debt";
    if (funding === "debt" && v.city.forecast.annualRepayment + cost / v.config.debtYears + cost * v.config.interestRate > v.city.revenue * v.config.maxDebtServiceRatio) continue;
    const proposal: PolicyProposal = { kind: "policy", policyId: policy.id, districtId: district, scale: 1, funding };
    options.push({ proposal, value: policyUtility(v, proposal) / Math.max(1, cost) });
  }
  const best = options.sort((a, b) => b.value - a.value)[0];
  if (best && best.value > 0) commands.push({ type: "propose", proposal: best.proposal, priority });
  return commands;
}
