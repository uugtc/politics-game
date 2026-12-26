import type { TransientNews } from "./types.js";

const smallStories: Pick<TransientNews, "issue" | "label" | "description">[] = [
  { issue: "transit", label: "隣町のバス見直し案が話題に", description: "隣町の路線見直しをきっかけに、川瀬でも公共交通の議論が増えています。" },
  { issue: "service", label: "俳優の子育て体験談に反響", description: "子育て支援を語ったインタビューが広まり、生活サービスに一時的な注目が集まっています。" },
  { issue: "development", label: "街並み写真のSNS投稿から議論", description: "駅前の風景を紹介した投稿から、街の整備や開発について議論が起きています。" },
  { issue: "service", label: "隣町の窓口サービス変更に関心", description: "隣町の相談窓口の運営変更が報じられ、身近な行政サービスが話題です。" },
  { issue: "development", label: "配信者の空き店舗発言が波紋", description: "空き店舗の活用をめぐる発言への反応が広まり、まちづくりへの関心が高まっています。" },
  { issue: "transit", label: "スポーツ選手の通勤体験が話題", description: "公共交通で通った経験を語る投稿が広がり、移動の便利さが議論されています。" },
  { issue: "development", label: "隣町の再開発方針転換に注目", description: "隣町が再開発の進め方を見直すとの報道で、川瀬の街づくりにも目が向いています。" },
  { issue: "transit", label: "SNSの乗換マナー論争が拡大", description: "乗換時の振る舞いをめぐる投稿から、公共交通全般の話題が増えています。" },
  { issue: "service", label: "歌手の介護体験談が広がる", description: "家族の介護についての発言が共有され、暮らしを支えるサービスに関心が集まっています。" },
  { issue: "transit", label: "隣町の交通実験を市民が話題に", description: "隣町の交通実験を紹介する記事が読まれ、川瀬の移動手段にも議論が広がっています。" },
  { issue: "development", label: "街の景観をめぐる投稿に反響", description: "街並みの保存と整備を語る投稿から、まちづくりへの注目が少し高まっています。" },
];
const mediumStories: Pick<TransientNews, "issue" | "label" | "description">[] = [
  { issue: "service", label: "市民団体が暮らしの相談状況を公表", description: "暮らしの相談に関する報告が報じられ、生活サービスが選挙の議論で注目されています。" },
  { issue: "transit", label: "周辺自治体の交通協議が焦点に", description: "自治体をまたぐ移動についての協議が報じられ、川瀬の交通政策にも関心が集まっています。" },
  { issue: "development", label: "地域経済の公開討論に関心", description: "地域の店や働く場の将来を話し合う公開討論が注目され、まちづくりの議論が増えています。" },
];
export const transientNews: TransientNews[] = [
  ...smallStories.map((story, index) => ({ ...story, id: `small-${index + 1}`, at: 90 * (index + 1), tier: "small" as const, weightBoost: 0.035, riseSeconds: 15, decaySeconds: 90 })),
  ...mediumStories.map((story, index) => ({ ...story, id: `medium-${index + 1}`, at: [240,570,840][index]!, tier: "medium" as const, weightBoost: 0.08, riseSeconds: 30, decaySeconds: 180 })),
].sort((a,b) => a.at - b.at);
