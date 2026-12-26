import { mayorIssues } from "@politics/content";
import type { MayorPlayerView, MayorTask, MayorTaskKind } from "@politics/protocol";

export const workerCount = (t: MayorTask) =>
  t.normal + t.hires.reduce((n, h) => n + h.people, 0);

export function staffing(view: MayorPlayerView, elapsed: number) {
  const total = view.self.hires.reduce((n, h) =>
    h.startsAt <= elapsed && elapsed < h.endsAt ? n + h.people : n, view.catalog.workforce);
  const assigned = view.self.tasks.reduce((sum, t) => sum + workerCount(t), 0);
  return { total, assigned, free: total - assigned };
}

// Tenths of a percentage point, using only the latest published district outlook.
export function cityOutlook(view: MayorPlayerView, elapsed: number) {
  const { districts, candidates } = view;
  const population = districts.reduce((n, d) => n + d.population, 0);
  const average = (read: (d: typeof districts[number]) => number) =>
    Math.round(districts.reduce((n, d) => n + d.population * read(d), 0) / population * 1000);
  return {
    at: elapsed - elapsed % 30,
    shares: Object.fromEntries(candidates.map(c => [c.id, average(d => d.support[c.id]!)])),
    undecided: average(d => d.abstention),
  };
}

export function previewOrder(view: MayorPlayerView, kind: MayorTaskKind, district: string,
  issue: MayorTask["issue"], count: number) {
  const { catalog, self } = view;
  const city = kind === "financeInvestigate";
  const research = city || kind === "fieldInvestigate" || kind === "poll";
  const resumed = research && self.research.some(r => r.key === kind + ":" + (city ? "all" : district));
  const upfront = resumed ? 0 : kind === "poll" ? catalog.pollCost :
    research ? catalog.investigationCost : kind === "bribe" ? catalog.bribeCost : 0;
  const newAd = kind === "advertise" && !self.tasks.some(t =>
    t.kind === kind && t.districtId === district && t.issue === issue && workerCount(t) >= 5);
  const perMinute = kind === "fundraise" ? 0 :
    count * catalog.staffCost + (newAd ? catalog.adCost : 0);
  const delay = city ? 0 : kind === "advertise" ? catalog.adPreparation : catalog.movement;
  return { upfront, perMinute, delay, resumed };
}

type District = MayorPlayerView["districts"][number];
const groups = {
  age: { young: "若年層", middle: "中年層", senior: "高齢層" },
  housing: { rent: "賃貸", own: "持ち家" },
  children: { true: "子育て世帯", false: "子どもなし" },
  income: { low: "低所得層", middle: "中所得層", high: "高所得層" },
  employment: { employee: "会社員", "self-employed": "個人事業主", "part-time": "短時間・有期就労", unemployed: "求職中", student: "学生", retired: "退職者" },
};
export function demographicProfile(view: MayorPlayerView, district: District) {
  const total = view.districts.reduce((sum, d) => sum + d.population, 0);
  const breakdown = (Object.keys(groups) as (keyof typeof groups)[]).map(category =>
    Object.entries(district.composition[category]).map(([id, count]) => {
      const city = view.districts.reduce((n, d) => n + (d.composition[category][id] ?? 0), 0) / total;
      const share = count / district.population;
      const labels: Record<string, string> = groups[category];
      return { label: labels[id] ?? id, percent: Math.round(share * 100), gap: (share - city) * 100 };
    }));
  // These two disjoint groups share the factory district's employment weighting.
  const employed = (d: District) => (d.composition.employment.employee ?? 0) + (d.composition.employment["part-time"] ?? 0);
  const share = employed(district) / district.population;
  const city = view.districts.reduce((sum, d) => sum + employed(d), 0) / total;
  const employees = { label: "雇用者", percent: Math.round(share * 100), gap: (share - city) * 100 };
  const standout = [...breakdown.flat(), employees].sort((a, b) => b.gap - a.gap)[0]!;
  return { breakdown, employees, standout };
}

