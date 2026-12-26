import { mayorOrganizationEligible } from "@politics/content";
import type { MayorCandidateState } from "@politics/protocol";
import type { MatchState } from "../types.js";
import { record } from "../events.js";
import { cfg, mayor, newCase, notice, credit, penalty } from "./state.js";
import { releaseExpiredWorkers } from "./workforce.js";
export function acceptMayorDeal(s: MatchState, c: MayorCandidateState, id: string): string | null {
  const config = cfg(s), org = config.organizations.find(o => o.id === id);
  if (s.elapsed > config.illegalCutoff) return "illegal_closed";
  if (s.elapsed < config.fundingOpen) return "funding_closed";
  if (!org || c.blockedOrganizations.includes(id) || !mayorOrganizationEligible(org, c.pledges)) return "organization_condition";
  if (c.contracts.some(contract => contract.organizationId === id)) return "already_contracted";
  const crime = newCase(s, c, { kind: "funding", organizationId: id, districtId: null, principal: org.amount, penalty: org.penalty });
  c.contracts.push({ organizationId: id, acceptedAt: s.elapsed, payments: 1, stopped: false, reason: null, caseId: crime.id });
  credit(c, org.amount); c.funding += org.amount; notice(s, c, `${org.label}から秘密援助${org.amount}ptを受領しました。`); return null;
}
export function processMayorDeals(s: MatchState, c: MayorCandidateState) {
  for (const contract of c.contracts) {
    const org = cfg(s).organizations.find(o => o.id === contract.organizationId)!;
    if (!contract.stopped && (!mayorOrganizationEligible(org, c.pledges) || c.blockedOrganizations.includes(org.id))) { contract.stopped = true; contract.reason = "条件喪失または取引停止"; notice(s, c, `${org.label}の支給が停止しました。`); }
    if (!contract.stopped && contract.payments < org.payments && s.elapsed >= contract.acceptedAt + contract.payments * org.interval) {
      credit(c, org.amount); c.funding += org.amount; contract.payments++;
      mayor(s).cases.find(crime => crime.id === contract.caseId)!.principal += org.amount;
      notice(s, c, `${org.label}から秘密援助${org.amount}ptを受領しました。`);
    }
  }
}
export function hireMayorWorkers(s: MatchState, c: MayorCandidateState, districtId: string): string | null {
  const config = cfg(s);
  if (s.elapsed > config.illegalCutoff) return "illegal_closed";
  if (!s.config.districts.some(d => d.id === districtId)) return "invalid_district";
  if (c.hires.reduce((n, h) => n + h.people, 0) + config.hireSize > config.additionalLimit) return "hire_limit";
  if (c.funds < config.hireCost) return "insufficient_funds";
  c.funds -= config.hireCost; c.spent += config.hireCost;
  const crime = newCase(s, c, { kind: "hire", organizationId: null, districtId, principal: config.hireCost, penalty: 20 });
  const startsAt = s.elapsed + config.hirePreparation;
  c.hires.push({ id: `hire-${++s.sequence}`, people: config.hireSize, startsAt, endsAt: startsAt + config.hireDuration, districtId, caseId: crime.id });
  notice(s, c, `追加${config.hireSize}人の違法動員を準備します。準備${config.hirePreparation}秒・利用${config.hireDuration}秒。`); return null;
}
export function publishMayorEvidence(s: MatchState, c: MayorCandidateState, id: string): string | null {
  const evidence = c.evidence.find(e => e.id === id);
  if (!evidence || evidence.published) return "invalid_evidence";
  const crime = mayor(s).cases.find(crime => crime.id === evidence.caseId);
  if (!crime || crime.ownerId !== evidence.targetId || crime.ownerId === c.id) return "invalid_evidence";
  if (crime.exposed) return "already_exposed";
  const target = mayor(s).candidates.find(c => c.id === crime.ownerId)!;
  crime.exposed = true; crime.active = false; evidence.published = true;
  target.credibility = Math.max(0, target.credibility - crime.penalty);
  penalty(target, crime.principal + (crime.kind === "funding" ? 0 : 10));
  if (crime.organizationId) {
    if (!target.blockedOrganizations.includes(crime.organizationId)) target.blockedOrganizations.push(crime.organizationId);
    for (const contract of target.contracts.filter(x => x.organizationId === crime.organizationId)) { contract.stopped = true; contract.reason = "摘発"; }
    // End other benefits of this organization's dealings, without pretending to expose other cases.
    for (const other of mayor(s).cases) if (other.ownerId === target.id && other.organizationId === crime.organizationId) other.active = false;
  }
  if (crime.kind === "hire") { const h = target.hires.find(h => h.caseId === crime.id); if (h) h.endsAt = s.elapsed; releaseExpiredWorkers(s, target); }
  target.tasks = target.tasks.filter(t => t.caseId !== crime.id && !(crime.organizationId && t.organizationId === crime.organizationId));
  record(s, "exposure", `${s.candidates.find(x => x.id === target.id)!.name}の${crime.kind === "funding" ? "秘密資金援助" : crime.kind === "bribe" ? "買収" : "違法動員"}を証拠で確認。信用と資金に処分が適用されました。`, target.id);
  notice(s, target, "不正が公表されました。該当する取引・効果を停止し、信用と資金に処分を適用しました。残債務は今後の収入から返済します。");
  return null;
}
