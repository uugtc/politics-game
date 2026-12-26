import { transientNews } from "./transient-news.js";
import { createDistricts } from "./city.js";
import { policies } from "./policies.js";
import { balance } from "./balance.js";
import type { GameConfig } from "./types.js";

const base = {
  rulesVersion: "1.3.0",
  electorate: 10_000,
  policies,
  defaultPolicies: {
    development: "development.phased",
    transit: "transit.maintain",
    service: "service.maintain",
  },
  budget: 4,
  balance,
  transientNews,
  newsBoostCap: 0.20,
};

export const scenarios: GameConfig[] = [
  {
    ...base,
    scenarioId: "employment",
    cityName: "川瀬市",
    districts: createDistricts("employment"),
    organizations: [
      { id: "builders", label: "川瀬建設連合", policyId: "development.large" },
      {
        id: "care-network",
        label: "地域ケアネットワーク",
        policyId: "service.care",
      },
    ],
    news: [
      {
        id: "employment.station",
        at: 480,
        issue: "development",
        label: "駅前再開発の雇用効果に注目",
        description:
          "駅前の再開発計画が新しい雇用を生むか、住民の関心が高まっています。",
        weightBoost: 0.15,
        duration: 120,
      },
      {
        id: "employment.jobs",
        at: 480,
        issue: "development",
        label: "工場の雇用維持を求める声",
        description:
          "工場や物流の仕事を地域に残してほしいという声が集まっています。",
        weightBoost: 0.15,
        duration: 120,
      },
    ],
  },
  {
    ...base,
    scenarioId: "traffic",
    cityName: "川瀬市",
    districts: createDistricts("traffic"),
    organizations: [
      { id: "builders", label: "川瀬建設連合", policyId: "development.large" },
      {
        id: "care-network",
        label: "地域ケアネットワーク",
        policyId: "service.care",
      },
    ],
    news: [
      {
        id: "traffic.delay",
        at: 480,
        issue: "transit",
        label: "通勤時間帯の遅れが拡大",
        description:
          "中心部へ向かう路線の遅れが続き、交通政策が注目されています。",
        weightBoost: 0.15,
        duration: 120,
      },
      {
        id: "traffic.outer",
        at: 480,
        issue: "transit",
        label: "郊外の減便案に不安の声",
        description: "路線集約による郊外の乗換負担が議論になっています。",
        weightBoost: 0.15,
        duration: 120,
      },
    ],
  },
  {
    ...base,
    scenarioId: "services",
    cityName: "川瀬市",
    districts: createDistricts("services"),
    organizations: [
      { id: "builders", label: "川瀬建設連合", policyId: "development.large" },
      {
        id: "care-network",
        label: "地域ケアネットワーク",
        policyId: "service.care",
      },
    ],
    news: [
      {
        id: "services.childcare",
        at: 480,
        issue: "service",
        label: "保育枠不足を訴える声",
        description:
          "保育と学童の受け入れ枠が足りないという声が集まっています。",
        weightBoost: 0.15,
        duration: 120,
      },
      {
        id: "services.care",
        at: 480,
        issue: "service",
        label: "高齢者の通院支援が焦点に",
        description: "地域診療と通院手段の確保が争点として浮上しました。",
        weightBoost: 0.15,
        duration: 120,
      },
    ],
  },
];
