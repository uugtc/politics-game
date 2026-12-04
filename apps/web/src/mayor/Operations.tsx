import { useEffect, useState } from "react";
import { mayorIssues, mayorIssueLabels } from "@politics/content";
import type { MayorCommand, MayorPlayerView, MayorTask, MayorTaskKind } from "@politics/protocol";
export const taskLabels: Record<MayorTaskKind, string> = { outreach: "地域活動", fundraise: "資金集め", poll: "公約調査", financeInvestigate: "相手の資金調査", fieldInvestigate: "相手の地域活動調査", advertise: "地域広告", bribe: "有権者買収" };
export const workerCount = (t: MayorTask) => t.normal + t.hires.reduce((n, h) => n + h.people, 0);
export const clock = (seconds: number) => `${Math.floor(Math.max(0, seconds) / 60).toString().padStart(2, "0")}:${Math.floor(Math.max(0, seconds) % 60).toString().padStart(2, "0")}`;
type Send = (command: MayorCommand, label: string) => void;
export default function Operations({ view, elapsed, selected, send, prefill }: { view: MayorPlayerView; elapsed: number; selected: string; send: Send; prefill: string | null }) {
  const [kind, setKind] = useState<MayorTaskKind>("outreach"), [count, setCount] = useState(20);
  const [district, setDistrict] = useState(selected), [issue, setIssue] = useState<typeof mayorIssues[number]>("employment"), [org, setOrg] = useState(view.catalog.organizations[0]!.id);
  useEffect(() => setDistrict(selected), [selected]);
  useEffect(() => { if (prefill) { setKind("bribe"); setOrg(prefill); } }, [prefill]);
  const hired = view.self.hires.filter(h => h.startsAt <= elapsed && h.endsAt > elapsed).reduce((n, h) => n + h.people, 0);
  const allocated = view.self.tasks.reduce((n, t) => n + workerCount(t), 0), free = view.catalog.workforce + hired - allocated;
  const cost = kind === "poll" ? view.catalog.pollCost : kind.includes("Investigate") ? view.catalog.investigationCost : kind === "bribe" ? view.catalog.bribeCost : 0;
  return <div className="mayor-operations"><section className="mayor-panel"><div className="mayor-section-heading"><div><span className="mayor-eyebrow">FIELD OPERATIONS</span><h2>人員を配分する</h2></div><strong className="mayor-free">待機 {free}人</strong></div>
    <form onSubmit={e => { e.preventDefault(); send({ type: "mayorOrder", id: crypto.randomUUID(), kind, people: count, ...(kind === "financeInvestigate" ? {} : { districtId: district }), ...(kind === "outreach" || kind === "advertise" ? { issue } : {}), ...(kind === "bribe" ? { organizationId: org } : {}) }, `${taskLabels[kind]}に配置`); }}>
      <div className="mayor-form-grid"><label>活動の種類<select aria-label="活動の種類" value={kind} onChange={e => setKind(e.target.value as MayorTaskKind)}>{Object.entries(taskLabels).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label>対象地区<select aria-label="対象地区" disabled={kind === "financeInvestigate"} value={district} onChange={e => setDistrict(e.target.value)}>{view.districts.map(d => <option value={d.id} key={d.id}>{d.label}</option>)}</select></label>
      {(kind === "outreach" || kind === "advertise") && <label>伝える争点<select aria-label="伝える争点" value={issue} onChange={e => setIssue(e.target.value as typeof issue)}>{mayorIssues.map(id => <option key={id} value={id}>{mayorIssueLabels[id]}</option>)}</select></label>}
      {kind === "bribe" && <label>依頼する組織<select aria-label="依頼する組織" value={org} onChange={e => setOrg(e.target.value)}>{view.catalog.organizations.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>}
      <label>配置人数<div className="mayor-number"><input aria-label="配置人数" type="number" min={1} max={140} value={count} onChange={e => setCount(Number(e.target.value))} /><button type="button" onClick={() => setCount(Math.max(1, count - 10))}>−10</button><button type="button" onClick={() => setCount(Math.min(140, count + 10))}>＋10</button></div></label></div>
      <p className="mayor-note">{kind === "fundraise" ? "前払金なし。同じ層からの寄付には残りの余力があります。" : `開始費 ${cost}pt・稼働中の人員費 毎分${(count * view.catalog.staffCost).toFixed(1)}pt${kind === "advertise" ? `＋掲載費${view.catalog.adCost}pt／枠` : ""}`} {kind === "financeInvestigate" ? "全市の秘密資金を調査します。" : "配置後15秒の移動・準備が必要です。"}</p>
      {kind === "advertise" && <p className="mayor-note">最低5人。広告費が掲載量を決めます。同じ地区・争点を分割しても掲載量は増えません。</p>}
      {kind.includes("Investigate") && <p className="mayor-note">10人で90秒が基準・最短30秒。中断しても進捗は残ります。調査中の事件も対象です。</p>}
      {kind === "poll" && <p className="mayor-note">10人で45秒が基準・最短15秒。重視する争点と27施策の賛否を調べます。</p>}
      {kind === "bribe" && <p className="mayor-risk">不正取引です。最低10人・10人なら60秒（最短30秒）。摘発で信用−22・{view.catalog.bribeCost + 10}ptの金銭処分を受け、この組織との取引と買収効果が停止します。新規着手は17:30まで。</p>}
      <button className="mayor-primary" disabled={!Number.isInteger(count) || count < 1 || count > free || (kind === "advertise" && count < 5) || (kind === "bribe" && (count < 10 || elapsed > view.catalog.illegalCutoff))}>配置する</button>
    </form>
  </section>
  <Candidate view={view} elapsed={elapsed} selected={selected} send={send} />
  <section className="mayor-panel mayor-tasks"><h2>稼働・移動中の任務 <small>{allocated}人</small></h2>{view.self.tasks.length ? view.self.tasks.map(t => <TaskRow key={t.id} task={t} view={view} elapsed={elapsed} send={send} />) : <p className="mayor-empty">待機中の人員を地区活動や調査に配置できます。</p>}</section></div>;
}
function TaskRow({ task, view, elapsed, send }: { task: MayorTask; view: MayorPlayerView; elapsed: number; send: Send }) {
  const actual = workerCount(task), [count, setCount] = useState(actual);
  useEffect(() => setCount(actual), [actual]);
  const research = view.self.research.find(r => r.key === `${task.kind}:${task.districtId ?? "all"}` || r.key === `bribe:${task.caseId}`);
  const required = task.kind === "poll" ? 45 : task.kind === "bribe" ? 60 : 90;
  const remaining = Math.max(task.readyAt - elapsed, 0) + Math.max(Math.ceil((required - (research?.progress ?? 0)) / Math.max(.1, actual / 10)), (task.kind === "poll" ? 15 : 30) - (research?.workingSeconds ?? 0));
  return <article className="mayor-task"><div><strong>{taskLabels[task.kind]}</strong><span>{view.districts.find(d => d.id === task.districtId)?.label ?? "全市"}{["outreach", "advertise"].includes(task.kind) ? ` · ${mayorIssueLabels[task.issue]}` : ""}</span><small>{task.readyAt > elapsed ? `移動・準備 あと${task.readyAt - elapsed}秒` : research || ["poll", "financeInvestigate", "fieldInvestigate", "bribe"].includes(task.kind) ? `作業中 · 完了まで約${Math.max(0, remaining)}秒` : "活動中"}{task.hires.length ? ` · 追加人員${task.hires.reduce((n, h) => n + h.people, 0)}人を含む` : ""}</small></div>
    <label>人数<input aria-label={`${taskLabels[task.kind]}の人数`} type="number" min={1} max={140} value={count} onChange={e => setCount(Number(e.target.value))} /></label>
    <button disabled={count === actual || !Number.isInteger(count) || count < (task.kind === "bribe" ? 10 : task.kind === "advertise" ? 5 : 1)} onClick={() => send({ type: "mayorOrder", id: task.id, kind: task.kind, people: count, ...(task.districtId ? { districtId: task.districtId } : {}), issue: task.issue, ...(task.organizationId ? { organizationId: task.organizationId } : {}) }, "任務の人数を変更")}>人数変更</button><button className="mayor-text-button" onClick={() => send({ type: "mayorStop", id: task.id }, "任務を停止")}>停止</button>
  </article>;
}
function Candidate({ view, elapsed, selected, send }: { view: MayorPlayerView; elapsed: number; selected: string; send: Send }) {
  const [kind, setKind] = useState<"speech" | "fundraise" | "recover">("speech"), [issue, setIssue] = useState<typeof mayorIssues[number]>("employment");
  const a = view.self.action;
  return <section className="mayor-panel"><span className="mayor-eyebrow">CANDIDATE</span><h2>候補者本人の活動</h2><p>{a ? `${a.kind === "speech" ? "演説" : a.kind === "fundraise" ? "資金集め" : "説明・信用回復"} · ${a.readyAt > elapsed ? "移動中" : "活動中"} · あと${clock(a.endsAt - elapsed)}` : "次の活動を指示できます"}</p>
    <label>候補者の活動<select aria-label="候補者の活動" value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="speech">街頭演説</option><option value="fundraise">資金集め</option><option value="recover">説明・信用回復</option></select></label>
    {kind !== "recover" && <p className="mayor-note">対象：{view.districts.find(d => d.id === selected)?.label}。地図で地区を変更できます。</p>}
    {kind === "speech" && <label>演説の争点<select aria-label="演説の争点" value={issue} onChange={e => setIssue(e.target.value as typeof issue)}>{mayorIssues.map(id => <option value={id} key={id}>{mayorIssueLabels[id]}</option>)}</select></label>}
    <p className="mayor-note">本人は人員100人と別枠です。基本の演説・資金集め・説明は前払金なし。活動は繰り返します。</p>
    <div className="mayor-button-row"><button className="mayor-primary" onClick={() => send({ type: "mayorCandidate", kind, districtId: selected, issue, repeat: true }, "候補者の活動を開始")}>活動を開始</button>{a && <button onClick={() => send({ type: "mayorCandidate", kind: "stop" }, "本人の活動を停止")}>停止</button>}</div>
  </section>;
}
