import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { govIdeologies, govPolicies, governanceConfig, govDistricts } from "../../../packages/content/src/governance.ts";
import { createGovernanceMatch, advanceGovernance, applyGovernanceCommand, governanceView, forecastFinance } from "../../../packages/game-core/src/governance/index.ts";
import { tallyElection } from "../../../packages/game-core/src/governance/campaign.ts";

const output = process.argv[2];
if (!output) throw Error("Usage: node --import tsx docs/verification/governance-evaluation/run.mjs NEW_OUTPUT_DIRECTORY");
// Refuse to replace prior evidence, even when only a partial run exists.
mkdirSync(output, { recursive: false });
const startedAt = new Date().toISOString(), start = performance.now();
const sha = (data) => createHash("sha256").update(data).digest("hex");
const roots = ["packages/game-core/src/governance", "docs/verification/governance-evaluation"];
const walk = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(join(directory, entry.name)) : [join(directory, entry.name)]);
const sources = {};
for (const file of [...roots.flatMap(walk), "packages/content/src/governance.ts", "packages/protocol/src/governance.ts"].filter((f) => /\.(ts|mjs|md)$/.test(f))) {
  const bytes = readFileSync(file); sources[file] = sha(bytes);
  const target = join(output, "source", file); mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, bytes);
}
const ids = ["party-1", "party-2", "party-3", "party-4"];
const perms = (a) => a.length ? a.flatMap((x, i) => perms(a.filter((_, j) => i !== j)).map((rest) => [x, ...rest])) : [[]];
const permutations = perms(govIdeologies);
const create = (eventsEnabled = false) => createGovernanceMatch({ id: "evaluation", seed: 73, humanPartyIds: ids, config: { eventsEnabled } });
const enact = (s, proposal, owner = "party-1", voters = ids.slice(0, 3)) => {
  const result = applyGovernanceCommand(s, owner, { type: "propose", proposal }); assert.equal(result.ok, true, JSON.stringify(result));
  const bill = s.bills.at(-1); assert.equal(bill.status, "debating");
  for (const id of voters) assert.equal(applyGovernanceCommand(s, id, { type: "vote", billId: bill.id, revision: bill.revision, choice: "yes" }).ok, true);
  advanceGovernance(s, governanceConfig.debateSeconds); assert.equal(bill.status, "passed"); return bill;
};
const governing = () => { const s = create(); s.phase = "governing"; for (const p of s.parties) p.seats = 10; return s; };
const compact = (s) => ({ elapsed: s.elapsed, phase: s.phase, cash: s.cash, tax: s.taxLevel, forecast: forecastFinance(s), metrics: s.metrics,
  parties: s.parties.map((p) => ({ id: p.id, ideology: p.ideology.id, seats: p.seats, scores: p.scores, funds: p.funds, credibility: p.credibility })),
  elections: s.elections, winners: s.winners, bills: s.bills.map((b) => ({ id: b.id, term: b.term, owner: b.proposerId, status: b.status, proposal: b.proposal, votes: b.ballots, seatWeights: b.seatWeights })), projects: s.projects });
const fullGames = [];
for (const ideologyOrder of permutations) for (const scenario of ["npc-events", "npc-no-events", "passive-party-1", "opposition-party-1"]) {
  const humans = scenario.startsWith("npc-") ? [] : ["party-1"];
  const s = createGovernanceMatch({ id: `full-${fullGames.length}`, seed: 73, humanPartyIds: humans, config: { eventsEnabled: scenario !== "npc-no-events" } });
  // Seat permutations are controlled interventions, with initial pledges chosen by the same public NPC rule.
  s.parties.forEach((p, i) => { p.ideology = structuredClone(ideologyOrder[i]); p.pledges = []; });
  // Initialize every party's platform using its public view, including the passive player's default.
  const { npcCommands } = await import("../../../packages/game-core/src/governance/npc.ts");
  for (const p of s.parties) for (const c of npcCommands(governanceView(s, p.id))) applyGovernanceCommand(s, p.id, c);
  for (let i = 0; i < 2400; i++) {
    if (scenario === "opposition-party-1" && s.phase === "governing") for (const bill of s.bills.filter((b) => b.status === "debating" && b.ballots["party-1"] !== "no")) applyGovernanceCommand(s, "party-1", { type: "vote", billId: bill.id, revision: bill.revision, choice: "no" });
    advanceGovernance(s, 1);
  }
  assert.equal(s.phase, "finished"); assert.equal(s.elections.length, 2);
  assert(s.parties.every((p) => p.scores.length === 2 && p.scores.every(Number.isFinite)));
  for (const election of s.elections) assert.equal(Object.values(election.seats).reduce((a, b) => a + b, 0), 40);
  assert(s.winners.length > 0); assert(s.bills.every((b) => !["queued", "debating"].includes(b.status)));
  fullGames.push({ scenario, ideologyOrder: ideologyOrder.map((p) => p.id), ...compact(s) });
}
console.log(`Full games: ${fullGames.length}; ${(performance.now() - start).toFixed(0)}ms`);

