import { mayorIssues, validateMayorPledges } from "@politics/content";
import type { MayorCandidateState, MayorCommand } from "@politics/protocol";
import type { AppliedInput, MatchState, StepResult } from "../types.js";
import { cloneState } from "../support.js";
import { record } from "../events.js";
import { applyLegacyInput, disconnected } from "../step.js";
import { cfg, mayor, findMayor, notice, refreshRatings, syncMayorShell } from "./state.js";
import { applyMayorContacts, updateMayorSupport, mayorTally } from "./support.js";
import { placeMayorOrder, payMayorCosts, releaseExpiredWorkers } from "./workforce.js";
import { acceptMayorDeal, processMayorDeals, hireMayorWorkers, publishMayorEvidence } from "./organizations.js";
import { advanceMayorResearch } from "./research.js";
import { collectMayorDonations } from "./economy.js";
function apply(s: MatchState, input: AppliedInput): string | null {
  const legacy = s.candidates.find(c => c.id === input.candidateId); if (!legacy) return "invalid_candidate";
  if (input.command.type === "connection" || input.command.type === "surrender") return applyLegacyInput(s, input, {});
  if (legacy.disconnectedAt !== null) return "disconnected";
  const c = findMayor(s, input.candidateId), command = input.command;
  if (command.type === "ready") { if (s.phase !== "preparation") return "already_started"; legacy.ready = true; return null; }
  if (command.type === "mayorPledges") {
    if (s.phase === "preparation" && legacy.ready) return "already_ready";
    if (c.pendingPledges) return "policy_change_pending";
    if (!validateMayorPledges(cfg(s), command.pledges).valid) return "invalid_policies";
    const pledges = [...command.pledges].sort();
    if (s.phase === "preparation") {
      if (command.name) legacy.name = command.name;
      c.pledges = pledges;
      refreshRatings(s, c);
    }
    else if (command.name !== undefined) return "already_started";
    else if (JSON.stringify(pledges) === JSON.stringify(c.pledges)) return "unchanged_policies";
    else c.pendingPledges = { pledges, endsAt: s.elapsed + cfg(s).changeSeconds };
    return null;
  }
  if (s.phase !== "campaign") return "not_started";
  if (!command.type.startsWith("mayor")) return "unsupported_command";
  return applyMayorCommand(s, c, command as MayorCommand);
}
function applyMayorCommand(s: MatchState, c: MayorCandidateState, command: MayorCommand): string | null {
  switch (command.type) {
    case "mayorOrder": return placeMayorOrder(s, c, command);
    case "mayorStop": {
      if (!c.tasks.some(t => t.id === command.id)) return "invalid_task";
      c.tasks = c.tasks.filter(t => t.id !== command.id); return null;
    }
    case "mayorCandidate": {
      if (command.kind === "stop") { c.action = null; return null; }
      if (command.kind !== "recover" && !s.config.districts.some(d => d.id === command.districtId)) return "invalid_district";
      if (command.issue && !mayorIssues.includes(command.issue)) return "invalid_issue";
      const districtId = command.kind === "recover" ? null : command.districtId!;
      const readyAt = s.elapsed + (districtId && c.location !== districtId ? cfg(s).movement : 0);
      c.action = { kind: command.kind, districtId, issue: command.issue ?? "employment", readyAt: Math.max(readyAt, c.action?.readyAt ?? 0), endsAt: Math.max(readyAt, c.action?.readyAt ?? 0) + (command.kind === "recover" ? cfg(s).recoverySeconds : 60), repeat: command.repeat ?? false }; return null;
    }
    case "mayorDeal": return acceptMayorDeal(s, c, command.organizationId);
    case "mayorEndDeal": {
      const contract = c.contracts.find(x => x.organizationId === command.organizationId); if (!contract || contract.stopped) return "invalid_contract";
      contract.stopped = true; contract.reason = "自ら解約"; notice(s, c, "秘密契約を解約しました。既往の受領記録は残ります。"); return null;
    }
    case "mayorHire": return hireMayorWorkers(s, c, command.districtId);
    case "mayorPublish": return publishMayorEvidence(s, c, command.evidenceId);
    case "mayorDismiss": c.notices = c.notices.filter(n => n.id !== command.id); return null;
    case "mayorPledges": return "unsupported_command";
  }
}
function tick(s: MatchState) {
  s.elapsed++;
  for (const c of mayor(s).candidates) {
    releaseExpiredWorkers(s, c);
    if (c.pendingPledges && c.pendingPledges.endsAt <= s.elapsed) {
      const old = new Set(c.pledges), next = c.pendingPledges.pledges;
      const affected = new Set(cfg(s).policies.filter(p => old.has(p.id) !== next.includes(p.id)).map(p => p.issue));
      for (const v of mayor(s).voters) for (const issue of affected) v.understanding[c.id]![issue] *= .5;
      c.pledges = next; c.pendingPledges = null; c.credibility = Math.max(0, c.credibility - 5); refreshRatings(s, c);
      record(s, "policy", `${s.candidates.find(x => x.id === c.id)!.name}が重点公約を変更しました。`, c.id);
      notice(s, c, "公約変更を反映しました。変更分野の理解を広げ直す必要があります。");
    }
    processMayorDeals(s, c); payMayorCosts(s, c); advanceMayorResearch(s, c);
    if (c.action && c.action.readyAt <= s.elapsed) c.location = c.action.districtId ?? c.location;
  }
  applyMayorContacts(s); collectMayorDonations(s); updateMayorSupport(s);
  for (const c of mayor(s).candidates) if (c.action && c.action.endsAt <= s.elapsed) {
    if (c.action.kind === "recover") { c.credibility = Math.min(60, c.credibility + cfg(s).recoveryGain); notice(s, c, "説明・信用回復の活動が完了しました。"); }
    if (c.action.repeat && (c.action.kind !== "recover" || c.credibility < 60)) { c.action.readyAt = s.elapsed; c.action.endsAt = s.elapsed + (c.action.kind === "recover" ? cfg(s).recoverySeconds : 60); } else c.action = null;
  }
  for (const n of [...s.config.news, ...(s.config.transientNews ?? [])]) if (n.at === s.elapsed) record(s, "news", n.label);
}
export function stepMayor(state: MatchState, inputs: AppliedInput[]): StepResult {
  const s = cloneState(state), start = s.events.length;
  const reject = (code: string): StepResult => ({ state: s, events: s.events.slice(start), results: inputs.map(i => ({ commandId: i.commandId, status: "rejected", code, appliedAt: s.elapsed })) });
  if (s.phase === "finished") return reject("match_finished");
  if (s.phase === "preparation") s.preparationElapsed++; else tick(s);
  if (s.elapsed >= cfg(s).campaignSeconds) { s.phase = "finished"; s.result = mayorTally(s); record(s, "vote", s.result.message); syncMayorShell(s); return reject("match_finished"); }
  disconnected(s, s.phase === "preparation" ? s.preparationElapsed : s.elapsed);
  if (s.result !== null) return reject("match_finished");
  const now = s.phase === "preparation" ? s.preparationElapsed : s.elapsed;
  const results = inputs.map(input => {
    const error = s.phase === "finished" ? "match_finished" : input.applyAt !== now ? "wrong_boundary" : apply(s, input);
    return { commandId: input.commandId, status: error ? "rejected" as const : "applied" as const, ...(error ? { code: error } : {}), appliedAt: now };
  });
  if (s.phase === "preparation" && (s.candidates.every(c => c.ready) || s.preparationElapsed >= cfg(s).preparationSeconds)) {
    s.phase = "campaign"; s.elapsed = 0;
    for (const c of s.candidates) if (c.disconnectedAt !== null) c.disconnectedAt -= s.preparationElapsed;
    updateMayorSupport(s, true); record(s, "start", "重点公約を同時公開しました。20分の選挙戦が始まります。");
  }
  syncMayorShell(s); return { state: s, results, events: s.events.slice(start) };
}
