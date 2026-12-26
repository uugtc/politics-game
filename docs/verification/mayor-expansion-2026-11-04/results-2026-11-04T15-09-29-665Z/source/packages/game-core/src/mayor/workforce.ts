import { mayorIssues, mayorOrganizationEligible } from "@politics/content";
import type { MayorCandidateState, MayorCommand, MayorTask } from "@politics/protocol";
import type { MatchState } from "../types.js";
import { cfg, mayor, newCase, notice, people } from "./state.js";
const researchKinds = ["poll", "financeInvestigate", "fieldInvestigate"];
export const researchKey = (t: Pick<MayorTask, "kind" | "districtId">) => `${t.kind}:${t.districtId ?? "all"}`;
export function releaseExpiredWorkers(s: MatchState, c: MayorCandidateState) {
  const expired = c.hires.filter(h => h.endsAt <= s.elapsed || mayor(s).cases.find(crime => crime.id === h.caseId)!.exposed);
  for (const h of expired) notice(s, c, `追加人員${h.people}人が活動を終了しました。`);
  c.hires = c.hires.filter(h => !expired.includes(h));
  for (const t of c.tasks) t.hires = t.hires.filter(h => c.hires.some(active => active.id === h.id && active.startsAt <= s.elapsed));
  c.tasks = c.tasks.filter(t => people(t) > 0);
}
export function placeMayorOrder(s: MatchState, c: MayorCandidateState, command: Extract<MayorCommand, { type: "mayorOrder" }>): string | null {
  const config = cfg(s), { kind } = command;
  const districtId = kind === "financeInvestigate" ? null : command.districtId ?? null;
  if (kind !== "financeInvestigate" && !s.config.districts.some(d => d.id === districtId)) return "invalid_district";
  if (["outreach", "advertise"].includes(kind) && (!command.issue || !mayorIssues.includes(command.issue))) return "invalid_issue";
  if (!Number.isInteger(command.people) || command.people < 1 || command.people > 140) return "invalid_people";
  if (kind === "advertise" && command.people < 5) return "minimum_ad_people";
  const old = c.tasks.find(t => t.id === command.id);
  const duplicate = researchKinds.includes(kind) ? c.tasks.find(t => t.id !== command.id && t.kind === kind && t.districtId === districtId) : undefined;
  const targetPeople = command.people + (duplicate ? people(duplicate) : 0);
  const others = c.tasks.filter(t => t !== old && t !== duplicate);
  const normalFree = config.workforce - others.reduce((n, t) => n + t.normal, 0);
  const normal = Math.min(normalFree, targetPeople), hires: MayorTask["hires"] = [];
  let remaining = targetPeople - normal;
  for (const h of c.hires.filter(h => h.startsAt <= s.elapsed && h.endsAt > s.elapsed).sort((a, b) => a.endsAt - b.endsAt || a.id.localeCompare(b.id))) {
    const available = h.people - others.reduce((n, t) => n + (t.hires.find(x => x.id === h.id)?.people ?? 0), 0);
    const take = Math.min(remaining, available); if (take) hires.push({ id: h.id, people: take }); remaining -= take;
  }
  if (remaining > 0 || normal < 0) return "insufficient_people";
  const same = old?.kind === kind && old.districtId === districtId && old.organizationId === (command.organizationId ?? null);
  const task: MayorTask = { id: duplicate?.id ?? command.id, kind, districtId, issue: command.issue ?? "employment", organizationId: command.organizationId ?? null, normal, hires,
    readyAt: Math.max(s.elapsed + (kind === "financeInvestigate" ? 0 : kind === "advertise" ? config.adPreparation : config.movement), same ? old.readyAt : duplicate?.readyAt ?? 0),
    startedAt: s.elapsed, caseId: same ? old.caseId : null };
  let upfront = 0;
  let crimeData: Parameters<typeof newCase>[2] | null = null;
  if (researchKinds.includes(kind)) {
    const key = researchKey(task);
    if (!c.research.some(r => r.key === key)) upfront = kind === "poll" ? config.pollCost : config.investigationCost;
  }
  if (kind === "bribe" && !same) {
    if (s.elapsed > config.illegalCutoff) return "illegal_closed";
    const org = config.organizations.find(o => o.id === command.organizationId);
    if (!org || !org.districts.includes(districtId!) || c.blockedOrganizations.includes(org.id) || !mayorOrganizationEligible(org, c.pledges)) return "organization_condition";
    if (mayor(s).cases.some(crime => crime.ownerId === c.id && crime.kind === "bribe" && crime.organizationId === org.id && crime.districtId === districtId)) return "already_attempted";
    if (command.people < 10) return "minimum_bribe_people";
    upfront = config.bribeCost;
    crimeData = { kind: "bribe", organizationId: org.id, districtId, principal: upfront, penalty: 22 };
  }
  if (c.funds + 1e-8 < upfront) return "insufficient_funds";
  c.funds = Math.max(0, c.funds - upfront); c.spent += upfront;
  if (crimeData) task.caseId = newCase(s, c, crimeData).id;
  if (researchKinds.includes(kind)) {
    const key = researchKey(task);
    if (!c.research.some(r => r.key === key)) c.research.push({ key, kind: kind as "poll" | "financeInvestigate" | "fieldInvestigate", districtId, progress: 0, workingSeconds: 0, from: (c.surveyed.find(r => r.key === key)?.through ?? -1) + 1 });
  }
  c.tasks = [...others, task];
  notice(s, c, `${kind}に${targetPeople}人を配置しました。`, false); return null;
}
export function payMayorCosts(s: MatchState, c: MayorCandidateState) {
  const config = cfg(s);
  const adKeys = () => new Set(c.tasks.filter(t => t.kind === "advertise" && t.readyAt <= s.elapsed && people(t) >= 5).map(t => `${t.districtId}:${t.issue}`));
  const cost = () => c.tasks.filter(t => t.kind !== "fundraise" && t.readyAt <= s.elapsed).reduce((n, t) => n + people(t) * config.staffCost / 60, 0) + adKeys().size * config.adCost / 60 + c.hires.filter(h => h.startsAt <= s.elapsed).reduce((n, h) => n + h.people * config.staffCost * 2 / 60, 0);
  const priority = ["advertise", "bribe", "financeInvestigate", "fieldInvestigate", "poll", "outreach"];
  for (const kind of priority) {
    for (const t of [...c.tasks].filter(t => t.kind === kind).sort((a, b) => a.id.localeCompare(b.id))) if (c.funds + 1e-8 < cost()) { c.tasks = c.tasks.filter(x => x !== t); notice(s, c, "資金不足で有料任務を停止しました。調査進捗は保持されます。"); }
  }
  if (c.funds + 1e-8 < cost()) {
    for (const h of c.hires) h.endsAt = s.elapsed;
    releaseExpiredWorkers(s, c);
  }
  const charge = Math.min(c.funds, cost()); c.funds -= charge; c.spent += charge;
  for (const t of [...c.tasks]) if (t.kind === "advertise" && people(t) < 5) { c.tasks = c.tasks.filter(x => x !== t); notice(s, c, "広告の運用人数が5人未満となったため停止しました。"); }
}
