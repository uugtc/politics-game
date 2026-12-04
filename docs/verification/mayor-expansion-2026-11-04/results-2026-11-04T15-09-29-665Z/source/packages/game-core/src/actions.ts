import type { Balance } from "@politics/content";
import type {
  MatchState,
  Candidate,
  ActionRequest,
  SlotId,
  Action,
  Policies,
} from "./types.js";
import { slotIds } from "./create-match.js";
import { aggregateDistricts, effectiveWeights, issues } from "./support.js";
import { record } from "./events.js";
export function validPolicies(state: MatchState, policies: Policies) {
  let cost = 0;
  for (const issue of issues) {
    const p = state.config.policies.find(
      (p) => p.id === policies[issue] && p.issue === issue,
    );
    if (!p) return false;
    cost += p.cost;
  }
  return cost <= state.config.budget;
}
function cost(state: MatchState, request: ActionRequest) {
  const b = state.config.balance;
  switch (request.kind) {
    case "speech":
      return b.speechCost * 60;
    case "poll":
      return b.pollCost * 60;
    case "investigate":
      return b.investigateCost * 60;
    case "recover":
      return b.recoverCost * 60;
    default:
      return 0;
  }
}
export function fundraisePayoutPoints(
  fatigue: number,
  b: Pick<Balance, "fundraiseIncome" | "fundraiseFatigueStep" | "fundraiseFatigueMax">,
) {
  const level = Math.min(
    b.fundraiseFatigueMax,
    Math.max(0, Number.isFinite(fatigue) ? Math.floor(fatigue) : 0),
  );
  return b.fundraiseIncome - level * b.fundraiseFatigueStep;
}
function recoverOnce(
  fatigue: number,
  progress: number,
  b: Pick<Balance, "fundraiseRecoverSeconds">,
) {
  if (fatigue <= 0) return { fatigue: 0, progress: 0 };
  const next = progress + 1;
  if (next >= b.fundraiseRecoverSeconds) return { fatigue: fatigue - 1, progress: 0 };
  return { fatigue, progress: next };
}
function recoverMany(
  fatigue: number,
  progress: number,
  seconds: number,
  b: Pick<Balance, "fundraiseRecoverSeconds">,
) {
  let state = { fatigue, progress };
  for (let i = 0; i < seconds; i++)
    state = recoverOnce(state.fatigue, state.progress, b);
  return state;
}
export function recoverFundraising(c: Candidate, b: Balance) {
  const next = recoverOnce(
    c.fundraiseFatigue ?? 0,
    c.fundraiseRecoverProgress ?? 0,
    b,
  );
  c.fundraiseFatigue = next.fatigue;
  c.fundraiseRecoverProgress = next.progress;
}
export function projectedStartPayout(
  c: { fundraiseFatigue?: number; fundraiseRecoverProgress?: number },
  b: Balance,
) {
  const next = recoverMany(
    c.fundraiseFatigue ?? 0,
    c.fundraiseRecoverProgress ?? 0,
    1,
    b,
  );
  return fundraisePayoutPoints(next.fatigue, b);
}
export function projectedChainPayout(
  c: { fundraiseFatigue?: number; fundraiseRecoverProgress?: number },
  b: Balance,
  endsAt: number,
  elapsed: number,
) {
  const next = recoverMany(
    c.fundraiseFatigue ?? 0,
    c.fundraiseRecoverProgress ?? 0,
    Math.max(0, endsAt - elapsed),
    b,
  );
  return fundraisePayoutPoints(
    Math.min(b.fundraiseFatigueMax, next.fatigue + 1),
    b,
  );
}
function requestOf(a: ActionRequest): ActionRequest {
  return {
    kind: a.kind,
    ...(a.districtId ? { districtId: a.districtId } : {}),
    ...(a.issue ? { issue: a.issue } : {}),
    ...(a.targetId ? { targetId: a.targetId } : {}),
    ...(a.repeat !== undefined ? { repeat: a.repeat } : {}),
    ...(a.intensity ? { intensity: a.intensity } : {}),
  };
}
function duration(s: MatchState, a: ActionRequest): number | null {
  const b = s.config.balance;
  switch (a.kind) {
    case "speech":
      return b.speechSeconds;
    case "fundraise":
      return b.fundraiseSeconds;
    case "poll":
      return b.pollSeconds;
    case "investigate":
      return b.investigateSeconds;
    case "recover":
      return b.recoverSeconds;
    default:
      return null;
  }
}
export function validateAction(
  s: MatchState,
  c: Candidate,
  slotId: SlotId,
  a: ActionRequest,
): string | null {
  const allowed: Record<SlotId, string[]> = {
    candidate: ["speech", "fundraise", "recover"],
    staff1: ["outreach", "poll", "investigate"],
    staff2: ["outreach", "poll", "investigate"],
    advertising: ["advertise"],
  };
  if (!allowed[slotId].includes(a.kind)) return "invalid_slot";
  if (
    ["speech", "outreach", "advertise", "poll"].includes(a.kind) &&
    !s.config.districts.some((d) => d.id === a.districtId)
  )
    return "invalid_district";
  if (
    ["speech", "outreach", "advertise"].includes(a.kind) &&
    !issues.includes(a.issue!)
  )
    return "invalid_issue";
  if (
    a.kind === "investigate" &&
    (!s.candidates.some((other) => other.id === a.targetId) ||
      a.targetId === c.id)
  )
    return "invalid_target";
  if (a.intensity !== undefined && a.kind !== "advertise")
    return "invalid_intensity";
  if (a.repeat && !["speech", "fundraise"].includes(a.kind))
    return "invalid_repeat";
  if (
    ["poll", "investigate"].includes(a.kind) &&
    slotIds.some(
      (id) =>
        id !== slotId &&
        c.slots[id].action?.kind === a.kind &&
        (a.kind === "poll"
          ? c.slots[id].action?.districtId === a.districtId
          : c.slots[id].action?.targetId === a.targetId),
    )
  )
    return "duplicate_investigation";
  if (c.funds < cost(s, a)) return "insufficient_funds";
  return null;
}
export type ReceiptSnapshot = Record<string, string[]>;
export function startAction(
  s: MatchState,
  c: Candidate,
  slotId: SlotId,
  request: ActionRequest,
  snapshot: ReceiptSnapshot,
): string | null {
  const error = validateAction(s, c, slotId, request);
  if (error) return error;
  const slot = c.slots[slotId];
  if (slot.action?.stage === "moving") {
    slot.queued = { ...request };
    slot.action.cancelOnArrival = true;
    slot.revision++;
    return null;
  }
  slot.queued = null;
  slot.revision++;
  const moving =
    (request.kind === "speech" || request.kind === "outreach") &&
    slot.location !== request.districtId;
  const preparing = request.kind === "advertise";
  const time = duration(s, request);
  const action: Action = {
    ...request,
    startedAt: s.elapsed,
    endsAt: time === null ? null : s.elapsed + time,
    stage: "working",
  };
  if (moving || preparing) {
    action.stage = "moving";
    action.endsAt =
      s.elapsed +
      (preparing
        ? s.config.balance.adPrepareSeconds
        : s.config.balance.movementSeconds);
    slot.travelDestination = request.districtId!;
  } else {
    c.funds -= cost(s, request);
    if (request.kind === "fundraise")
      action.payout = fundraisePayoutPoints(
        c.fundraiseFatigue ?? 0,
        s.config.balance,
      );
    if (request.kind === "investigate") {
      action.receiptIds = [...(snapshot[request.targetId!] ?? [])];
      action.through = s.elapsed;
    }
  }
  slot.action = action;
  const title = {
    speech: "街頭演説",
    fundraise: "資金集め",
    outreach: "地域活動",
    advertise: request.intensity === "focused" ? "集中広告" : "地域広告",
    poll: "世論調査",
    investigate: "不正調査",
    recover: "説明・信頼回復",
  }[request.kind];
  const area = s.config.districts.find(
    (d) => d.id === request.districtId,
  )?.label;
  const focus = request.issue
    ? {
        development: "まちづくり",
        transit: "公共交通",
        service: "生活サービス",
      }[request.issue]
    : null;
  record(
    s,
    "action",
    `${area ? area + "：" : ""}${title}${action.stage === "moving" ? "の準備・移動" : "を開始"}${focus ? "（" + focus + "重点）" : ""}`,
    c.id,
    "private",
    {
      slotId,
      action: { ...request },
    },
  );
  return null;
}
export function queueAction(
  s: MatchState,
  c: Candidate,
  slotId: SlotId,
  request: ActionRequest,
): string | null {
  const error = validateAction(s, c, slotId, request);
  if (error) return error;
  const slot = c.slots[slotId];
  if (!slot.action) return "slot_idle";
  if (slot.action.endsAt === null) return "continuous_action";
  slot.queued = { ...request };
  slot.revision++;
  return null;
}
export function stopAction(c: Candidate, slotId: SlotId) {
  const slot = c.slots[slotId];
  slot.queued = null;
  slot.revision++;
  if (slot.action?.stage === "moving") {
    slot.action.cancelOnArrival = true;
    slot.action.repeat = false;
  } else slot.action = null;
}
export function understandingEffect(credibility: number, balance: MatchState["config"]["balance"]) {
  const floor = balance.lowCredibilityUnderstandingFloor ?? 1;
  return floor + (1 - floor) * Math.max(0, Math.min(1, credibility / balance.initialCredibility));
}
export function applyContinuous(s: MatchState) {
  const b = s.config.balance;
  for (const c of s.candidates) {
    const explanationEffect = understandingEffect(c.credibility, b);
    recoverFundraising(c, b);
    c.funds += b.baseIncomePerMinute;
    const continuous = slotIds.filter(
      (id) =>
        c.slots[id].action?.stage === "working" &&
        ["outreach", "advertise"].includes(c.slots[id].action!.kind),
    );
    const charge = continuous.reduce(
      (n, id) =>
        n +
        (c.slots[id].action!.kind === "outreach"
          ? b.staffPerMinute
          : c.slots[id].action!.intensity === "focused"
            ? b.focusedAdPerMinute
            : b.adPerMinute),
      0,
    );
    if (c.funds < charge) {
      for (const id of continuous) {
        c.slots[id].action = null;
        c.slots[id].queued = null;
        c.slots[id].revision++;
      }
      record(
        s,
        "funds",
        "資金不足のため継続活動をすべて停止しました。",
        c.id,
        "private",
      );
    } else c.funds -= charge;
    for (const d of s.config.districts) {
      const contacts: Record<(typeof issues)[number], number> = {
        development: 0,
        transit: 0,
        service: 0,
      };
      for (const id of slotIds) {
        const a = c.slots[id].action;
        if (!a || a.stage !== "working" || a.districtId !== d.id || !a.issue)
          continue;
        if (a.kind === "speech") contacts[a.issue] += b.speechContact;
        else if (a.kind === "outreach") contacts[a.issue] += b.staffContact;
        else if (a.kind === "advertise")
          contacts[a.issue] +=
            a.intensity === "focused" ? b.focusedAdContact : b.adContact;
      }
      const raw = issues.reduce((n, i) => n + contacts[i], 0);
      if (!raw) continue;
      const compressed = 1 - Math.exp(-raw);
      for (const v of s.voters.filter((v) => v.districtId === d.id)) {
        v.awareness[c.id]! +=
          (1 - v.awareness[c.id]!) * b.awarenessRate * compressed;
        for (const issue of issues)
          v.understanding[c.id]![issue] +=
            ((1 - v.understanding[c.id]![issue]) *
              b.understandingRate *
              explanationEffect *
              compressed *
              contacts[issue]) /
            raw;
      }
    }
  }
}
export interface NextAction {
  candidateId: string;
  slotId: SlotId;
  request: ActionRequest;
}
export function completeActions(s: MatchState): NextAction[] {
  const next: NextAction[] = [];
  const b = s.config.balance;
  for (const c of s.candidates) {
    if (c.policyChange && c.policyChange.endsAt <= s.elapsed) {
      const policies = c.policyChange.policies;
      for (const issue of issues)
        if (policies[issue] !== c.policies[issue])
          for (const v of s.voters) v.understanding[c.id]![issue] *= 0.5;
      c.policies = { ...policies };
      c.credibility = Math.max(0, c.credibility - b.policyPenalty);
      c.policyChange = null;
      record(
        s,
        "policy",
        `公約を変更しました：${issues.map((issue) => s.config.policies.find((p) => p.id === policies[issue])!.label).join("／")}。信用が低下しています。`,
        c.id,
        "public",
        { policies },
      );
    }
    for (const slotId of slotIds) {
      const slot = c.slots[slotId],
        a = slot.action;
      if (!a || a.endsAt === null || a.endsAt > s.elapsed) continue;
      if (a.stage === "moving") {
        slot.location = slot.travelDestination ?? slot.location;
        delete slot.travelDestination;
        const queued = slot.queued;
        slot.action = null;
        slot.queued = null;
        slot.revision++;
        if (queued) next.push({ candidateId: c.id, slotId, request: queued });
        else if (!a.cancelOnArrival) {
          const request = requestOf(a);
          // Advertising has already paid its setup delay; start directly below, without preparing again.
          if (a.kind === "advertise")
            slot.action = {
              ...request,
              startedAt: s.elapsed,
              endsAt:
                a.intensity === "focused"
                  ? s.elapsed + b.focusedAdSeconds
                  : null,
              stage: "working",
            };
          else next.push({ candidateId: c.id, slotId, request });
        }
        continue;
      }
      if (a.kind === "fundraise") {
        const paid = a.payout ?? b.fundraiseIncome;
        c.funds += paid * 60;
        c.fundraiseFatigue = Math.min(
          b.fundraiseFatigueMax,
          (c.fundraiseFatigue ?? 0) + 1,
        );
        record(s, "fundraise", `資金集め完了：+${paid}`, c.id, "private", {
          payout: paid, slotId,
        });
      }
      if (a.kind === "advertise" && a.intensity === "focused")
        record(
          s,
          "action",
          "集中広告の掲載時間を終え、広告を停止しました。",
          c.id,
          "private",
        );
      if (a.kind === "recover") {
        c.credibility = Math.min(
          b.initialCredibility,
          c.credibility + b.recoverGain,
        );
        record(s, "recover", "説明・信頼回復活動が完了しました。", c.id);
      }
      if (a.kind === "poll") {
        const district = aggregateDistricts(s)[a.districtId!]!;
        const districtVoters = s.voters.filter(
          (v) => v.districtId === a.districtId,
        );
        const population = districtVoters.reduce(
          (total, voter) => total + voter.population,
          0,
        );
        const range = (v: number): [number, number] => {
          const low = Math.min(95, Math.floor((v * 100) / 5) * 5);
          return [low, low + 5];
        };
        const weights = { development: 0, transit: 0, service: 0 };
        for (const v of districtVoters) {
          const w = effectiveWeights(s, v);
          for (const issue of issues) weights[issue] += w[issue] * v.population;
        }
        const policies = s.config.policies.map((policy) => {
          const approval: [number, number, number, number, number] = [
            0, 0, 0, 0, 0,
          ];
          for (const voter of districtVoters) {
            const rating = voter.ratings[policy.id] ?? 0;
            const bucket =
              rating <= -0.5
                ? 0
                : rating < 0
                  ? 1
                  : rating === 0
                    ? 2
                    : rating < 0.5
                      ? 3
                      : 4;
            approval[bucket] += voter.population / population;
          }
          return { policyId: policy.id, approval };
        });
        c.polls.push({
          districtId: a.districtId!,
          at: s.elapsed,
          ranges: Object.fromEntries(
            Object.entries(district.support).map(([id, v]) => [id, range(v)]),
          ),
          abstention: range(district.abstention),
          concerns: [...issues].sort((a, b) => weights[b] - weights[a]),
          research: {
            issueWeights: Object.fromEntries(
              issues.map((issue) => [issue, weights[issue] / population]),
            ) as Record<(typeof issues)[number], number>,
            policies,
          },
        });
        record(s, "poll", "公約調査が完了しました。", c.id, "private", { slotId });
      }
      if (a.kind === "investigate") {
        const receiptIds = a.receiptIds ?? [];
        c.investigations.push({
          targetId: a.targetId!,
          through: a.through!,
          at: s.elapsed,
          found: receiptIds.length > 0,
        });
        if (receiptIds.length)
          c.evidence.push({
            id: `evidence-${c.id}-${c.evidence.length + 1}`,
            targetId: a.targetId!,
            through: a.through!,
            foundAt: s.elapsed,
            published: false,
            receiptIds: [...receiptIds],
          });
        record(
          s,
          "investigate",
          receiptIds.length
            ? "資金受領の証拠を発見しました。"
            : `${a.through}秒までの受領は確認されず。以後の受領については未調査です。`,
          c.id,
          "private",
          { slotId },
        );
      }
      if (a.kind === "speech")
        record(s, "complete", "街頭演説が完了しました。", c.id, "private", { slotId });
      const queued = slot.queued;
      slot.action = null;
      slot.queued = null;
      slot.revision++;
      if (queued)
        next.push({
          candidateId: c.id,
          slotId,
          request: { ...queued, repeat: false },
        });
      else if (a.repeat && (a.kind === "speech" || a.kind === "fundraise"))
        next.push({
          candidateId: c.id,
          slotId,
          request: { ...requestOf(a), repeat: true },
        });
    }
  }
  return next;
}
