import type { Policy } from "./types.js";

export const policies: Policy[] = [
  {
    id: "development.large",
    issue: "development",
    label: "駅前の大規模再開発",
    description:
      "駅前を大規模に再開発して雇用を増やします。移転や家賃上昇への懸念があります。",
    cost: 2,
  },
  {
    id: "development.phased",
    issue: "development",
    label: "商店街と公共設備の段階改修",
    description:
      "商店街と公共設備を段階的に改修します。効果が出るまで時間がかかります。",
    cost: 1,
  },
  {
    id: "development.preserve",
    issue: "development",
    label: "既存市街の修繕を優先",
    description: "既存市街の修繕を優先し、新規開発は抑えます。",
    cost: 1,
  },
  {
    id: "transit.expand",
    issue: "transit",
    label: "郊外バスを増便",
    description: "郊外と中心部を結ぶバスを増便します。運営費が増えます。",
    cost: 2,
  },
  {
    id: "transit.maintain",
    issue: "transit",
    label: "現行路線を維持・改善",
    description: "現行路線を維持して時刻表を改善します。大幅な増便はしません。",
    cost: 1,
  },
  {
    id: "transit.consolidate",
    issue: "transit",
    label: "幹線へ路線を集約",
    description: "幹線へ路線を集約します。周辺地区の乗換負担が増えます。",
    cost: 0,
  },
  {
    id: "transit.demand",
    issue: "transit",
    label: "予約型の小型乗合交通を導入",
    description:
      "周辺地区の買物・通院を予約制の小型車で支えます。予約が必要で、通勤時間帯の大量輸送には向きません。",
    cost: 1,
  },
  {
    id: "service.childcare",
    issue: "service",
    label: "保育枠と学童を拡充",
    description: "保育枠と学童を増やします。他の生活支援の拡充は見送ります。",
    cost: 2,
  },
  {
    id: "service.care",
    issue: "service",
    label: "地域診療・通院支援を強化",
    description:
      "地域診療と高齢者の通院支援を強化します。保育の拡充は見送ります。",
    cost: 2,
  },
  {
    id: "service.maintain",
    issue: "service",
    label: "既存サービスを維持・改善",
    description:
      "既存サービスを維持し窓口運営を改善します。新たな枠は増やしません。",
    cost: 1,
  },
];
