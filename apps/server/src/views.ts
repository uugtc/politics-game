import type { GameConfig } from "@politics/content";
import { buildMayorView } from "./mayor-view.js";
import type {
  MatchState,
  Candidate,
  Slot,
  Action,
  InternalEvent,
} from "@politics/game-core";
import {
  newsEffects,
  understandingEffect,
  projectedChainPayout,
  projectedStartPayout,
} from "@politics/game-core";
import type {
  PublicCatalog,
  PlayerView,
  TimelineEntry,
  Policies,
  ActionRequest,
  PollView,
  EvidenceView,
  ContractView,
  ElectionResult,
} from "@politics/protocol";
export const scenarioLabels: Record<string, [string, string]> = {
  employment: ["雇用と街づくり", "駅前の雇用と地域の暮らしが争点です。"],
  traffic: ["交通と通勤", "路線と通勤の課題が争点です。"],
  services: ["子育てと地域ケア", "生活支援の選択が争点です。"],
};
const policies = (p: Policies): Policies => ({
  development: p.development,
  transit: p.transit,
  service: p.service,
});
const event = (e: TimelineEntry, includePrivate = false): TimelineEntry => ({
  at: e.at,
  kind: e.kind,
  message: e.message,
  ...(e.candidateId ? { candidateId: e.candidateId } : {}),
  ...(e.kind === "policy" && e.details?.policies
    ? { details: { policies: policies(e.details.policies) } }
    : includePrivate && (e.details?.action || e.details?.payout !== undefined || e.details?.slotId)
      ? {
          details: {
            ...(e.details.action ? { action: request(e.details.action) } : {}),
            ...(e.details.slotId ? { slotId: e.details.slotId } : {}),
            ...(e.details.payout !== undefined
              ? { payout: e.details.payout }
              : {}),
          },
        }
      : {}),
});
const request = (a: ActionRequest): ActionRequest => ({
  kind: a.kind,
  ...(a.districtId ? { districtId: a.districtId } : {}),
  ...(a.issue ? { issue: a.issue } : {}),
  ...(a.targetId ? { targetId: a.targetId } : {}),
  ...(a.repeat !== undefined ? { repeat: a.repeat } : {}),
  ...(a.intensity ? { intensity: a.intensity } : {}),
});
const action = (a: Action | null) =>
  a
    ? {
        ...request(a),
        startedAt: a.startedAt,
        endsAt: a.endsAt,
        stage: a.stage,
        ...(a.payout !== undefined ? { payout: a.payout } : {}),
      }
    : null;
const slot = (s: Slot) => ({
  revision: s.revision,
  location: s.location,
  action: action(s.action),
  queued: s.queued ? request(s.queued) : null,
});
const contract = (c: ContractView | null): ContractView | null =>
  c
    ? {
        organizationId: c.organizationId,
        acceptedAt: c.acceptedAt,
        payments: c.payments,
        stopped: c.stopped,
        exposed: c.exposed,
      }
    : null;
const evidence = (e: EvidenceView): EvidenceView => ({
  id: e.id,
  targetId: e.targetId,
  through: e.through,
  foundAt: e.foundAt,
  published: e.published,
  receiptIds: [...e.receiptIds],
});
const receipt = (r: { id: string; at: number; amount: number }) => ({
  id: r.id,
  at: r.at,
  amount: r.amount,
});
const poll = (p: PollView): PollView => ({
  districtId: p.districtId,
  at: p.at,
  ranges: Object.fromEntries(
    Object.entries(p.ranges).map(([id, r]) => [id, [r[0], r[1]]]),
  ),
  abstention: [p.abstention[0], p.abstention[1]],
  concerns: [...p.concerns],
  ...(p.research
    ? {
        research: {
          issueWeights: {
            development: p.research.issueWeights.development,
            transit: p.research.issueWeights.transit,
            service: p.research.issueWeights.service,
          },
          policies: p.research.policies.map((policy) => ({
            policyId: policy.policyId,
            approval: [
              policy.approval[0],
              policy.approval[1],
              policy.approval[2],
              policy.approval[3],
              policy.approval[4],
            ],
          })),
        },
      }
    : {}),
});
const result = (r: ElectionResult | null): ElectionResult | null =>
  r
    ? {
        reason: r.reason,
        winners: [...r.winners],
        votes: { ...r.votes },
        districts: Object.fromEntries(
          Object.entries(r.districts).map(([id, v]) => [id, { ...v }]),
        ),
        abstention: r.abstention,
        message: r.message,
      }
    : null;
