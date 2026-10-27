"""Build the self-contained comparison canvas from measured results."""
import json,pathlib
root=pathlib.Path(__file__).parent
s=json.loads((root/'summary.json').read_text())
secret=[x for x in s['secrets'] if x['ad'] and x['policy']=='large/maintain/maintain']
data={'policyRanks':s['policyRanks'],'strategyRanks':s['strategyRanks'],'secrets':secret,'total':sum(s['counts'].values())+12}
source='''import { Stack, Row, H1, H2, Text, Table, Select, BarChart, useState, useHostTheme } from "cursor/canvas";
const DATA = __DATA__;
const scenarioNames: Record<string,string> = {employment:"雇用",traffic:"交通",services:"生活サービス"};
const policyNames: Record<string,string> = {large:"大規模再開発",phased:"段階改修",preserve:"修繕優先",expand:"バス増便",maintain:"維持改善",consolidate:"路線集約",childcare:"保育拡充",care:"通院支援"};
const strategyNames: Record<string,string> = {rotate_mixed:"地区・3争点巡回",rotate_best:"相性争点巡回180秒",rotate_300:"相性争点巡回300秒",rotate_unmanaged:"資金集めなし巡回",rotate_90:"相性争点巡回90秒",lean_rotate:"広告なし巡回",rotate_development:"まちづくり巡回",fixed_spread:"4地区固定",staff_rotate:"スタッフだけ",candidate_rotate:"候補者だけ",concentrated:"駅前に全枠集中",idle:"活動なし"};
const labelPolicy=(key:string)=>key.split("/").map(x=>policyNames[x]).join(" / ");
const fmt=(n:number)=>Math.round(n).toLocaleString("ja-JP");
function TimingPlot({item}:{item:any}) {
 const theme=useHostTheme();
 const width=720,height=300,left=70,right=28,top=24,bottom=52;
 const x=(at:number)=>left+(at-200)/880*(width-left-right);
 const y=(margin:number)=>top+(100-margin)/1100*(height-top-bottom);
 const points=(rows:any[])=>rows.map(p=>`${x(p.at)},${y(p.margin)}`).join(" ");
 const series=[{name:"回復なし",color:theme.accent.primary,rows:item.noRecovery.samples},{name:"回復優先",color:theme.text.secondary,rows:item.recover.samples}];
 return <Stack gap={8}>
 <Row gap={20}>{series.map(s=><span key={s.name} style={{color:s.color}}>{s.name}</span>)}</Row>
 <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="公表時刻と援助側の最終票差。回復方針で有利な公表時刻が変わる。" style={{width:"100%",maxWidth:840}}>
  {[-1000,-750,-500,-250,0].map(v=><g key={v}><line x1={left} x2={width-right} y1={y(v)} y2={y(v)} stroke={theme.stroke.secondary}/><text x={left-10} y={y(v)+4} textAnchor="end" fontSize={12} fill={theme.text.secondary}>{v}</text></g>)}
  {[240,480,720,960,1080].map(v=><text key={v} x={x(v)} y={height-bottom+22} textAnchor="middle" fontSize={12} fill={theme.text.secondary}>{v}</text>)}
  <text x={(width+left)/2} y={height-5} textAnchor="middle" fontSize={13} fill={theme.text.primary}>公表時刻（選挙開始からの秒）</text>
  <text transform={`translate(15 ${(height-bottom)/2}) rotate(-90)`} textAnchor="middle" fontSize={13} fill={theme.text.primary}>援助側の票差（票）</text>
  {series.map(s=><polyline key={s.name} points={points(s.rows)} fill="none" stroke={s.color} strokeWidth={2.5}/>)}
  {series.flatMap(s=>s.rows.map(p=><circle key={s.name+p.at} cx={x(p.at)} cy={y(p.margin)} r={3} fill={s.color}><title>{s.name} / {p.at}秒 / {p.margin}票差</title></circle>))}
 </svg>
 <Text>出典：secrets.json、2026-10-21。大規模再開発公約・広告あり・相性争点巡回。調査開始131秒で固定。負の票差は援助側の敗北。線は検証点を結んだもの。</Text>
 </Stack>;
}
export default function BalanceReview() {
 const theme=useHostTheme();
 const [scenario,setScenario]=useState("employment");
 const [regime,setRegime]=useState("rotate_mixed");
 const ranks=(DATA.policyRanks as Record<string,any[]>)[`${scenario}:${regime}`];
 const secret=DATA.secrets.find(x=>x.scenario===scenario)!;
 return <Stack gap={24} style={{padding:24,maxWidth:1100,margin:"0 auto",color:theme.text.primary,background:theme.bg.editor}}>
  <Stack gap={8}>
   <Text>現行ルールの総合評価 · 2026-10-21</Text>
   <H1>政策の正解が一つに偏り、援助はリスクが大きい</H1>
   <Text>{fmt(DATA.total)}試合 / 3シナリオ / 18公約 / 12代表戦略。ゲーム本体の計算を使用。全操作列の最適解を証明するものではありません。</Text>
  </Stack>
  <div style={{padding:16,background:theme.fill.tertiary,borderLeft:`3px solid ${theme.accent.primary}`}}>
   <strong>調整の優先順位</strong>
   <p style={{marginBottom:0}}>1. シナリオごとの政策の勝ち筋を分ける　2. 援助の使い道と発覚リスクを釣り合わせる　3. 巡回後にも選択を残す</p>
  </div>
  <Stack gap={12}>
   <H2>政策の総当たり</H2>
   <Row gap={12} wrap>
    <label>シナリオ <Select value={scenario} onChange={setScenario} options={Object.entries(scenarioNames).map(([value,label])=>({value,label}))}/></label>
    <label>両者の活動 <Select value={regime} onChange={setRegime} options={[{value:"idle",label:"活動なし"},{value:"rotate_mixed",label:"地区・3争点巡回"},{value:"rotate_best",label:"相性上位争点を巡回"}]}/></label>
   </Row>
   <Text>首位：{labelPolicy(ranks[0].name)}。他の17公約に{ranks[0].wins}勝。最も近い相手との票差は{fmt(ranks[0].worstMargin)}票です。</Text>
   <Table headers={["公約（開発 / 交通 / サービス）","勝 / 分 / 敗","平均票差","最悪の票差"]} rows={ranks.map(r=>[labelPolicy(r.name),`${r.wins} / ${r.draws} / ${r.losses}`,`${fmt(r.meanMargin)}票`,`${fmt(r.worstMargin)}票`])} columnAlign={["left","right","right","right"]}/>
   <Text>出典：policies.json / policies_best.json。2026-10-21。相手17公約を均等に集計。自己対戦は除外。</Text>
  </Stack>
  <Stack gap={12}>
   <H2>代表戦略の成績</H2>
   <Text>横軸：平均票差（票） / 縦軸：戦略。3シナリオ・2公約、各戦略66戦の平均。相手集合に依存する指標です。</Text>
   <BarChart horizontal height={430} categories={DATA.strategyRanks.map(r=>strategyNames[r.name])} series={[{name:"平均票差",data:DATA.strategyRanks.map(r=>Math.round(r.meanMargin)),tone:"info"}]} valueSuffix="票" referenceLines={[{value:0,label:"同票"}]} />
   <Text>地区・3争点巡回は66戦全勝。相手に反応しない固定の手順であり、この結果だけで全戦略に対する最適性は示せません。出典：strategies.json、2026-10-21。</Text>
  </Stack>
  <Stack gap={12}>
   <H2>{scenarioNames[scenario]}：告発時刻と信用回復</H2>
   <TimingPlot item={secret}/>
   <Text>回復しない相手には早い公表が強く、回復する相手には終盤が強い傾向。最後の1秒では支持率への反映が間に合いません。回復優先のボットが終盤に演説を中断し過ぎる影響も含みます。</Text>
  </Stack>
  <Stack gap={8}>
   <H2>読み違えないための補足</H2>
   <Text>広告は不要ではありません。専用枠を外す比較では平均134票の悪化。認知が浸透した後の追加宣伝では648条件中118条件が逆効果でした。弱い初期公約の修正には調査が役立つ一方、既に良い公約を知っている人には費用が負担になります。</Text>
   <Text>支持率・得票・資金・陣営交換・ソースのハッシュを検算済み。人間の操作量、心理、面白さは未評価。詳細条件と調整案はプロジェクト内の docs/game-balance-evaluation.md に記載しています。</Text>
  </Stack>
 </Stack>;
}
'''
path=pathlib.Path('/tmp/politics-balance-review.canvas.tsx')
path.write_text(source.replace('__DATA__',json.dumps(data,ensure_ascii=False,separators=(',',':'))))
print(path)
