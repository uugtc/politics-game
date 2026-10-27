import type { District, Issue } from "./types.js";

// Each row is a complete combination of views, not independent random opinions.
// Order: large/phased/preserve, expand/maintain/consolidate, childcare/care/maintain.
const preferences: Record<
  string,
  readonly [readonly number[], readonly number[]]
> = {
  shopkeepers: [
    [0.8, 0.7, -0.4, 0.5, 0.4, -0.3, 0.2, 0.1, 0.5],
    [-0.7, 0.5, 0.9, 0.2, 0.7, -0.4, 0.4, 0.1, 0.6],
  ],
  renters: [
    [-0.9, 0.4, 0.9, 0.8, 0.2, -0.8, 0.5, 0.3, 0.2],
    [0.8, 0.5, -0.4, 0.4, 0.5, -0.2, 0.2, 0.5, 0.5],
  ],
  businesses: [
    [0.9, 0.5, -0.7, 0.5, 0.3, 0.2, -0.2, 0.1, 0.7],
    [-0.5, 0.8, 0.5, 0.6, 0.4, -0.4, 0.6, 0.2, 0.3],
  ],
  workers: [
    [0.9, 0.4, -0.5, 0.8, 0.2, -0.6, 0.6, 0.3, 0.1],
    [-0.7, 0.5, 0.8, 0.4, 0.7, -0.4, -0.2, 0.8, 0.5],
  ],
  commuters: [
    [0.2, 0.6, 0.1, 0.9, 0.1, -0.9, 0.9, 0.0, 0.3],
    [-0.5, 0.7, 0.5, -0.3, 0.9, 0.2, -0.2, 0.5, 0.8],
  ],
  "local-workers": [
    [-0.4, 0.8, 0.6, 0.3, 0.6, -0.3, 0.8, 0.1, 0.4],
    [0.8, 0.4, -0.5, 0.7, 0.2, -0.5, -0.1, 0.8, 0.4],
  ],
  elderly: [
    [-0.6, 0.5, 0.8, 0.8, 0.3, -0.9, -0.2, 0.9, 0.3],
    [0.7, 0.5, -0.3, -0.2, 0.8, 0.1, 0.3, 0.4, 0.8],
  ],
  "self-employed": [
    [0.6, 0.8, -0.2, -0.2, 0.6, 0.7, -0.3, 0.3, 0.8],
    [-0.7, 0.6, 0.8, 0.9, 0.2, -0.8, 0.7, 0.6, 0.1],
  ],
};
const policyIds = [
  "development.large",
  "development.phased",
  "development.preserve",
  "transit.expand",
  "transit.maintain",
  "transit.consolidate",
  "service.childcare",
  "service.care",
  "service.maintain",
];

// Prototype preferences for occasional local trips versus peak-hour commuting.
// Keep these keyed separately so adding a policy cannot shift the existing columns.
const demandRatings: Record<string, readonly [number, number]> = {
  shopkeepers: [-0.3, 0.7],
  renters: [0.6, 0.4],
  businesses: [-0.4, 0.0],
  workers: [-0.5, 0.8],
  commuters: [-0.6, 0.4],
  "local-workers": [0.85, 0.5],
  elderly: [0.95, 0.3],
  "self-employed": [0.2, 0.95],
};

const groups = [
  { id: "shopkeepers", label: "商店主", weights: [0.55, 0.25, 0.2] },
  { id: "renters", label: "借家人", weights: [0.3, 0.25, 0.45] },
  { id: "businesses", label: "工場・物流事業者", weights: [0.55, 0.25, 0.2] },
  { id: "workers", label: "工場労働者", weights: [0.45, 0.35, 0.2] },
  { id: "commuters", label: "通勤・通学世帯", weights: [0.25, 0.5, 0.25] },
  { id: "local-workers", label: "地元で働く世帯", weights: [0.4, 0.35, 0.25] },
  { id: "elderly", label: "高齢世帯", weights: [0.2, 0.3, 0.5] },
  { id: "self-employed", label: "自営業者", weights: [0.45, 0.3, 0.25] },
] as const;

const districtDefinitions = [
  {
    id: "station-oldtown",
    label: "駅前地区",
    description:
      "商店主は売上や再開発を期待し、借家人は家賃や立ち退きを心配します。",
    populationShare: 0.25,
    groupIds: ["shopkeepers", "renters"],
  },
  {
    id: "factory-riverside",
    label: "工場地区",
    description: "事業者は産業投資を、労働者は雇用と住環境を重視します。",
    populationShare: 0.25,
    groupIds: ["businesses", "workers"],
  },
  {
    id: "suburban",
    label: "住宅地区",
    description:
      "通勤・通学世帯と地元で働く世帯で、交通や子育ての優先度が異なります。",
    populationShare: 0.3,
    groupIds: ["commuters", "local-workers"],
  },
  {
    id: "hillside",
    label: "丘陵地区",
    description:
      "高齢世帯は医療や移動を、自営業者は地域の維持も気にかけています。",
    populationShare: 0.2,
    groupIds: ["elderly", "self-employed"],
  },
] as const;

const scenarioShifts: Record<string, readonly [number, number, number]> = {
  employment: [0.14, -0.07, -0.07],
  traffic: [-0.06, 0.12, -0.06],
  services: [-0.06, -0.06, 0.12],
};

type GroupId = (typeof groups)[number]["id"];
type DistrictId = (typeof districtDefinitions)[number]["id"];
interface Composition {
  districts: Record<DistrictId, { firstGroupShare: number; description: string }>;
  firstTypeShares: Record<GroupId, number>;
}

