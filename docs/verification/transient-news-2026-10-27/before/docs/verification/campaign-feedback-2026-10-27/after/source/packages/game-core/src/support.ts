import type { MatchState, VoterState, Issue } from "./types.js";
export const issues: Issue[] = ["development", "transit", "service"];
export function cloneState(state: MatchState): MatchState {
  // Immutable snapshots, with immutable content shared rather than copied every second.
  const { config, ...dynamic } = state;
  return { ...structuredClone(dynamic), config };
}
export function effectiveWeights(
  state: MatchState,
  v: VoterState,
): Record<Issue, number> {
  const w = { ...v.weights };
  const news = state.config.news.find((n) => n.id === state.newsId);
  if (news) w[news.issue] += news.weightBoost * state.newsProgress;
  const total = issues.reduce((a, i) => a + w[i], 0);
  for (const i of issues) w[i] /= total;
  return w;
}
export function targetSupport(state: MatchState, v: VoterState) {
  const b = state.config.balance,
    w = effectiveWeights(state, v);
  const scores: Record<string, number> = {};
  // Sorting makes floating-point summation independent of candidate insertion order.
  const candidates = [...state.candidates].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  for (const c of candidates) {
    let score = 0;
    for (const i of issues)
      score +=
        w[i] *
        (v.ratings[c.policies[i]] ?? 0) *
        (b.policyBaseline + b.policyUnderstanding * v.understanding[c.id]![i]);
    score +=
      b.awarenessWeight * v.awareness[c.id]! +
      b.credibilityWeight * (c.credibility / 100 - b.initialCredibility / 100);
    scores[c.id] = score / b.temperature;
  }
  const max = Math.max(0, ...Object.values(scores));
  let total = Math.exp(-max);
  const support: Record<string, number> = {};
  for (const c of candidates) {
    support[c.id] = Math.exp(scores[c.id]! - max);
    total += support[c.id]!;
  }
  for (const c of candidates) support[c.id]! /= total;
  return { support, abstention: Math.exp(-max) / total };
}
export function updateSupportInPlace(state: MatchState) {
  const alpha = 1 - Math.exp(-1 / state.config.balance.supportTimeConstant);
  for (const v of state.voters) {
    const target = targetSupport(state, v);
    for (const c of state.candidates)
      v.support[c.id]! += (target.support[c.id]! - v.support[c.id]!) * alpha;
    v.abstention += (target.abstention - v.abstention) * alpha;
  }
}
export function updateSupport(state: MatchState, _seconds: 1): MatchState {
  const next = cloneState(state);
  updateSupportInPlace(next);
  return next;
}
export function aggregateDistricts(state: MatchState) {
  const districts: MatchState["outlook"]["districts"] = {};
  for (const district of state.config.districts) {
    const voters = state.voters.filter((v) => v.districtId === district.id),
      population = voters.reduce((a, v) => a + v.population, 0);
    const support: Record<string, number> = {};
    for (const c of state.candidates)
      support[c.id] =
        voters.reduce((a, v) => a + v.population * v.support[c.id]!, 0) /
        population;
    districts[district.id] = {
      support,
      abstention:
        voters.reduce((a, v) => a + v.population * v.abstention, 0) /
        population,
    };
  }
  return districts;
}

/** Explanations are sampled with the 30s outlook, using own preferences and public causes only. */
export function snapshotOutlook(state: MatchState): MatchState["outlook"] {
  const labels: Record<Issue, string> = {
    development: "まちづくり",
    transit: "公共交通",
    service: "生活サービス",
  };
  const explanations: Record<string, Record<string, string[]>> = {};
  for (const c of state.candidates) {
    const districts: Record<string, string[]> = {};
    for (const d of state.config.districts) {
      const voters = state.voters.filter((v) => v.districtId === d.id),
        population = voters.reduce((n, v) => n + v.population, 0);
      const scores = issues
        .map((issue) => ({
          issue,
          value:
            voters.reduce(
              (n, v) =>
                n +
                v.population *
                  effectiveWeights(state, v)[issue] *
                  (v.ratings[c.policies[issue]] ?? 0),
              0,
            ) / population,
        }))
        .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
      const strongest = scores[0]!;
      const causes = [
        `${labels[strongest.issue]}政策との相性：${strongest.value >= 0 ? "支持につながる層があります。" : "反対する層があり、説明が広がるほど不支持にもつながります。"}`,
      ];
      const awareness =
        voters.reduce((n, v) => n + v.population * v.awareness[c.id]!, 0) /
        population;
      causes.push(
        awareness < 0.4
          ? "候補者の認知がまだ低く、活動で知ってもらう余地があります。"
          : "地域の活動で候補者の認知が広がっています。",
      );
      if (c.credibility < state.config.balance.initialCredibility)
        causes.push(
          "公開された公約変更や発覚による信用の低下が、支持に影響しています。",
        );
      if (
        state.events.some(
          (e) =>
            e.visibility === "public" &&
            e.candidateId === c.id &&
            e.kind === "policy" &&
            state.elapsed - e.at < 180,
        )
      )
        causes.push("公約変更後、新しい政策への理解を広げ直す必要があります。");
      const news = state.config.news.find((n) => n.id === state.newsId);
      if (news)
        causes.push(
          `共通ニュースで${labels[news.issue]}への関心が高まっています。`,
        );
      districts[d.id] = causes;
    }
    explanations[c.id] = districts;
  }
  return {
    at: state.elapsed,
    districts: aggregateDistricts(state),
    explanations,
  };
}
