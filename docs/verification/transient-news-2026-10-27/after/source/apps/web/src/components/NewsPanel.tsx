import type { Issue, PlayerView } from "@politics/protocol";
const issues: Record<Issue, string> = { development: "まちづくり", transit: "公共交通", service: "生活サービス" };
const tiers = { small: "小", medium: "中", major: "大" };
const strength = (boost: number) => boost < .005 ? "ごく小さい" : boost < .05 ? "小さい" : boost < .12 ? "中程度" : "大きい";
const stages = { rising: "高まり中", fading: "薄れつつある", steady: "継続中" };
export default function NewsPanel({ view }: { view: PlayerView }) {
  const active = [...view.news.active].sort((a,b) => b.boost - a.boost || b.at - a.at);
  return <section className="news-panel">
    <p>ニュースは争点への注目を動かします。政策への賛否そのものは変わりません。小・中ニュースの影響は時間とともに収まります。</p>
    <section className="news-attention" aria-label="ニュースによる注目">
      {(Object.keys(issues) as Issue[]).map(issue => {
        const boost = view.news.boosts[issue];
        const label = boost < .001 ? "上乗せなし" : boost < .05 ? "少し上昇" : boost < .12 ? "上昇" : "大きく上昇";
        return <div key={issue}><b>{issues[issue]}</b><meter min={0} max={.2} value={boost} aria-label={`${issues[issue]}への注目：${label}`} /><span>{label}</span></div>;
      })}
    </section>
    <p className="field-hint">同じ争点のニュースが重なっても、注目の上乗せには上限があります。街の小ネタは民意に影響しません。</p>
    <h3>いま効いているニュース</h3>
    {active.length ? <div className="active-news" aria-label="いま効いているニュース">{active.map(item => <article key={item.id} data-news-tier={item.tier}>
      <div className="active-news-heading"><span className={`news-tier tier-${item.tier}`}>規模 {tiers[item.tier]}</span><b>{issues[item.issue]}</b><span>{stages[item.stage]}</span></div>
      <h4>{item.label}</h4><p>{item.description}</p>
      <div className="news-current-strength"><span>現在の影響</span><meter min={0} max={.2} value={item.boost} aria-label={`${item.label}の現在の影響`} /><b>{strength(item.boost)}</b></div>
      <small>{item.endsAt === null ? "選挙終了まで継続" : `あと${Math.max(0,item.endsAt-view.elapsed)}秒で収まる見込み`}</small>
    </article>)}</div> : <p>いま民意に影響しているニュースはありません。</p>}
    <p className="field-hint">過去のニュースは「記録」で確認できます。</p>
  </section>;
}
