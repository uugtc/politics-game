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

const issueIndex: Record<Issue, number> = {
  development: 0,
  transit: 1,
  service: 2,
};

export function createDistricts(scenarioId: string): District[] {
  const shift = scenarioShifts[scenarioId] ?? [0, 0, 0];
  return districtDefinitions.map((district) => ({
    id: district.id,
    label: district.label,
    description: district.description,
    populationShare: district.populationShare,
    groups: district.groupIds.map((id) => {
      const group = groups.find((candidate) => candidate.id === id)!;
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
          share: index === 0 ? 0.6 : 0.4,
          weights: normalized,
          ratings: Object.fromEntries(
            policyIds.map((id, i) => [id, preferences[group.id]![index]![i]!]),
          ),
        };
      });
      return {
        id: group.id,
        label: group.label,
        share: 0.5,
        types: adjustedTypes,
      };
    }),
  }));
}

export const districts = createDistricts("employment");