export function workEstimate(kind: MayorTaskKind, people: number, research?: MayorPlayerView["self"]["research"][number]) {
  const required = kind === "poll" ? 45 : kind === "bribe" ? 60 : 90;
  const minimum = kind === "poll" ? 15 : 30;
  const done = research?.progress ?? 0, seconds = research?.workingSeconds ?? 0;
  return {
    remaining: Math.max(0, minimum - seconds, Math.ceil((required - done - 1e-8) * 10 / Math.max(1, people))),
    progress: Math.min(done / required, seconds / minimum),
  };
}

export function orderDuration(view: MayorPlayerView, kind: MayorTaskKind, district: string, count: number) {
  const area = kind === "financeInvestigate" ? null : district;
  const existing = kind === "bribe" ? undefined : view.self.tasks.find(t => t.kind === kind && t.districtId === area);
  const research = view.self.research.find(r => r.key === kind + ":" + (area ?? "all"));
  const people = count + (existing ? workerCount(existing) : 0);
  return { people, seconds: workEstimate(kind, people, research).remaining };
}

// Compare steady assignments over 60 active ticks. No resident data or inferred live support.
export function contactPreview(view: MayorPlayerView, district: string, issue: MayorTask["issue"],
  kind: "outreach" | "advertise" | "fundraise" | "speech" | "candidateFunds", count: number) {
  const tasks = view.self.tasks.filter(t => t.districtId === district);
  const reach = (n: number) => 1.8 * n / (100 + n);
  const candidate = view.self.action?.districtId === district ? view.self.action : null;
  const staff = (type: MayorTaskKind, topic?: MayorTask["issue"]) =>
    tasks.reduce((n, t) => n + (t.kind === type && (!topic || t.issue === topic) ? workerCount(t) : 0), 0);
  const project = (added: boolean) => {
    const replaces = added && (kind === "speech" || kind === "candidateFunds");
    const speech = replaces ? (kind === "speech" ? issue : null) : candidate?.kind === "speech" ? candidate.issue : null;
    const fundraising = replaces ? kind === "candidateFunds" : candidate?.kind === "fundraise";
    const donors = reach(staff("fundraise") + (added && kind === "fundraise" ? count : 0)) + (fundraising ? .6 : 0);
    let raw = 0, topic = 0;
    for (const id of mayorIssues) {
      const extra = added && issue === id;
      const workers = staff("outreach", id) + (extra && kind === "outreach" ? count : 0);
      const ad = tasks.some(t => t.kind === "advertise" && t.issue === id && workerCount(t) >= 5) || (extra && kind === "advertise");
      const strength = reach(workers) + (ad ? .6 : 0) + (speech === id ? 1 : 0);
      if (issue === id) topic = strength;
      raw += strength;
    }
    const contact = 1 - Math.exp(-raw);
    const credibility = .75 + .25 * Math.min(1, view.self.credibility / 60);
    const perMinute = (rate: number) => 1 - (1 - rate * contact) ** 60;
    return {
      awareness: perMinute(view.catalog.awarenessRate),
      understanding: raw ? perMinute(view.catalog.understandingRate * credibility * topic / raw) : 0,
      fundraising: 1 - Math.exp(-donors),
    };
  };
  return { before: project(false), after: project(true) };
}

type ResourceSnapshot = { elapsed: number; funds: number; credibility: number };

export function resourceChanges(previous: ResourceSnapshot, next: ResourceSnapshot) {
  // Ignore discontinuities such as reconnects instead of treating them as a single transaction.
  const gap = next.elapsed - previous.elapsed;
  if (gap < 0 || gap > 2) return [];
  const funds = (Math.round(next.funds * 10) - Math.round(previous.funds * 10)) / 10;
  const credit = next.credibility - previous.credibility;
  return [
    { name: "資金", delta: funds, unit: "pt" },
    { name: "信用", delta: credit, unit: "" },
  ].filter(({ delta }) => Math.abs(delta) >= 5);
}
