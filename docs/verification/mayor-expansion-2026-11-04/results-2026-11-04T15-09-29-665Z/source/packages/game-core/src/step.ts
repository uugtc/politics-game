import { cityHeadlines, cityNewsInterval } from "@politics/content";
import type {
  MatchState,
  AppliedInput,
  StepResult,
  Candidate,
} from "./types.js";
import type { Receipt } from "@politics/protocol";
import {
  cloneState,
  updateSupportInPlace,
  aggregateDistricts,
  targetSupport,
  snapshotOutlook,
} from "./support.js";
import {
  applyContinuous,
  completeActions,
  startAction,
  queueAction,
  stopAction,
  validPolicies,
  type ReceiptSnapshot,
} from "./actions.js";
import { acceptFunding, processFunding } from "./funding.js";
import { publishEvidence } from "./evidence.js";
import { tally } from "./tally.js";
import { record } from "./events.js";
import { stepMayor } from "./mayor/engine.js";
export function invalidateMatch(
  state: MatchState,
  message: string,
): MatchState {
  const s = cloneState(state);
  s.phase = "finished";
  s.result = {
    reason: "invalid",
    winners: [],
    votes: {},
    districts: {},
    abstention: 0,
    message,
  };
  record(s, "invalid", message);
  return s;
}
function defeat(
  s: MatchState,
  c: Candidate,
  reason: "disconnect" | "surrender",
) {
  s.result = {
    reason,
    winners: s.candidates
      .filter((other) => other.id !== c.id)
      .map((c) => c.id)
      .sort(),
    votes: {},
    districts: {},
    abstention: 0,
    message:
      reason === "disconnect"
        ? "連続90秒の切断により対戦が終了しました。"
        : "降参により対戦が終了しました。",
  };
  s.phase = "finished";
  record(s, reason, s.result.message, c.id);
}
export function disconnected(s: MatchState, now: number) {
  const expired = s.candidates.find(
    (c) =>
      c.disconnectedAt !== null &&
      now - c.disconnectedAt >= s.config.balance.disconnectSeconds,
  );
  if (!expired) return;
  if (s.candidates.every((c) => c.disconnectedAt !== null)) {
    s.phase = "finished";
    s.result = {
      reason: "invalid",
      winners: [],
      votes: {},
      districts: {},
      abstention: 0,
      message: "両陣営の切断により無効試合です。",
    };
    record(s, "invalid", s.result.message);
  } else defeat(s, expired, "disconnect");
}
export function applyLegacyInput(
  s: MatchState,
  input: AppliedInput,
  snapshot: ReceiptSnapshot,
): string | null {
  const c = s.candidates.find((c) => c.id === input.candidateId);
  if (!c) return "invalid_candidate";
  const command = input.command;
  if (command.type === "connection") {
    c.disconnectedAt = command.connected
      ? null
      : (c.disconnectedAt ??
        (s.phase === "preparation" ? s.preparationElapsed : s.elapsed));
    return null;
  }
  if (c.disconnectedAt !== null) return "disconnected";
  if (command.type === "surrender") {
    defeat(s, c, "surrender");
    return null;
  }
  if (s.phase === "preparation") {
    if (command.type === "selectPolicies") {
      if (c.ready) return "already_ready";
      if (!validPolicies(s, command.policies)) return "invalid_policies";
      c.policies = { ...command.policies };
      c.focus = command.focus;
      return null;
    }
    if (command.type === "ready") {
      c.ready = true;
      return null;
    }
    return "not_started";
  }
  if (command.type === "selectPolicies" || command.type === "ready")
    return "already_started";
  if (
    "slot" in command &&
    input.expectedSlotRevision !== undefined &&
    c.slots[command.slot].revision !== input.expectedSlotRevision
  )
    return "stale_slot";
  switch (command.type) {
    case "startAction":
      return startAction(s, c, command.slot, command.action, snapshot);
    case "queueAction":
      return queueAction(s, c, command.slot, command.action);
    case "cancelQueue":
      c.slots[command.slot].queued = null;
      c.slots[command.slot].revision++;
      return null;
    case "stopAction":
      stopAction(c, command.slot);
      return null;
    case "changePolicies":
      if (c.policyChange) return "policy_change_pending";
      if (!validPolicies(s, command.policies)) return "invalid_policies";
      if (
        Object.keys(c.policies).every(
          (issue) =>
            c.policies[issue as keyof typeof c.policies] ===
            command.policies[issue as keyof typeof c.policies],
        )
      )
        return "unchanged_policies";
      c.policyChange = {
        policies: { ...command.policies },
        endsAt: s.elapsed + s.config.balance.policyChangeSeconds,
      };
      return null;
    case "acceptFunding":
      return acceptFunding(s, c, command.organizationId);
    case "publish":
      return publishEvidence(s, c, command.evidenceId);
  }
  return "unsupported_command";
}
export function step(state: MatchState, inputs: AppliedInput[]): StepResult {
  if (state.mayor) return stepMayor(state, inputs);
  const s = cloneState(state),
    eventStart = s.events.length,
    results: Receipt[] = [];
  // One receipt per input, in exact order, including internal connection events.
  const rejectAll = (code: string) => {
    for (const input of inputs)
      results.push({
        commandId: input.commandId,
        status: "rejected",
        code,
        appliedAt: s.elapsed,
      });
  };
  if (s.phase === "finished") {
    rejectAll("match_finished");
    return { state: s, results, events: [] };
  }
  if (s.phase === "preparation") s.preparationElapsed++;
  else {
    applyContinuous(s);
    updateSupportInPlace(s);
    s.elapsed++;
    const next = completeActions(s);
    const available = s.config.news.filter((n) => n.at <= s.elapsed);
    if (s.newsId === null && available.length) {
      const chosen =
        s.config.scenarioId === "employment"
          ? available[0]!
          : available[(s.seed >>> 0) % available.length]!;
      s.newsId = chosen.id;
      record(s, "news", chosen.label);
    }
    const news = s.config.news.find((n) => n.id === s.newsId);
    if (news)
      s.newsProgress = Math.min(
        1,
        Math.max(0, (s.elapsed - news.at) / news.duration),
      );
    if (["1.2.0", "1.3.0"].includes(s.config.rulesVersion) && s.elapsed < s.config.balance.campaignSeconds && s.elapsed % cityNewsInterval === 0) {
      const index = (Math.floor(s.elapsed / cityNewsInterval) - 1 + (s.seed >>> 0)) % cityHeadlines.length;
      record(s, "city-news", cityHeadlines[index]!);
    }
    if (s.elapsed < s.config.balance.campaignSeconds)
      for (const item of s.config.transientNews ?? []) if (item.at === s.elapsed)
        record(s, `news-${item.tier}`, `${item.label}。${item.description}`);
    processFunding(s);
    if (s.elapsed >= s.config.balance.campaignSeconds) {
      s.result = tally(s);
      s.phase = "finished";
      record(s, "vote", "投票を締め切り、得票を確定しました。");
      rejectAll("match_finished");
      return { state: s, results, events: s.events.slice(eventStart) };
    }
    disconnected(s, s.elapsed);
    if (s.result !== null) {
      rejectAll("match_finished");
      return { state: s, results, events: s.events.slice(eventStart) };
    }
    // Completed work may repeat only while the election remains open.
    const snap = Object.fromEntries(
      s.candidates.map((c) => [c.id, c.receipts.map((r) => r.id)]),
    );
    for (const item of next) {
      const candidate = s.candidates.find((c) => c.id === item.candidateId)!;
      const error = startAction(s, candidate, item.slotId, item.request, snap);
      if (error)
        record(
          s,
          "stopped",
          "予約・反復した活動を開始できませんでした。",
          candidate.id,
          "private",
        );
    }
  }
  const now = s.phase === "preparation" ? s.preparationElapsed : s.elapsed;
  if (s.phase === "preparation") {
    disconnected(s, now);
  }
  const snapshot = Object.fromEntries(
    s.candidates.map((c) => [c.id, c.receipts.map((r) => r.id)]),
  );
  for (const input of inputs) {
    const error =
      s.result !== null
        ? "match_finished"
        : input.applyAt !== now
          ? "wrong_boundary"
      : applyLegacyInput(s, input, snapshot);
    results.push({
      commandId: input.commandId,
      status: error ? "rejected" : "applied",
      appliedAt: now,
      ...(error ? { code: error } : {}),
    });
  }
  if (
    s.phase === "preparation" &&
    (s.candidates.every((c) => c.ready) ||
      s.preparationElapsed >= s.config.balance.preparationSeconds)
  ) {
    for (const c of s.candidates) {
      if (!c.ready) c.policies = { ...s.config.defaultPolicies };
      if (c.disconnectedAt !== null) c.disconnectedAt -= s.preparationElapsed;
    }
    s.phase = "campaign";
    s.elapsed = 0;
    for (const v of s.voters) Object.assign(v, targetSupport(s, v));
    s.outlook = snapshotOutlook(s);
    record(s, "start", "公約が同時公開されました。選挙活動を開始します。");
  }
  if (
    s.phase === "campaign" &&
    s.elapsed % s.config.balance.outlookInterval === 0
  )
    s.outlook = snapshotOutlook(s);
  return { state: s, results, events: s.events.slice(eventStart) };
}
