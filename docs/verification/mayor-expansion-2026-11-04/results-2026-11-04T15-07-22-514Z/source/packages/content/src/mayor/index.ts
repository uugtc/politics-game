import { scenarios } from "../scenarios.js";
import type { GameConfig } from "../types.js";
import { mayorIssues, type MayorConfig, type MayorIssue, type MayorOrganization, type MayorPolicy, type MayorResident } from "./types.js";
export * from "./types.js";
const rows: [MayorIssue, string, string, string, number][] = [
  ["development", "large", "駅前の大規模再開発", "雇用と商業への期待。移転や家賃上昇が懸念されます。", 3],
  ["development", "phased", "商店街の段階改修", "地元の商売と生活環境を支えます。成長効果は穏やかです。", 2],
  ["development", "repair", "既存市街の修繕優先", "暮らしを維持し、新規の開発を抑えます。", 1],
  ["employment", "attract", "企業・物流拠点を誘致", "新たな雇用を期待できますが、騒音や混雑への懸念があります。", 3],
  ["employment", "local", "地元中小企業・商店を支援", "地域の仕事を支えます。大規模な新規投資は見込みにくくなります。", 2],
  ["employment", "training", "職業訓練・就職支援", "就職や転職を支援します。効果が出るまで時間がかかります。", 1],
  ["transit", "expand", "郊外バスを増便", "通勤・通学や通院を支えます。継続費用が必要です。", 2],
  ["transit", "consolidate", "幹線へ路線を集約", "主要路線を効率化します。周辺地区の乗換負担が増えます。", 1],
  ["transit", "demand", "予約型の小型乗合交通", "買物・通院を支えます。予約が必要で大量輸送には不向きです。", 1],
  ["housing", "rent", "低所得世帯の家賃補助", "対象の借家世帯の負担を軽くします。継続財源が必要です。", 2],
  ["housing", "public", "市営住宅を整備・改修", "住まいの安定を支えます。整備費用と対象範囲の制約があります。", 3],
  ["housing", "build", "民間住宅の建設促進", "住宅供給を増やします。周辺の景観や混雑が懸念されます。", 1],
  ["education", "childcare", "保育枠・学童の拡充", "働く子育て世帯を支えます。施設と人材への支出が必要です。", 2],
  ["education", "meals", "学校給食の無償化", "学齢期の子どもがいる家庭を支えます。継続費用がかかります。", 2],
  ["education", "learning", "少人数学級・学習支援", "教育環境を改善します。生活費への直接効果は小さめです。", 2],
  ["health", "clinic", "地域診療・通院支援", "身近な医療と移動を支えます。地域によって必要性が異なります。", 2],
  ["health", "home", "在宅介護・家族介護者支援", "介護と仕事の両立を支えます。施設入所とは異なる支援です。", 2],
  ["health", "facility", "介護施設の受け入れ拡充", "入所待ちに応えます。整備と人材確保の費用が大きくなります。", 3],
  ["environment", "river", "河川・排水設備の改修", "浸水への備えを強化します。大型の予算が必要です。", 3],
  ["environment", "shelter", "避難所・住宅耐震化支援", "災害への備えを広げます。ほかの防災投資との配分が課題です。", 2],
  ["environment", "clean", "工場の環境対策を強化", "住環境を守ります。事業負担や雇用への影響が懸念されます。", 2],
  ["safety", "patrol", "見回り・街灯を整備", "生活道路の安心を支えます。継続費用がかかります。", 1],
  ["safety", "camera", "監視カメラを増設", "防犯を強化します。プライバシーへの懸念があります。", 1],
  ["safety", "night", "深夜営業・繁華街の規制強化", "騒音を抑えます。店舗や夜間就労者の負担になります。", 1],
  ["tax", "household", "住民の負担を軽減", "家計の負担を減らし、使える政策予算は減ります。", 2],
  ["tax", "business", "企業の負担を軽減", "事業と投資を支え、使える政策予算は減ります。", 2],
  ["tax", "raise", "負担増でサービス財源を確保", "政策予算を3点増やします。負担増への反発があります。", -3],
];
const conflicts = [
  ["development.large", "development.phased", "development.repair"],
  ["transit.expand", "transit.consolidate"], ["tax.raise", "tax.household"], ["tax.raise", "tax.business"],
];
export const mayorPolicies: MayorPolicy[] = rows.map(([issue, key, label, description, cost]) => {
  const id = `${issue}.${key}`;
  return { id, issue, label, description, cost, conflicts: [...new Set(conflicts.filter(set => set.includes(id)).flat().filter(other => other !== id))] };
});
export function validateMayorPledges(config: Pick<MayorConfig, "policies" | "budget">, ids: readonly string[]) {
  const selected = config.policies.filter(p => ids.includes(p.id));
  const available = config.budget + selected.reduce((n, p) => n + Math.max(0, -p.cost), 0);
  const spent = selected.reduce((n, p) => n + Math.max(0, p.cost), 0);
  const valid = new Set(ids).size === ids.length && selected.length === ids.length && spent <= available && !selected.some(p => p.conflicts.some(id => ids.includes(id)));
  return { valid, spent, available };
}
export function countMayorPledgeSets(config: Pick<MayorConfig, "policies" | "budget">): number {
  // Current conflicts are within issues. Fail explicitly if future content changes that assumption.
  if (config.policies.some(p => p.conflicts.some(id => config.policies.some(other => other.id === id && other.issue !== p.issue)))) throw Error("Cross-issue conflicts need a new counting algorithm");
  let dp = new Map<number, number>([[0, 1]]);
  for (const issue of mayorIssues) {
    const policies = config.policies.filter(p => p.issue === issue), options: number[] = [];
    for (let mask = 0; mask < 2 ** policies.length; mask++) {
      const selected = policies.filter((_, i) => (mask & 2 ** i) !== 0);
      if (!selected.some(p => p.conflicts.some(id => selected.some(p => p.id === id)))) options.push(selected.reduce((n, p) => n + p.cost, 0));
    }
    const next = new Map<number, number>();
    for (const [cost, count] of dp) for (const add of options) next.set(cost + add, (next.get(cost + add) ?? 0) + count);
    dp = next;
  }
  return [...dp].filter(([cost]) => cost <= config.budget).reduce((n, [, count]) => n + count, 0);
}
const bounded = (n: number) => Math.max(-1, Math.min(1, n));
export function mayorPolicyRating(config: MayorConfig, voter: MayorResident, ids: readonly string[], issue: MayorIssue) {
  const effects = config.policies.filter(p => p.issue === issue && ids.includes(p.id)).map(p => voter.ratings[p.id] ?? 0);
  // Shared baseline, bounded benefits and costs: extra pledges alone give no bonus.
  const positive = effects.filter(n => n > 0).reduce((n, v) => n + v, 0);
  const negative = effects.filter(n => n < 0).reduce((n, v) => n + v, 0);
  return bounded(voter.baseline[issue] + (1 - Math.exp(-positive)) + negative);
}
const districtIds = ["station-oldtown", "factory-riverside", "suburban", "hillside"];
export const mayorOrganizations: MayorOrganization[] = [
  { id: "builders", label: "川瀬建設連合", description: "大型開発への配分を求める秘密取引。", requiredAny: ["development.large"], forbidden: ["development.repair"], amount: 18, payments: 3, interval: 120, penalty: 20, districts: districtIds, bribeReach: .16, publicSupport: true },
  { id: "care", label: "地域ケア事業者協議会", description: "医療・介護の事業配分を要求します。", requiredAny: ["health.clinic", "health.facility"], forbidden: [], amount: 12, payments: 3, interval: 120, penalty: 16, districts: ["hillside", "suburban"], bribeReach: .14, publicSupport: true },
  { id: "property", label: "川瀬不動産投資家会", description: "開発優遇を求め、家賃補助には反対します。", requiredAny: ["development.large", "housing.build"], forbidden: ["housing.rent"], amount: 16, payments: 3, interval: 150, penalty: 20, districts: ["station-oldtown", "suburban"], bribeReach: .12, publicSupport: true },
  { id: "industry", label: "川瀬産業物流会", description: "企業の事業環境を求め、環境規制強化を拒みます。", requiredAny: ["employment.attract", "tax.business"], forbidden: ["environment.clean"], amount: 16, payments: 3, interval: 120, penalty: 18, districts: ["factory-riverside"], bribeReach: .2, publicSupport: true },
  { id: "gang", label: "地元暴力団・川瀬会", description: "高額援助と引き換えに繁華街への規制を拒みます。", requiredAny: [], forbidden: ["safety.night"], amount: 24, payments: 3, interval: 90, penalty: 30, districts: ["station-oldtown"], bribeReach: .2, publicSupport: false },
  { id: "foreign", label: "国外戦略投資組織", description: "外国勢力につながり、特定の拠点誘致への関与を求めます。", requiredAny: ["employment.attract"], forbidden: [], amount: 22, payments: 3, interval: 150, penalty: 28, districts: ["factory-riverside", "station-oldtown"], bribeReach: .1, publicSupport: false },
  { id: "religious", label: "宗教団体・川瀬共生会", description: "教育・地域福祉事業への配分を求めます。構成員の意見は一様ではありません。", requiredAny: ["education.learning", "health.home", "health.clinic"], forbidden: [], amount: 13, payments: 3, interval: 120, penalty: 18, districts: districtIds, bribeReach: .15, publicSupport: true },
];
export function mayorOrganizationEligible(org: MayorOrganization, ids: readonly string[]) {
  return (!org.requiredAny.length || org.requiredAny.some(id => ids.includes(id))) && !org.forbidden.some(id => ids.includes(id));
}
function createResidents(scenarioId: string, districts: GameConfig["districts"]): MayorResident[] {
  const residents: MayorResident[] = [];
  const employments: MayorResident["employment"][] = ["employee", "part-time", "self-employed", "student", "unemployed", "retired"];
  const names = ["会社員世帯", "短時間・有期就労世帯", "個人事業主世帯", "学生世帯", "求職中の世帯", "年金生活世帯"];
  for (const district of districts) {
    const raw: { voter: MayorResident; share: number }[] = [];
    for (let life = 0; life < 12; life++) for (let stance = 0; stance < 2; stance++) for (let membership = 0; membership < 2; membership++) {
      const employment = employments[life % 6]!;
      const income = life < 6 ? "low" : life === 6 || life === 8 ? "high" : "middle";
      const age = employment === "student" ? "young" : employment === "retired" ? "senior" : life % 3 === 0 ? "young" : "middle";
      const housing = life < 5 || life === 7 ? "rent" : "own";
      const children = [0, 1, 6, 7, 8].includes(life);
      const care = employment === "retired" || life === 8;
      const opinion = stance === 0 ? "growth" : "security";
      const weights = Object.fromEntries(mayorIssues.map(i => [i, 1])) as Record<MayorIssue, number>;
      weights.housing += housing === "rent" ? 2 : .2;
      weights.education += children ? 2.5 : .1;
      weights.health += care ? 2.5 : .1;
      weights.employment += ["unemployed", "part-time", "self-employed"].includes(employment) ? 2 : 1;
      weights.transit += employment === "student" || !["retired", "unemployed"].includes(employment) ? 1.5 : .5;
      weights[scenarioId === "employment" ? "employment" : scenarioId === "traffic" ? "transit" : "health"] += 2;
      weights[opinion === "growth" ? "development" : "environment"] += 1.5;
      const total = Object.values(weights).reduce((n, w) => n + w, 0);
      for (const issue of mayorIssues) weights[issue] /= total;
      const growth = opinion === "growth" ? 1 : -1;
      const low = income === "low";
      const business = employment === "self-employed";
      const ratings: Record<string, number> = {
        "development.large": .55 * growth + (housing === "rent" ? -.3 : .1), "development.phased": business ? .7 : .25, "development.repair": -.4 * growth + .2,
        "employment.attract": .45 * growth + (employment === "unemployed" ? .4 : .1), "employment.local": business ? .8 : .3, "employment.training": ["unemployed", "part-time", "student"].includes(employment) ? .85 : .15,
        "transit.expand": employment === "student" || district.id === "suburban" ? .8 : .35, "transit.consolidate": district.id === "hillside" ? -.7 : growth * .25, "transit.demand": care || district.id === "hillside" ? .8 : .15,
        "housing.rent": low && housing === "rent" ? .95 : income === "high" ? -.3 : .05, "housing.public": low && housing === "rent" ? .7 : -.1, "housing.build": housing === "rent" ? .4 : .3 * growth,
        "education.childcare": children ? .9 : .05, "education.meals": children ? .75 : .1, "education.learning": children || employment === "student" ? .7 : .1,
        "health.clinic": care ? .85 : .2, "health.home": care ? .9 : .15, "health.facility": care ? .7 : .1,
        "environment.river": district.id === "factory-riverside" ? .85 : .2, "environment.shelter": housing === "own" ? .55 : .3, "environment.clean": district.id === "factory-riverside" ? .55 - .35 * growth : .2 - .2 * growth,
        "safety.patrol": .35, "safety.camera": opinion === "security" ? .45 : -.25, "safety.night": business ? -.6 : care || children ? .45 : -.1,
        "tax.household": low ? .7 : .5, "tax.business": business ? .85 : .2 * growth, "tax.raise": opinion === "security" ? -.15 : -.55,
      };
      const assets = housing === "own" ? income === "high" || employment === "retired" ? "high" : "middle" : "low";
      const voter: MayorResident = { id: `${district.id}-${life}-${stance}-${membership}`, districtId: district.id, label: `${age === "young" ? "若年" : age === "senior" ? "高齢" : "中年"}・${names[life % 6]}・${income === "low" ? "低所得" : income === "high" ? "高所得" : "中所得"}・${housing === "rent" ? "賃貸" : "持家"}・${opinion === "growth" ? "成長重視" : "生活安定重視"}${membership ? "・団体との接点あり" : ""}`, population: 0, age, employment, industry: district.id === "factory-riverside" ? "製造・物流" : business ? "小売・サービス" : "地域産業", income, assets, debt: housing === "own" && children, housing, children, care, car: housing === "own" && !care, opinion, affiliations: membership ? ["religious", ...(business ? ["property"] : employment === "employee" ? ["industry"] : [])] : [], weights, baseline: Object.fromEntries(mayorIssues.map(i => [i, .05 + .1 * growth * (i === "development" ? -1 : 0)])) as Record<MayorIssue, number>, ratings, credibilitySensitivity: stance ? .7 : .4, donationCapacity: income === "high" ? .16 : assets === "high" ? .08 : low ? .025 : .06, donationWillingness: stance ? .8 : 1, integrity: stance ? .85 : .55 };
      let share = membership ? .2 : .8;
      if (district.id === "hillside" && employment === "retired") share *= 3;
      if (district.id === "suburban" && children) share *= 2;
      if (district.id === "factory-riverside" && ["employee", "part-time"].includes(employment)) share *= 2;
      if (district.id === "station-oldtown" && (business || housing === "rent")) share *= 1.6;
      if (scenarioId === "employment" && opinion === "growth") share *= 1.5;
      if (scenarioId === "services" && care) share *= 1.5;
      raw.push({ voter, share });
    }
    const total = raw.reduce((n, v) => n + v.share, 0);
    for (const { voter, share } of raw) { voter.population = 10000 * district.populationShare * share / total; residents.push(voter); }
  }
  return residents;
}
export const mayorScenarios: GameConfig[] = scenarios.map(base => ({
  ...base, rulesVersion: "2.0.0", balance: { ...base.balance, preparationSeconds: 180, campaignSeconds: 1200, baseIncomePerMinute: 0 },
  mayor: { policies: mayorPolicies, residents: createResidents(base.scenarioId, base.districts), organizations: mayorOrganizations,
    budget: 12, defaultPledges: ["development.phased", "transit.expand", "education.childcare", "health.clinic"], workforce: 100, initialFunds: 100,
    additionalLimit: 40, hireSize: 20, hireCost: 18, hirePreparation: 60, hireDuration: 180,
    movement: 15, adPreparation: 15, changeSeconds: 60, campaignSeconds: 1200, preparationSeconds: 180, illegalCutoff: 1050,
    staffCost: .04, adCost: 6, pollCost: 4, investigationCost: 10, bribeCost: 12, fundingOpen: 120,
    supportSeconds: 45, awarenessRate: .006, understandingRate: .012, donationContact: .004,
    recoverySeconds: 90, recoveryGain: 5,
  },
}));