const policies = [];
for (const policy of govPolicies) for (const districtId of ["station", "all"]) for (const scale of [1, 2]) for (const funding of ["cash", "debt"]) {
  const s = governing(); s.cash = 200; // Same disclosed initial fiscal space across all alternatives.
  const proposal = { kind: "policy", policyId: policy.id, districtId, scale, funding };
  const cost = policy.cost * scale * (districtId === "all" ? 2.6 : 1);
  if (funding === "debt" && cost / s.config.debtYears + cost * s.config.interestRate > s.config.initialRevenue * s.config.maxDebtServiceRatio) {
    const rejected = applyGovernanceCommand(s, "party-1", { type: "propose", proposal }); assert.equal(rejected.code, "debt_limit");
    policies.push({ proposal, rejected: rejected.code, cost }); continue;
  }
  enact(s, proposal);
  const project = s.projects[0]; advanceGovernance(s, project.completesAt - s.governanceSeconds);
  const baseline = governing(); baseline.cash = 200; advanceGovernance(baseline, s.governanceSeconds);
  assert(project.completed); assert.equal(s.projects.length, 1);
  policies.push({ proposal, governanceSeconds: s.governanceSeconds, cost: project.cost, upkeep: project.upkeep, ...compact(s), baseline: { cash: baseline.cash, metrics: baseline.metrics } });
}
const campaign = [];
for (const timing of [0, 180, 330]) for (const response of [false, true]) {
  const s = create(); s.phase = "campaign";
  if (timing) advanceGovernance(s, timing);
  assert.equal(applyGovernanceCommand(s, "party-1", { type: "leader", districtId: "station", kind: "explain" }).ok, true);
  if (response) assert.equal(applyGovernanceCommand(s, "party-2", { type: "leader", districtId: "station", kind: "explain" }).ok, true);
  advanceGovernance(s, 360 - timing);
  const baseline = create(); baseline.phase = "campaign"; advanceGovernance(baseline, 360);
  campaign.push({ timing, response, votes: s.elections[0].votes, baselineVotes: baseline.elections[0].votes, funds: s.parties[0].funds, baselineFunds: baseline.parties[0].funds, leaderSeconds: 30 });
}
const edgeCases = [];
const check = (name, work) => { const evidence = work(); edgeCases.push({ name, evidence }); };
check("steady-deficit-with-reserves", () => {
  const s = governing(); s.taxLevel = -2; s.cash = 100;
  s.projects.push({ id: "committed", policyId: "transfer", districtId: "station", scale: 1, cost: 8, upkeep: 1, startsAt: 0, completesAt: 0, completed: true, proposerId: "party-1" });
  const f = forecastFinance(s); assert(f.minCash > 0); assert.equal(f.affordable, false); assert(f.coverage < 1); return f;
});
check("useful-school-versus-unfinished-final-investment", () => {
  const useful = governing(); enact(useful, { kind: "policy", policyId: "school", districtId: "residential", scale: 1, funding: "debt" }); advanceGovernance(useful, 240);
  assert(forecastFinance(useful).affordable); assert(useful.metrics.education > 43);
  const late = governing(); late.phaseElapsed = 620; late.governanceSeconds = 620; late.elapsed = 620;
  enact(late, { kind: "policy", policyId: "school", districtId: "residential", scale: 1, funding: "debt" }); advanceGovernance(late, 10);
  assert.equal(late.projects[0].completed, false); assert.equal(forecastFinance(late).sustainableMetrics.education, 43);
  return { useful: compact(useful), late: compact(late) };
});
check("sustainable-debt-full-maturity-and-negative-service-cuts", () => {
  const s = governing(); s.cash = 0;
  s.loans.push({ id: "long", principal: 40, remaining: 40, annualPrincipal: 4, rate: .03, yearsLeft: 10 });
  const f = forecastFinance(s); assert.equal(f.rows.length, 11); assert.equal(f.rows[9].repayment > 0, true);
  s.projects.push({ id: "large", policyId: "clinic", districtId: "all", scale: 2, cost: 80, upkeep: 70, startsAt: 0, completesAt: 0, completed: true, proposerId: "party-1" });
  const deficit = forecastFinance(s); assert(deficit.minCash < 0); assert(deficit.coverage < 1); return { debt: f, deficit };
});
check("construction-repeal-no-refund-and-inherited-policy", () => {
  const s = governing(); enact(s, { kind: "policy", policyId: "school", districtId: "station", scale: 1, funding: "debt" });
  const cost = s.projects[0].cost, before = s.cash; enact(s, { kind: "repeal", projectId: s.projects[0].id }, "party-2");
  assert.equal(s.projects.length, 0); assert(s.cash < before + 11); assert.equal(s.loans[0].principal, cost);
  const inherited = governing(); enact(inherited, { kind: "policy", policyId: "transfer", districtId: "station", scale: 1, funding: "cash" }); advanceGovernance(inherited, 630);
  assert.equal(inherited.term, 2); assert.equal(inherited.projects.length, 1); assert(inherited.projects[0].completed);
  return { repealed: compact(s), inherited: compact(inherited) };
});
check("public-versus-private-betrayal", () => {
  const run = (announcement) => {
    const s = governing(); applyGovernanceCommand(s, "party-1", { type: "propose", proposal: { kind: "tax", level: 1 } }); const b = s.bills[0];
    applyGovernanceCommand(s, "party-1", { type: "offer", to: ["party-2"], billId: b.id, requestedVote: "yes", conditionBillId: null, conditionVote: "yes", text: "" });
    applyGovernanceCommand(s, "party-2", { type: "respondOffer", offerId: s.offers[0].id, accept: true });
    if (announcement) applyGovernanceCommand(s, "party-2", { type: "announceVote", billId: b.id, choice: "yes" });
    applyGovernanceCommand(s, "party-2", { type: "vote", billId: b.id, revision: 1, choice: "no" }); advanceGovernance(s, 90); return s;
  };
  const privateCase = run(false), publicCase = run(true);
  assert.equal(privateCase.parties[1].credibility, 60); assert.equal(publicCase.parties[1].credibility, 52); assert.equal(privateCase.parties[0].trust["party-2"], 30);
  return { privateCredibility: 60, publicCredibility: 52, privateTrust: 30 };
});
check("guaranteed-opposition-versus-priority-spam", () => {
  const s = governing(); s.governmentId = "party-1"; s.phaseElapsed = 300; s.elapsed = 300; s.governanceSeconds = 300;
  for (let i = 0; i < 2; i++) assert(applyGovernanceCommand(s, "party-1", { type: "propose", proposal: { kind: "tax", level: 1 }, priority: true }).ok);
  assert.equal(applyGovernanceCommand(s, "party-1", { type: "propose", proposal: { kind: "tax", level: 1 }, priority: true }).ok, false);
  advanceGovernance(s, 59);
  for (const id of ids) for (let i = 0; i < 2; i++) assert(applyGovernanceCommand(s, id, { type: "propose", proposal: { kind: "tax", level: 1 } }).ok);
  advanceGovernance(s, 361); assert.equal(s.bills.filter((b) => !b.priority && b.status === "rejected").length, 8); return compact(s);
});
check("tie-subsets-12000-draws", () => {
  const groups = [];
  for (const excluded of ["party-1", "party-4"]) {
    const s = create(), counts = {};
    for (let seed = 1; seed <= 6000; seed++) {
      s.seed = seed;
      for (const d of s.districts) for (const id of ids) d.support[id] = id === excluded ? 0 : .25;
      tallyElection(s); const winner = s.parties.find((p) => p.seats === 14).id; counts[winner] = (counts[winner] ?? 0) + 1;
    }
    for (const n of Object.values(counts)) assert(n > 1740 && n < 2260); groups.push({ excluded, counts });
  }
  return groups;
});
const results = { fullGames, policies, campaign, edgeCases };
writeFileSync(join(output, "results.json"), JSON.stringify(results, null, 2) + "\n");
const summary = { fullGames: fullGames.length, policyComparisons: policies.length, campaignComparisons: campaign.length, edgeCases: edgeCases.length, ideologies: {} };
for (const ideology of govIdeologies) {
  const games = fullGames.filter((g) => g.scenario === "npc-events");
  const parties = games.map((g) => g.parties.find((p) => p.ideology === ideology.id));
  summary.ideologies[ideology.id] = { games: games.length, meanScore: parties.reduce((n, p) => n + p.scores.reduce((a, b) => a + b, 0), 0) / parties.length,
    wins: games.filter((g) => g.winners.includes(g.parties.find((p) => p.ideology === ideology.id).id)).length,
    meanSeats: parties.reduce((n, p) => n + p.seats, 0) / parties.length };
}
writeFileSync(join(output, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
writeFileSync(join(output, "manifest.json"), JSON.stringify({ startedAt, completedAt: new Date().toISOString(), elapsedMs: performance.now() - start, node: process.version,
  rulesVersion: create().rulesVersion, baseRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), branch: execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim(),
  note: "Uncommitted source captured under source/. Base revision alone does not identify evaluated implementation.", seed: 73, config: governanceConfig,
  sourceHashes: sources, resultsHash: sha(readFileSync(join(output, "results.json"))), summaryHash: sha(readFileSync(join(output, "summary.json"))),
  conditions: "24 ideology permutations × 4 scenarios; 12 policies × 2 targets × 2 scales × 2 funding; 6 campaign timing/response comparisons; targeted regressions. Finite strategies, not human balance or global optimality." }, null, 2) + "\n");
console.log(JSON.stringify(summary));

