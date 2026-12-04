import { govPolicies } from "@politics/content";
import { governanceCommandSchema, type GovernanceCommand, type GovernanceReceipt } from "@politics/protocol";
import type { GovernanceState } from "./types.js";
import { clamp, event, policyTitle } from "./helpers.js";
import { formGovernment, makeBill, startDebates, validateProposal } from "./legislature.js";

const ok = (): GovernanceReceipt => ({ ok: true, code: "ok" });
const fail = (code: string): GovernanceReceipt => ({ ok: false, code });
export function applyGovernanceCommand(s: GovernanceState, partyId: string, input: GovernanceCommand): GovernanceReceipt {
  const parsed = governanceCommandSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_command");
  const c = parsed.data, p = s.parties.find((x) => x.id === partyId);
  if (!p) return fail("forbidden");
  if (s.phase === "finished") return fail("match_finished");
  if (c.type === "pause") {
    if (!p.isHuman || s.parties.filter((x) => x.isHuman).length !== 1) return fail("multiplayer_pause");
    s.paused = c.paused; return ok();
  }
  if (s.paused) return fail("paused");
  if (c.type === "ready") {
    if (s.phase !== "preparation") return fail("invalid_phase");
    p.ready = true;
    if (s.parties.every((x) => x.ready || !x.isHuman)) { s.phase = "campaign"; s.phaseElapsed = 0; event(s, "第1回選挙が始まりました。", "election"); }
    return ok();
  }
  if (c.type === "platform") {
    if (!["preparation", "campaign"].includes(s.phase)) return fail("invalid_phase");
    if (c.pledges.some((x) => !govPolicies.some((q) => q.id === x.policyId) || (x.districtId !== "all" && !s.districts.some((d) => d.id === x.districtId)))) return fail("invalid_policy");
    if (new Set(c.pledges.map((x) => `${x.policyId}:${x.districtId}`)).size !== c.pledges.length) return fail("duplicate_pledge");
    const changed = JSON.stringify(p.pledges) !== JSON.stringify(c.pledges);
    if (changed && s.phase === "campaign") {
      if (p.funds < 2) return fail("insufficient_funds");
      p.funds -= 2; p.credibility = clamp(p.credibility - 2);
    }
    p.pledges = structuredClone(c.pledges);
    if (changed) event(s, `${p.name}が重点公約を公開しました。`, "election");
    return ok();
  }
  if (c.type === "allocate") {
    if (s.phase !== "campaign") return fail("invalid_phase");
    if (Object.keys(c.allocations).length !== s.districts.length || s.districts.some((d) => !(d.id in c.allocations)) || Object.values(c.allocations).reduce((n, v) => n + v, 0) !== 4) return fail("invalid_allocation");
    if (s.elapsed < p.allocationReadyAt) return fail("allocation_cooldown");
    p.allocations = { ...c.allocations }; p.allocationReadyAt = s.elapsed + 15; return ok();
  }
  if (c.type === "leader") {
    if (s.phase !== "campaign") return fail("invalid_phase");
    if (!s.districts.some((d) => d.id === c.districtId)) return fail("invalid_district");
    if (p.leaderAction) return fail("leader_busy");
    if (p.leaderActionsUsed >= 4) return fail("leader_limit");
    if (p.funds < 4) return fail("insufficient_funds");
    p.funds -= 4; p.leaderActionsUsed++; p.leaderAction = { districtId: c.districtId, kind: c.kind, endsAt: s.elapsed + 30 };
    event(s, `${p.name}の党首が地域活動を開始しました。`, "election"); return ok();
  }
  if (c.type === "supportGovernment") {
    if (!["formation", "governing"].includes(s.phase)) return fail("invalid_phase");
    if (c.partyId !== null && !s.parties.some((x) => x.id === c.partyId)) return fail("invalid_party");
    p.supportFor = c.partyId; p.joinCoalition = c.join && c.partyId !== null;
    formGovernment(s); return ok();
  }
  if (c.type === "propose") {
    if (s.phase !== "governing") return fail("invalid_phase");
    const priority = c.priority === true;
    if (priority && p.id !== s.governmentId) return fail("government_only");
    if (priority ? s.bills.filter((b) => b.term === s.term && b.priority).length >= 2 : p.regularBillsUsed >= 2) return fail("agenda_limit");
    if (s.phaseElapsed + s.config.debateSeconds > s.config.governingSeconds) return fail("submission_closed");
    // After guaranteed reception closes, only accept work that fits remaining lanes.
    if (s.phaseElapsed >= s.config.guaranteedSubmissionSeconds) {
      const lanes = [s.elapsed, s.elapsed];
      s.bills.filter((b) => b.status === "debating").forEach((b, i) => { lanes[i] = b.deadline!; });
      for (let i = 0; i <= s.bills.filter((b) => b.status === "queued").length; i++) { lanes.sort((a, b) => a - b); lanes[0]! += s.config.debateSeconds; }
      if (Math.max(...lanes) > s.elapsed + s.config.governingSeconds - s.phaseElapsed) return fail("submission_closed");
    }
    const invalid = validateProposal(s, c.proposal); if (invalid) return fail(invalid);
    s.bills.push(makeBill(s, p.id, c.proposal, priority));
    if (priority) p.priorityBillsUsed++; else p.regularBillsUsed++;
    event(s, `${p.name}が${policyTitle(c.proposal)}を提出しました。`, "bill"); startDebates(s); return ok();
  }
  if (["amend", "vote", "announceVote"].includes(c.type)) {
    if (!("billId" in c)) return fail("invalid_command");
    const bill = s.bills.find((b) => b.id === c.billId);
    if (s.phase !== "governing" || !bill || bill.status !== "debating" || bill.deadline! <= s.elapsed) return fail("bill_closed");
    if (c.type === "amend") {
      if (bill.proposerId !== p.id) return fail("forbidden");
      if (bill.revision !== c.revision) return fail("stale_revision");
      if (bill.freezeAt! <= s.elapsed) return fail("amendment_closed");
      const invalid = validateProposal(s, c.proposal); if (invalid) return fail(invalid);
      bill.proposal = structuredClone(c.proposal); bill.title = policyTitle(c.proposal); bill.revision++; bill.ballots = {};
      bill.revisions.push({ revision: bill.revision, proposal: structuredClone(c.proposal), at: s.elapsed });
      event(s, `${bill.title}が修正されました。全党の投票を再確認してください。`, "warning"); return ok();
    }
    if (c.type === "vote") {
      if (bill.revision !== c.revision) return fail("stale_revision");
      bill.ballots[p.id] = c.choice; return ok();
    }
    if (c.type === "announceVote") {
      bill.announcements[p.id] = c.choice; event(s, `${p.name}が「${bill.title}」への${c.choice === "yes" ? "賛成" : c.choice === "no" ? "反対" : "棄権"}を公表しました。`, "bill"); return ok();
    }
  }
  if (c.type === "offer") {
    if (s.offers.filter((o) => o.from === p.id && o.createdAt >= s.elapsed - 60).length >= 8 || s.offers.length >= 240) return fail("offer_limit");
    if (new Set(c.to).size !== c.to.length || c.to.some((id) => id === p.id || !s.parties.some((q) => q.id === id))) return fail("invalid_party");
    if ([c.billId, c.conditionBillId].some((id) => id !== null && !s.bills.some((b) => b.id === id && b.term === s.term))) return fail("invalid_bill");
    s.offers.push({ id: `offer-${++s.sequence}`, from: p.id, to: [...c.to], billId: c.billId, requestedVote: c.requestedVote, conditionBillId: c.conditionBillId, conditionVote: c.conditionVote, text: c.text, createdAt: s.elapsed, acceptedBy: [], published: false }); return ok();
  }
  if (c.type === "respondOffer") {
    const offer = s.offers.find((o) => o.id === c.offerId && o.to.includes(p.id));
    if (!offer) return fail("forbidden");
    offer.acceptedBy = offer.acceptedBy.filter((id) => id !== p.id); if (c.accept) offer.acceptedBy.push(p.id); return ok();
  }
  if (c.type === "publishOffer") {
    const offer = s.offers.find((o) => o.id === c.offerId && (o.from === p.id || o.to.includes(p.id)));
    if (!offer) return fail("forbidden");
    if (!offer.published) { offer.published = true; event(s, `${p.name}が党間の交渉記録を公表しました。`, "info"); }
    return ok();
  }
  return fail("invalid_command");
}