// All scenarios retain the same city and minority opinions. Shares, rather than
// new candidate advantages or district-specific awareness, vary between them.
const compositions: Record<string, Composition> = {
  employment: {
    districts: {
      "station-oldtown": { firstGroupShare: 0.6, description: "商店主が多く、売上と雇用を増やす開発への期待が高い地区。借家人の間には移転や家賃への懸念もあります。" },
      "factory-riverside": { firstGroupShare: 0.35, description: "工場労働者が多く、事業者・労働者とも雇用維持への期待が高い地区。住環境を優先する意見も残ります。" },
      suburban: { firstGroupShare: 0.45, description: "地元で働く世帯がやや多い地区。地域の仕事を増やす期待と、通勤・子育ての課題が混在しています。" },
      hillside: { firstGroupShare: 0.6, description: "高齢世帯が多い一方、地域の商売や開発に期待する住民もいます。移動手段への要望は一様ではありません。" },
    },
    firstTypeShares: { shopkeepers: 0.8, renters: 0.25, businesses: 0.85, workers: 0.8, commuters: 0.55, "local-workers": 0.35, elderly: 0.3, "self-employed": 0.75 },
  },
  traffic: {
    districts: {
      "station-oldtown": { firstGroupShare: 0.4, description: "借家人が多く、暮らしを維持しながら交通を改善したい意見が強い地区。商店主の開発への意見は分かれます。" },
      "factory-riverside": { firstGroupShare: 0.25, description: "工場労働者が多く、通勤手段への関心が高い地区。事業者には物流と路線運営への要望もあります。" },
      suburban: { firstGroupShare: 0.75, description: "通勤・通学世帯が多く、朝夕に多数を運べる路線を求める声が強い地区。地元での移動も必要です。" },
      hillside: { firstGroupShare: 0.65, description: "高齢世帯が多く、中心部へのアクセスが課題です。増便を望む層と、既存路線で足りる層が共存します。" },
    },
    firstTypeShares: { shopkeepers: 0.35, renters: 0.8, businesses: 0.45, workers: 0.65, commuters: 0.85, "local-workers": 0.6, elderly: 0.55, "self-employed": 0.35 },
  },
  services: {
    districts: {
      "station-oldtown": { firstGroupShare: 0.35, description: "借家人が多く、生活環境を守る修繕や身近なサービスを求める声が強い地区。商店主にも維持改善を望む層がいます。" },
      "factory-riverside": { firstGroupShare: 0.2, description: "工場労働者が多く、地域で安心して暮らせる環境やケアへの関心が高い地区。雇用拡大を望む層もいます。" },
      suburban: { firstGroupShare: 0.35, description: "地元で働く世帯が多く、子育てや日中の移動が課題です。通勤世帯も一枚岩ではなく、維持改善を望む層がいます。" },
      hillside: { firstGroupShare: 0.8, description: "高齢世帯が多く、通院・買物の足を求める声が強い地区。地域の自営業者も、身近な移動と商売の維持を重視しています。" },
    },
    firstTypeShares: { shopkeepers: 0.3, renters: 0.75, businesses: 0.35, workers: 0.35, commuters: 0.35, "local-workers": 0.75, elderly: 0.85, "self-employed": 0.3 },
  },
};

const issueIndex: Record<Issue, number> = {
  development: 0,
  transit: 1,
  service: 2,
};

export function createDistricts(scenarioId: string): District[] {
  const shift = scenarioShifts[scenarioId] ?? [0, 0, 0];
  const composition = compositions[scenarioId];
  return districtDefinitions.map((district) => ({
    id: district.id,
    label: district.label,
    description: composition?.districts[district.id].description ?? district.description,
    populationShare: district.populationShare,
    groups: district.groupIds.map((id, groupIndex) => {
      const group = groups.find((candidate) => candidate.id === id)!;
      const firstGroupShare = composition?.districts[district.id].firstGroupShare ?? 0.5;
      const firstTypeShare = composition?.firstTypeShares[id] ?? 0.6;
      const adjustedTypes = [0, 1].map((index) => {
        const weights: Record<Issue, number> = {
          development: group.weights[index === 0 ? 0 : 2],
          transit: group.weights[1],
          service: group.weights[index === 0 ? 2 : 0],
        };
        const importance = Object.fromEntries(
          (Object.keys(weights) as Issue[]).map((issue) => {
            const key = issueIndex[issue];
            return [issue, Math.max(0.05, weights[issue] + shift[key]!)];
          }),
        ) as Record<Issue, number>;
        const total = Object.values(importance).reduce(
          (sum, value) => sum + value,
          0,
        );
        const normalized = Object.fromEntries(
          Object.entries(importance).map(([issue, value]) => [
            issue,
            value / total,
          ]),
        ) as Record<Issue, number>;
        return {
          id: `${group.id}.${index === 0 ? "growth" : "access"}`,
          share: index === 0 ? firstTypeShare : 1 - firstTypeShare,
          weights: normalized,
          ratings: {
            ...Object.fromEntries(policyIds.map((id, i) => [id, preferences[group.id]![index]![i]!])),
            "transit.demand": demandRatings[group.id]![index]!,
          },
        };
      });
      return {
        id: group.id,
        label: group.label,
        share: groupIndex === 0 ? firstGroupShare : 1 - firstGroupShare,
        types: adjustedTypes,
      };
    }),
  }));
}

export const districts = createDistricts("employment");