export function publicCatalog(c: GameConfig): PublicCatalog {
  const b = c.balance;
  const label = scenarioLabels[c.scenarioId] ?? [c.scenarioId, ""];
  return {
    cityName: c.cityName,
    scenarioId: c.scenarioId,
    scenarioLabel: label[0]!,
    scenarioDescription: label[1]!,
    districts: c.districts.map((d) => ({
      id: d.id,
      label: d.label,
      description: d.description,
      populationShare: d.populationShare,
      groups: d.groups.map((g) => ({ label: g.label })),
    })),
    policies: c.policies.map((p) => ({
      id: p.id,
      issue: p.issue,
      label: p.label,
      description: p.description,
      cost: p.cost,
    })),
    organizations: c.organizations.map((o) => ({
      id: o.id,
      label: o.label,
      policyId: o.policyId,
    })),
    budget: c.budget,
    defaultPolicies: policies(c.defaultPolicies),
    timings: {
      preparation: b.preparationSeconds,
      campaign: b.campaignSeconds,
      movement: b.movementSeconds,
      speech: b.speechSeconds,
      fundraise: b.fundraiseSeconds,
      poll: b.pollSeconds,
      investigate: b.investigateSeconds,
      recover: b.recoverSeconds,
      policyChange: b.policyChangeSeconds,
      adPrepare: b.adPrepareSeconds,
      focusedAd: b.focusedAdSeconds,
    },
    costs: {
      speech: b.speechCost,
      poll: b.pollCost,
      investigate: b.investigateCost,
      recover: b.recoverCost,
      staffPerMinute: b.staffPerMinute,
      adPerMinute: b.adPerMinute,
      adContact: b.adContact,
      focusedAdPerMinute: b.focusedAdPerMinute,
      focusedAdContact: b.focusedAdContact,
      fundraiseIncome: b.fundraiseIncome,
      fundraiseStep: b.fundraiseFatigueStep,
      fundraiseFloor:
        b.fundraiseIncome - b.fundraiseFatigueMax * b.fundraiseFatigueStep,
      fundraiseRecoverSeconds: b.fundraiseRecoverSeconds,
      incomePerMinute: b.baseIncomePerMinute,
    },
    funding: {
      open: b.fundingOpen,
      close: b.fundingClose,
      amount: b.fundingAmount,
      interval: b.fundingInterval,
      payments: b.fundingPayments,
    },
  };
}
export interface ViewContext {
  matchId: string;
  candidateId: string;
  connectionEpoch: number;
  waiting?: boolean;
  connected?: Set<string>;
  bots?: Set<string>;
  recruitRemaining?: number;
  persistence: PlayerView["persistence"];
}
export function buildPlayerView(s: MatchState, ctx: ViewContext): PlayerView {
  const self = s.candidates.find((c) => c.id === ctx.candidateId);
  if (!self) throw Error("FORBIDDEN");
  const finished = s.phase === "finished";
  const visibleSpeech = (c: Candidate) => {
    const a = c.slots.candidate.action;
    return a?.kind === "speech" && a.stage === "working" && a.districtId && a.issue
      ? { districtId: a.districtId, issue: a.issue }
      : null;
  };
  const visibleAd = (c: Candidate) => {
    const a = c.slots.advertising.action;
    return a?.kind === "advertise" &&
      a.stage === "working" &&
      a.districtId &&
      a.issue
      ? {
          districtId: a.districtId,
          issue: a.issue,
          intensity:
            a.intensity === "focused"
              ? ("focused" as const)
              : ("standard" as const),
        }
      : null;
  };
  const raised = (c: Candidate) =>
    s.events
      .filter((e) => e.candidateId === c.id && e.kind === "fundraise")
      .reduce(
        (n, e) =>
          n +
          (typeof e.details?.payout === "number"
            ? e.details.payout
            : s.config.balance.fundraiseIncome),
        0,
      );
  const fundraise = self.slots.candidate.action;
  const fatigue = self.fundraiseFatigue ?? 0;
  return {
    ...(s.mayor ? { mayor: buildMayorView(s, self.id) } : {}),
    protocolVersion: 1,
    matchId: ctx.matchId,
    candidateId: self.id,
    phase: ctx.waiting ? "waiting" : s.phase,
    elapsed: s.elapsed,
    preparationRemaining: Math.max(
      0,
      s.config.balance.preparationSeconds - s.preparationElapsed,
    ),
    remaining: Math.max(0, s.config.balance.campaignSeconds - s.elapsed),
    ...(ctx.recruitRemaining !== undefined
      ? { recruitRemaining: ctx.recruitRemaining }
      : {}),
    connectionEpoch: ctx.connectionEpoch,
    catalog: publicCatalog(s.config),
    candidates: s.candidates.map((c) => ({
      id: c.id,
      name: c.name,
      ready: c.ready,
      connected: ctx.connected
        ? ctx.connected.has(c.id)
        : c.disconnectedAt === null,
      bot: ctx.bots?.has(c.id) ?? false,
      policies:
        c.id === self.id || s.phase !== "preparation"
          ? policies(c.policies)
          : null,
      credibility:
        c.credibility >= 50 ? "安定" : c.credibility >= 25 ? "揺らぎ" : "深刻",
      speech: visibleSpeech(c),
      advertising: visibleAd(c),
    })),
    outlook: {
      at: s.outlook.at,
      districts: s.config.districts.map((d) => {
        const o = s.outlook.districts[d.id];
        const mine = o?.support[self.id] ?? 0;
        const opponent = Math.max(
          0,
          ...s.candidates
            .filter((c) => c.id !== self.id)
            .map((c) => o?.support[c.id] ?? 0),
        );
        return {
          id: d.id,
          status:
            Math.abs(mine - opponent) < 0.05
              ? "接戦"
              : mine > opponent
                ? "自分優勢"
                : "相手優勢",
          abstention:
            (o?.abstention ?? 0) > 0.4
              ? "多い"
              : (o?.abstention ?? 0) > 0.2
                ? "中程度"
                : "少ない",
          explanations: [
            ...(s.outlook.explanations?.[self.id]?.[d.id] ?? [
              "公開情勢は30秒ごとに更新されます。",
            ]),
          ],
          support: Object.fromEntries(
            s.candidates.map((c) => [c.id, o?.support[c.id] ?? 0]),
          ),
          abstentionShare: o?.abstention ?? 0,
        };
      }),
    },
    self: {
      funds: self.funds / 60,
      credibility: self.credibility,
      understandingEffect: understandingEffect(self.credibility, s.config.balance),
      policies: policies(self.policies),
      focus: self.focus,
      slots: {
        candidate: slot(self.slots.candidate),
        staff1: slot(self.slots.staff1),
        staff2: slot(self.slots.staff2),
        advertising: slot(self.slots.advertising),
      },
      policyChange: self.policyChange
        ? {
            policies: policies(self.policyChange.policies),
            endsAt: self.policyChange.endsAt,
          }
        : null,
      polls: self.polls.map(poll),
      evidence: self.evidence.map(evidence),
      investigations: self.investigations.map((i) => ({
        targetId: i.targetId,
        through: i.through,
        at: i.at,
        found: i.found,
      })),
      contract: contract(self.contract),
      receipts: self.receipts.map(receipt),
      notifications: self.notifications.map((e) => event(e, true)),
      fundraising: {
        nextIncome: projectedStartPayout(self, s.config.balance),
        chainIncome:
          fundraise?.kind === "fundraise" && fundraise.endsAt !== null
            ? projectedChainPayout(
                self,
                s.config.balance,
                fundraise.endsAt,
                s.elapsed,
              )
            : null,
        lockedIncome: fundraise?.kind === "fundraise" ? (fundraise.payout ?? null) : null,
        fatigue,
        recoverSecondsRemaining:
          fatigue > 0
            ? Math.max(
                0,
                s.config.balance.fundraiseRecoverSeconds -
                  (self.fundraiseRecoverProgress ?? 0),
              )
            : 0,
        fullIncome: s.config.balance.fundraiseIncome,
        floorIncome:
          s.config.balance.fundraiseIncome -
          s.config.balance.fundraiseFatigueMax *
            s.config.balance.fundraiseFatigueStep,
        step: s.config.balance.fundraiseFatigueStep,
        recoverSeconds: s.config.balance.fundraiseRecoverSeconds,
      },
    },
    news: newsEffects(s),
    timeline: s.events
      .filter((e) => e.visibility === "public")
      .map((e) => event(e)),
    result: result(s.result),
    review: finished
      ? s.candidates.map((c) => ({
          candidateId: c.id,
          resources: {
            finalFunds: c.funds / 60,
            finalCredibility: c.credibility,
            totalFunding: c.receipts.reduce((n, r) => n + r.amount, 0),
            totalFundraising: raised(c),
            totalSpent: Math.max(
              0,
              s.config.balance.initialFunds +
                (s.elapsed * s.config.balance.baseIncomePerMinute) / 60 +
                c.receipts.reduce((n, r) => n + r.amount, 0) +
                raised(c) -
                c.funds / 60,
            ),
          },
          events: s.events
            .filter((e) => e.candidateId === c.id)
            .map((e) => event(e, true)),
          contract: contract(c.contract),
          receipts: c.receipts.map(receipt),
          evidence: c.evidence.map(evidence),
        }))
      : null,
    persistence: ctx.persistence,
  };
}
