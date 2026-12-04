export type GovMetric = "mobility" | "education" | "care" | "employment" | "affordability" | "equity" | "safety";
export type GovMetrics = Record<GovMetric, number>;
export interface GovPolicy {
  id: string; name: string; domain: string; description: string;
  cost: number; upkeep: number; buildSeconds: number; effects: Partial<GovMetrics>;
}
export interface GovIdeology {
  id: string; name: string; description: string; weights: Partial<GovMetrics>;
}
export interface GovernanceConfig {
  preparationSeconds: number; campaignSeconds: number; formationSeconds: number;
  governingSeconds: number; yearSeconds: number; debateSeconds: number; freezeSeconds: number;
  guaranteedSubmissionSeconds: number; partyFunds: number; electionSeats: number;
  initialRevenue: number; initialBaseExpense: number; initialCash: number;
  debtYears: number; interestRate: number; maxDebtServiceRatio: number;
  eventWarningSeconds: number; eventsEnabled: boolean;
}
export const governanceConfig: GovernanceConfig = {
  preparationSeconds: 120, campaignSeconds: 360, formationSeconds: 60,
  governingSeconds: 720, yearSeconds: 180, debateSeconds: 90, freezeSeconds: 30,
  guaranteedSubmissionSeconds: 360, partyFunds: 100, electionSeats: 40,
  initialRevenue: 100, initialBaseExpense: 80, initialCash: 40,
  debtYears: 4, interestRate: .03, maxDebtServiceRatio: .3,
  eventWarningSeconds: 60, eventsEnabled: true,
};
export const govMetricLabels: Record<GovMetric, string> = {
  mobility: "移動の利便性", education: "保育・教育", care: "医療・生活支援",
  employment: "雇用と所得", affordability: "家計のゆとり", equity: "地域間の公平", safety: "防災・基盤の安全",
};
export const govDistricts = [
  { id: "station", name: "駅前地区", population: .25, needs: { employment: .4, mobility: .3, affordability: .3 } },
  { id: "industrial", name: "工場地区", population: .25, needs: { employment: .4, safety: .35, care: .25 } },
  { id: "residential", name: "住宅地区", population: .3, needs: { education: .45, affordability: .3, care: .25 } },
  { id: "hills", name: "丘陵地区", population: .2, needs: { mobility: .4, care: .35, safety: .25 } },
] satisfies { id: string; name: string; population: number; needs: Partial<GovMetrics> }[];
export const govIdeologies: GovIdeology[] = [
  { id: "living", name: "子育て・暮らし", description: "教育と生活支援を充実させ、家計を守る。", weights: { education: .45, care: .3, affordability: .25 } },
  { id: "industry", name: "産業・雇用", description: "働く機会と所得、街へのアクセスを改善する。", weights: { employment: .5, mobility: .25, affordability: .25 } },
  { id: "regional", name: "地域交通・公平", description: "交通の不便な地域を支え、地区間の格差を縮める。", weights: { equity: .4, mobility: .4, care: .2 } },
  { id: "resilience", name: "安心・防災", description: "災害や老朽化に備え、安心して暮らせる街を作る。", weights: { safety: .5, care: .25, affordability: .25 } },
];
export const govPolicies: GovPolicy[] = [
  { id: "trunk", name: "幹線バス増便", domain: "交通", description: "中心部への移動を改善。運行費を継続して負担する。", cost: 14, upkeep: 3, buildSeconds: 90, effects: { mobility: 10, employment: 2, affordability: 1 } },
  { id: "local", name: "周辺路線支援", domain: "交通", description: "不便な地区の路線を維持・拡充する。", cost: 12, upkeep: 3, buildSeconds: 90, effects: { mobility: 8, care: 2, equity: 5 } },
  { id: "transfer", name: "乗継・時刻表改善", domain: "交通", description: "小さな投資で既存路線の使い勝手を改善する。", cost: 8, upkeep: 1, buildSeconds: 60, effects: { mobility: 5, affordability: 2 } },
  { id: "childcare", name: "保育・学童拡充", domain: "暮らし", description: "待機や送迎の負担を減らす。人員費が必要。", cost: 18, upkeep: 4, buildSeconds: 150, effects: { education: 10, employment: 3, affordability: 2 } },
  { id: "school", name: "学校改修", domain: "暮らし", description: "校舎の老朽化を解消し、学習環境を改善する。", cost: 24, upkeep: 1.5, buildSeconds: 240, effects: { education: 13, safety: 3 } },
  { id: "clinic", name: "診療・高齢者支援", domain: "暮らし", description: "地域の診療と通院支援を充実させる。", cost: 16, upkeep: 4, buildSeconds: 120, effects: { care: 11, affordability: 2 } },
  { id: "redevelop", name: "駅前改修", domain: "産業", description: "雇用とアクセスを改善するが、家計や移転の負担も生じる。", cost: 28, upkeep: 2, buildSeconds: 240, effects: { employment: 13, mobility: 3, affordability: -4 } },
  { id: "shops", name: "商店街支援", domain: "産業", description: "地域の商業と雇用を支える。", cost: 14, upkeep: 2, buildSeconds: 120, effects: { employment: 8, equity: 3, affordability: 1 } },
  { id: "jobs", name: "就労支援", domain: "産業", description: "職業訓練と就職支援を拡充する。", cost: 10, upkeep: 3, buildSeconds: 90, effects: { employment: 9, affordability: 3 } },
  { id: "flood", name: "治水・耐震整備", domain: "防災", description: "大雨や災害への備えを整える。", cost: 26, upkeep: 1, buildSeconds: 240, effects: { safety: 14, equity: 2 } },
  { id: "utilities", name: "道路・水道更新", domain: "防災", description: "生活基盤の老朽化を改善する。", cost: 22, upkeep: 1.5, buildSeconds: 180, effects: { safety: 10, mobility: 4, care: 2 } },
  { id: "maintenance", name: "施設の予防保全", domain: "防災", description: "点検と早めの修繕で故障リスクを抑える。", cost: 10, upkeep: 2, buildSeconds: 60, effects: { safety: 7, care: 2 } },
];
export const governanceBaseline: GovMetrics = { mobility: 48, education: 43, care: 48, employment: 50, affordability: 60, equity: 45, safety: 44 };
