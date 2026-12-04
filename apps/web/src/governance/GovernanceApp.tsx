import { useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import type { GovernanceView, GovernanceLobby, GovernanceRoomEntry, GovernanceCommand, GovBillView, GovMetric, GovPledge, PolicyProposal, VoteChoice } from "@politics/protocol";
import { api } from "../network/client";
import { GovernanceConnection, governanceApi } from "./network";
import "./governance.css";

type Send = (command: GovernanceCommand) => void;
type ViewProps = { view: GovernanceView; send: Send };
const phases = { waiting: "待合室", preparation: "準備", campaign: "選挙", formation: "組閣", governing: "政治運営", finished: "結果" };
const votes: Record<VoteChoice, string> = { yes: "賛成", no: "反対", abstain: "棄権" };
const number = (n: number) => Number.isFinite(n) ? n.toFixed(1) : "—";
const timer = (n: number) => `${Math.floor(Math.max(0, n) / 60)}:${String(Math.floor(Math.max(0, n) % 60)).padStart(2, "0")}`;
const errorText = (e: unknown) => e instanceof Error ? e.message : "通信できませんでした。もう一度お試しください。";
function inviteUrl(room: GovernanceRoomEntry) {
  const url = new URL(location.href); url.search = "";
  url.searchParams.set("mode", "governance"); url.searchParams.set("match", room.matchId);
  if (room.inviteCode) url.searchParams.set("invite", room.inviteCode);
  return url.toString();
}
function Panel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return <section className={`gov-panel ${className}`}><h2>{title}</h2>{children}</section>;
}
function PartyName({ view, id }: { view: GovernanceView; id: string | null }) {
  const party = view.parties.find(p => p.id === id);
  return <span className="gov-party-name" style={{ "--party": party?.color ?? "#777" } as CSSProperties}>{party?.name ?? "暫定運営"}</span>;
}
function DistrictOptions({ view, all = true }: { view: GovernanceView; all?: boolean }) {
  return <>{all && <option value="all">全市</option>}{view.districts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</>;
}
function districtName(view: GovernanceView, id: string) { return id === "all" ? "全市" : view.districts.find(d => d.id === id)?.name ?? "地区"; }
function policyName(view: GovernanceView, id: string) { return view.policies.find(p => p.id === id)?.name ?? "政策"; }

export default function GovernanceApp() {
  const [lobby, setLobby] = useState<GovernanceLobby | null>(null);
  const [connection, setConnection] = useState<GovernanceConnection | null>(null);
  const [room, setRoom] = useState<GovernanceRoomEntry | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("川瀬市の未来を語ろう");
  const [humanSeats, setSeats] = useState(1);
  const [visibility, setVisibility] = useState("private");
  const open = (entry: GovernanceRoomEntry) => {
    history.replaceState(null, "", inviteUrl(entry));
    setRoom(entry); setConnection(new GovernanceConnection(entry.matchId));
  };
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        await api.session();
        const data = await governanceApi.lobby(); if (!live) return;
        setLobby(data);
        const query = new URLSearchParams(location.search), id = query.get("match") ?? data.resumeMatchId;
        if (id) {
          const entry = await governanceApi.join(id, query.get("invite") ?? undefined);
          if (live) open(entry);
        }
      } catch (e) { if (live) setError(errorText(e)); }
    })();
    return () => { live = false; };
  }, []);
  useEffect(() => () => connection?.close(), [connection]);
  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(""); try { await action(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  const leave = () => { connection?.close(); setConnection(null); setRoom(null); history.replaceState(null, "", "?mode=governance"); void perform(async () => setLobby(await governanceApi.lobby())); };
  if (connection && room) return <Match connection={connection} room={room} leave={leave} />;
  return <main className="gov-app gov-lobby">
    <header className="gov-masthead"><a href="/" className="gov-brand"><span className="gov-seal">川</span><span>川瀬市 <small>都市政治運営</small></span></a><a href="?mode=mayor">市長選へ</a></header>
    <div className="gov-hero"><p className="gov-eyebrow">街の未来を担う、4つの政党</p><h1>政策で、街の未来をつくる。</h1><p>選挙で議席を集め、議会で協力し、政策を実現。<br />2期の終わりに、あなたの党の理念をどれだけ実現できたかを競います。</p><div className="gov-tags"><span>1〜4人 ＋ コンピューター</span><span>約40分</span><span>ソロは一時停止可能</span></div></div>
    {error && <p className="gov-error" role="alert">{error}<button onClick={() => location.reload()}>再読み込み</button></p>}
    {lobby?.resumeMatchId && <div className="gov-notice"><span>参加中の対局があります。対局を閉じても時計は進みます。</span><button onClick={() => void perform(async () => open(await governanceApi.join(lobby.resumeMatchId!)))}>対局に戻る</button></div>}
    {!lobby && !error ? <p role="status">参加受付を確認しています…</p> : <div className="gov-columns">
      <Panel title="新しい対局をつくる"><form onSubmit={e => { e.preventDefault(); void perform(async () => open(await governanceApi.create({ name, humanSeats, visibility }))); }}>
        <label>ルーム名<input value={name} onChange={e => setName(e.target.value)} maxLength={40} required /></label>
        <label>人間の参加人数<select value={humanSeats} onChange={e => setSeats(Number(e.target.value))}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}人{n === 1 ? "（ソロ）" : ""}</option>)}</select></label>
        <p className="gov-help">残りの{4 - humanSeats}党はコンピューターが担当します。参加者がそろったら作成者が開始します。</p>
        <label>参加方法<select value={visibility} onChange={e => setVisibility(e.target.value)}><option value="private">招待リンクを知る人だけ</option><option value="public">公開ルーム</option></select></label>
        <button className="gov-primary" disabled={busy || !lobby?.accepting || !!lobby?.resumeMatchId}>ルームを作成</button>{lobby && !lobby.accepting && <p>現在、新しい対局の受付を停止しています。</p>}
      </form></Panel>
      <Panel title="公開ルームに参加"><button disabled={busy} onClick={() => void perform(async () => setLobby(await governanceApi.lobby()))}>ルーム一覧を更新</button>{!lobby?.rooms.length && <p className="gov-help">募集中のルームはありません。新しい対局を作成できます。</p>}{lobby?.rooms.map(r => <div className="gov-room" key={r.id}><div><strong>{r.name}</strong><p>{r.joinedHumans} / {r.humanSeats}人</p></div><button disabled={busy} onClick={() => void perform(async () => open(await governanceApi.join(r.id)))}>参加する</button></div>)}</Panel>
    </div>}
    <Panel title="勝利は、議席の先に"><p>党ごとに「暮らし」「産業」「地域交通」「防災」などの理念が割り当てられます。誰が提案した政策でも、街の改善が自党の目標に合えば得点になります。</p><p className="gov-help">架空の議会制度です。議会の過半数が政府を支えます。公約や交渉の約束は実際の投票を拘束しません。</p></Panel>
  </main>;
}

function Match({ connection, room, leave }: { connection: GovernanceConnection; room: GovernanceRoomEntry; leave: () => void }) {
  const state = useSyncExternalStore(connection.subscribe, connection.getSnapshot, connection.getSnapshot);
  const view = state.view;
  const [tab, setTab] = useState("main"), [error, setError] = useState("");
  const [confirmEnd, setConfirmEnd] = useState(false), [ending, setEnding] = useState(false);
  useEffect(() => { setTab("main"); setConfirmEnd(false); }, [view?.phase]);
  async function cancelMatch() {
    if (!view || ending) return;
    setEnding(true); setError("");
    try { await governanceApi.leave(view.matchId); leave(); }
    catch (e) { setError(errorText(e)); setEnding(false); }
  }
  if (!view) return <main className="gov-app"><h1>市議会に接続しています…</h1><p role="status">{state.message}</p><button onClick={leave}>ロビーへ戻る</button></main>;
  if (view.cancelled) return <main className="gov-app"><header className="gov-masthead"><span className="gov-brand"><span className="gov-seal">川</span>川瀬市・都市政治運営</span></header><Panel title="部屋の終了"><h1>部屋が閉じられました</h1><p>参加者が対局を取り消しました。得点と勝敗は確定していません。</p><button className="gov-primary" onClick={leave}>ロビーへ戻る</button></Panel></main>;
  const self = view.parties.find(p => p.id === view.partyId)!;
  const canEnd = view.phase === "waiting" || view.canPause && view.phase !== "finished";
  const tabs = [{ id: "main", name: view.phase === "governing" ? "議会・政策" : "今の活動" }, { id: "city", name: "市の状態・財政" }, { id: "parties", name: "政党・目標" }, { id: "talk", name: "交渉" }, { id: "record", name: "公開の記録" }];
  const send = connection.send;
  return <main className="gov-app gov-match">
    <header className="gov-masthead"><a href="?mode=governance" className="gov-brand"><span className="gov-seal">川</span><span>川瀬市 <small>都市政治運営</small></span></a><div className="gov-clock"><span>第{view.term}期 · {phases[view.phase]}</span><strong>{view.phase === "finished" || view.phase === "waiting" ? "—" : timer(view.phaseDuration - view.phaseElapsed)}</strong>{view.paused && <span>一時停止中</span>}</div><button onClick={leave}>ロビーへ</button></header>
    {state.message && <div className="gov-notice" role="status"><span>{state.message}</span>{state.pending > 0 && <button onClick={connection.reconcile}>操作結果を確認</button>}<button aria-label="通知を閉じる" onClick={connection.dismiss}>×</button></div>}
    {error && <p className="gov-error" role="alert">{error}</p>}
    {!state.connected && <p className="gov-error" role="status">接続を確認中です。操作は最新の状況が届いてから再開します。</p>}
    <div className="gov-self" style={{ "--party": self.color } as CSSProperties}><div><PartyName view={view} id={self.id} /><span>{self.ideology.name}</span></div><div><strong>{self.seats}</strong> 議席 / 40 <span>信用 {number(self.credibility)}</span><span>成果見通し {number(self.scorePreview.score)}点</span></div>{view.canPause && view.phase !== "finished" && view.phase !== "waiting" && <button disabled={!state.connected} onClick={() => send({ type: "pause", paused: !view.paused })}>{view.paused ? "再開" : "一時停止"}</button>}</div>
    {canEnd && <div className="gov-end-control">{!confirmEnd ? <button disabled={ending} onClick={() => setConfirmEnd(true)}>{view.phase === "waiting" ? "部屋を閉じてロビーへ" : "この試合を終了する"}</button> : <div className="gov-cancel-confirm" role="alert"><p><strong>{view.phase === "waiting" ? "この部屋は全員の参加を取り消して閉じます。" : "この試合は得点を確定せずに終了します。"}</strong></p><p>終了した部屋は再開できません。ロビーから新しい対局を始められます。</p><div className="gov-inline"><button disabled={ending} onClick={() => void cancelMatch()}>{ending ? "終了しています…" : view.phase === "waiting" ? "全員の参加を取り消して閉じる" : "終了してロビーへ"}</button><button disabled={ending} onClick={() => setConfirmEnd(false)}>続ける</button></div></div>}</div>}
    {view.phase !== "waiting" && <div className="gov-tabs" role="tablist" aria-label="表示内容">{tabs.map(t => <button key={t.id} id={`gov-tab-${t.id}`} role="tab" aria-controls="gov-tabpanel" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)} onKeyDown={e => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const index = tabs.findIndex(x => x.id === tab), next = tabs[(index + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length]!; setTab(next.id); document.getElementById(`gov-tab-${next.id}`)?.focus(); } }}>{t.name}</button>)}</div>}
    <fieldset className="gov-controls" disabled={!state.connected || view.phase === "finished"}><div role={view.phase === "waiting" ? undefined : "tabpanel"} id="gov-tabpanel" aria-labelledby={view.phase === "waiting" ? undefined : `gov-tab-${tab}`}>
      {view.phase === "waiting" ? <Panel title="政党の集合を待っています"><p>人間の参加者 {view.joinedHumans} / {view.humanSeats}人。残りはコンピューターが担当します。</p>{(room.inviteCode || view.inviteCode) && <label>招待リンク<input readOnly value={inviteUrl({ ...room, inviteCode: (room.inviteCode ?? view.inviteCode)! })} onFocus={e => e.target.select()} /></label>}<div className="gov-party-grid">{view.parties.map(p => <div key={p.id}><PartyName view={view} id={p.id} /><p>{p.isNpc ? "コンピューター" : p.connected ? "接続中" : "参加待ち"}</p></div>)}</div>{view.hostId === view.partyId ? <button className="gov-primary" disabled={view.joinedHumans !== view.humanSeats} onClick={() => void governanceApi.start(view.matchId).catch(e => setError(errorText(e)))}>このメンバーで開始</button> : <p>作成者が対局を開始するまでお待ちください。</p>}</Panel> : tab === "city" ? <City view={view} /> : tab === "parties" ? <Parties view={view} /> : tab === "talk" ? <Negotiations view={view} send={send} /> : tab === "record" ? <Record view={view} /> : <>
        {["preparation", "campaign", "formation"].includes(view.phase) && <h1 className="gov-phase-title">{view.phase === "preparation" ? "政党の準備" : view.phase === "campaign" ? "選挙で政策を届ける" : "政府の組み立て"}</h1>}
        {view.phase === "preparation" && <><Goals view={view} /><Platform view={view} send={send} /><Panel title="準備ができたら"><p>全員の準備が完了するか、時間切れで選挙が始まります。時計は自動で進みます。</p><button className="gov-primary" disabled={self.ready} onClick={() => send({ type: "ready" })}>{self.ready ? "準備完了済み" : "準備完了"}</button></Panel></>}
        {view.phase === "campaign" && <><Campaign view={view} send={send} /><Platform view={view} send={send} /><Parties view={view} /></>}
        {view.phase === "formation" && <><Formation view={view} send={send} /><Parties view={view} /></>}
        {view.phase === "governing" && <><div className="gov-section-heading"><div><h1>議会と政策</h1><p>{view.year}年度 · 政府：<PartyName view={view} id={view.governmentId} /></p></div><span>可決には21議席が必要</span></div><Formation view={view} send={send} /><Bills view={view} send={send} /><ProposalComposer view={view} send={send} /><Projects view={view} send={send} /></>}
        {view.phase === "finished" && <Results view={view} />}
      </>}
    </div></fieldset>
  </main>;
}

function Goals({ view }: { view: GovernanceView }) {
  const self = view.parties.find(p => p.id === view.partyId)!;
  return <Panel title="あなたの党の目標"><p className="gov-eyebrow">{self.ideology.name}</p><p>{self.ideology.description}</p><div className="gov-tags">{Object.entries(self.ideology.weights).map(([metric, weight]) => <span key={metric}>{view.metricLabels[metric as GovMetric]} {Math.round(weight * 100)}%</span>)}</div><p className="gov-help">対局開始時からの改善を各任期末に採点します。誰の政策による改善でも得点になり、財源を維持できない成果は調整されます。各指標は改善25で満点、悪化25で下限です。1期の得点範囲は−100〜100点です。</p><div className="gov-goal-metrics">{Object.entries(self.ideology.weights).map(([key, weight]) => { const metric = key as GovMetric; return <div key={metric}><strong>{view.metricLabels[metric]}</strong><span>配点 {Math.round(weight * 100)}%</span><p>開始時 {number(view.baselineMetrics[metric])} → 満点の目標 {number(Math.min(100, view.baselineMetrics[metric] + 25))}</p><p>現在 {number(view.city.metrics[metric])} / 財源を踏まえた評価 {number(self.scorePreview.metrics[metric])}</p></div>; })}</div><div className="gov-numbers"><div><span>街の成果</span><strong>{number(self.scorePreview.raw)}</strong></div><div><span>財源を踏まえた成果</span><strong>{number(self.scorePreview.sustainable)}</strong></div><div><span>現在の得点見通し</span><strong>{number(self.scorePreview.score)}</strong></div></div></Panel>;
}
function Platform({ view, send }: ViewProps) {
  const self = view.parties.find(p => p.id === view.partyId)!;
  const [pledges, setPledges] = useState<GovPledge[]>(self.pledges);
  useEffect(() => { setPledges(self.pledges); }, [JSON.stringify(self.pledges)]);
  return <Panel title="重点公約は2つまで"><p className="gov-help">政策を選び、対象と規模を決めます。全政策の実現を約束することはできません。実現できたかと、約束に反して投票したかは別に評価されます。選挙中の変更は党資金2と信用2を使います。</p><div className="gov-policy-grid">{view.policies.map(p => {
    const selected = pledges.find(x => x.policyId === p.id);
    return <div className={`gov-policy-card ${selected ? "selected" : ""}`} key={p.id}><label className="gov-check"><input type="checkbox" checked={!!selected} disabled={!selected && pledges.length >= 2} onChange={e => setPledges(e.target.checked ? [...pledges, { policyId: p.id, districtId: "all", scale: 1 }] : pledges.filter(x => x.policyId !== p.id))} /><strong>{p.name}</strong></label><p>{p.description}</p>{selected && <div className="gov-inline"><label>対象<select value={selected.districtId} onChange={e => setPledges(pledges.map(x => x.policyId === p.id ? { ...x, districtId: e.target.value } : x))}><DistrictOptions view={view} /></select></label><label>規模<select value={selected.scale} onChange={e => setPledges(pledges.map(x => x.policyId === p.id ? { ...x, scale: Number(e.target.value) as 1 | 2 } : x))}><option value={1}>標準</option><option value={2}>拡充</option></select></label></div>}</div>;
  })}</div><button className="gov-primary" onClick={() => send({ type: "platform", pledges })}>重点公約を保存</button></Panel>;
}
function Campaign({ view, send }: ViewProps) {
  const [allocations, setAllocations] = useState(view.self.allocations), [district, setDistrict] = useState(view.districts[0]?.id ?? ""), [kind, setKind] = useState<"speech" | "explain" | "record">("speech");
  const sum = Object.values(allocations).reduce((a, b) => a + b, 0);
  return <div className="gov-columns"><Panel title="地区に活動を配分"><p>4つの活動枠を地区に分けます。指示は継続し、再配置は15秒に1回。4枠の活動で1秒あたり0.1の党資金を使います。</p>{view.districts.map(d => <label className="gov-allocation" key={d.id}><span>{d.name}<small> · 自党の支持 {number(d.support[view.partyId] ?? 0)}%</small></span><input aria-label={`${d.name}の活動枠`} type="number" min={0} max={4} value={allocations[d.id] ?? 0} onChange={e => setAllocations({ ...allocations, [d.id]: Number(e.target.value) })} /></label>)}<p className={sum !== 4 ? "gov-error" : "gov-help"}>配分済み {sum} / 4枠 · 活動資金 {number(view.self.funds)}</p><button className="gov-primary" disabled={sum !== 4} onClick={() => send({ type: "allocate", allocations })}>活動配分を更新</button></Panel><Panel title="党首の重要活動"><label>活動する地区<select value={district} onChange={e => setDistrict(e.target.value)}><DistrictOptions view={view} all={false} /></select></label><label>活動内容<select value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="speech">街頭演説</option><option value="explain">政策説明</option><option value="record">実績報告</option></select></label><p className="gov-help">演説と政策説明は、選んだ地区への説明の届きやすさを12上げます。実績報告は政策への貢献に応じて最大24まで上がります。活動は30秒、党の活動資金4を使います。1回の選挙で最大4回までです。</p><p className="gov-help">残りの党首活動 {Math.max(0, 4 - view.self.leaderActionsUsed)} / 4回</p>{view.self.leaderAction && <p>活動中：{districtName(view, view.self.leaderAction.districtId)} · 残り{timer(view.self.leaderAction.endsAt - view.elapsed)}</p>}<button className="gov-primary" disabled={!!view.self.leaderAction || view.self.leaderActionsUsed >= 4 || view.self.funds < 4} onClick={() => send({ type: "leader", districtId: district, kind })}>党首活動を開始</button></Panel></div>;
}
function Formation({ view, send }: ViewProps) {
  const self = view.parties.find(p => p.id === view.partyId)!;
  const [candidate, setCandidate] = useState(self.supportFor ?? view.partyId), [join, setJoin] = useState(self.joinCoalition);
  return <Panel title={view.phase === "formation" ? "過半数を集めて政府をつくる" : "政府への支持"}><p>代表候補に21議席以上の支持が集まると政府が発足します。支持だけ行うか、連立に参加するかを選べます。決まらなくても従来の政策は継続します。</p><div className="gov-inline"><label>支持する代表<select value={candidate} onChange={e => setCandidate(e.target.value)}><option value="">支持先なし</option>{view.parties.map(p => <option key={p.id} value={p.id}>{p.name}（{p.seats}議席）</option>)}</select></label><label className="gov-check"><input type="checkbox" checked={join} onChange={e => setJoin(e.target.checked)} />連立にも参加する</label><button onClick={() => send({ type: "supportGovernment", partyId: candidate || null, join: !!candidate && join })}>支持方針を更新</button></div><p className="gov-help">現在の方針：{self.supportFor ? <><PartyName view={view} id={self.supportFor} />{self.joinCoalition ? "・連立参加" : "・政府発足のみ支持"}</> : "支持先なし"}。支持方針は変更できます。将来の投票は自由です。</p></Panel>;
}

function ProposalComposer({ view, send, bill, onDone }: ViewProps & { bill?: GovBillView; onDone?: () => void }) {
  const original = bill?.proposal;
  const [kind, setKind] = useState<PolicyProposal["kind"]>(original?.kind ?? "policy");
  const [policyId, setPolicy] = useState(original?.kind === "policy" ? original.policyId : view.policies[0]?.id ?? "");
  const [districtId, setDistrict] = useState(original?.kind === "policy" ? original.districtId : "all");
  const [scale, setScale] = useState<1 | 2>(original?.kind === "policy" ? original.scale : 1);
  const [funding, setFunding] = useState<"cash" | "debt">(original?.kind === "policy" ? original.funding : "cash");
  const [level, setLevel] = useState(original?.kind === "tax" ? original.level : view.city.taxLevel);
  const [projectId, setProject] = useState(original?.kind === "repeal" ? original.projectId : view.projects[0]?.id ?? "");
  const [priority, setPriority] = useState(false);
  const policy = view.policies.find(p => p.id === policyId);
  const costFactor = scale * (districtId === "all" ? 2.6 : 1);
  const buildFactor = (scale === 2 ? 1.25 : 1) * (districtId === "all" ? 1.25 : 1);
  const proposal: PolicyProposal = kind === "tax" ? { kind, level } : kind === "repeal" ? { kind, projectId } : { kind, policyId, districtId, scale, funding };
  return <Panel title={bill ? `「${bill.title}」を修正` : "新しい議案をつくる"}><form onSubmit={e => { e.preventDefault(); if (bill) send({ type: "amend", billId: bill.id, revision: bill.revision, proposal }); else send({ type: "propose", proposal, priority }); onDone?.(); }}>
    <div className="gov-inline"><label>議案の種類<select value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="policy">政策を実施</option><option value="tax">税負担を変更</option><option value="repeal">政策を廃止</option></select></label>
      {kind === "policy" && <><label>政策<select value={policyId} onChange={e => setPolicy(e.target.value)}>{view.policies.map(p => <option key={p.id} value={p.id}>{p.domain} · {p.name}</option>)}</select></label><label>対象<select value={districtId} onChange={e => setDistrict(e.target.value)}><DistrictOptions view={view} /></select></label><label>規模<select value={scale} onChange={e => setScale(Number(e.target.value) as 1 | 2)}><option value={1}>標準</option><option value={2}>拡充</option></select></label><label>財源<select value={funding} onChange={e => setFunding(e.target.value as typeof funding)}><option value="cash">市の現金</option><option value="debt">借入</option></select></label></>}
      {kind === "tax" && <label>税負担の水準<select value={level} onChange={e => setLevel(Number(e.target.value))}>{[-2, -1, 0, 1, 2].map(n => <option key={n} value={n}>{n === 0 ? "標準" : n > 0 ? `増税 ${n}段階` : `減税 ${-n}段階`}</option>)}</select></label>}
      {kind === "repeal" && <label>廃止する政策<select value={projectId} onChange={e => setProject(e.target.value)}><option value="">選択してください</option>{view.projects.map(p => <option key={p.id} value={p.id}>{policyName(view, p.policyId)}・{districtName(view, p.districtId)}</option>)}</select></label>}
    </div>
    {kind === "policy" && policy && <div className="gov-proposal-summary"><p><strong>{policy.description}</strong></p><p>今回の費用：初期支出 {number(policy.cost * costFactor)} / 毎年度 {number(policy.upkeep * costFactor)}。工事 {timer(Math.ceil(policy.buildSeconds * buildFactor))}。</p><p>対象地区の完成後の直接効果：{Object.entries(policy.effects).map(([k, n]) => `${view.metricLabels[k as GovMetric]} ${n > 0 ? "+" : ""}${number(n * (scale === 2 ? 1.8 : 1))}`).join("、")}</p><p className="gov-help">対象・規模によって支出と効果が変わります。工事完了までは満額の便益が生まれません。地区の状態と維持できる財源によって将来の成果が変わります。</p>{funding === "debt" && <p>固定金利 年{number(view.config.interestRate * 100)}%、{view.config.debtYears}年度で元本均等返済。年間返済額は継続税収の{Math.round(view.config.maxDebtServiceRatio * 100)}%以内。借入金は成果や税収に加算されません。</p>}</div>}
    {kind === "tax" && <p className="gov-help">税負担1段階につき年間税収が10変わり、家計のゆとりは3下がります。増税側は雇用にも1段階あたり−0.75。成立するまで現在の税制が続きます。</p>}
    {kind === "repeal" && <p className="gov-help">工事中でも支出済みのお金は戻りません。借入の返済も続きます。廃止時には初期支出の5%が追加で必要です。廃止には議会の可決が必要です。</p>}
    {!bill && view.governmentId === view.partyId && <label className="gov-check"><input type="checkbox" checked={priority} onChange={e => setPriority(e.target.checked)} />政府の優先枠で提出</label>}
    <p className="gov-help">{bill ? `修正すると賛否は未投票に戻り、全党が再確認します。締切の最後${view.config.freezeSeconds}秒は修正できません。` : `自党の通常枠使用 ${view.self.regularBillsUsed}件。待ち行列は各党2件まで。開始した審議は${view.config.debateSeconds}秒で採決します。保証枠の受付は運営開始から${timer(view.config.guaranteedSubmissionSeconds)}までです。`}</p>
    <button className="gov-primary" disabled={kind === "repeal" && !projectId}>{bill ? "修正を提出" : "議案を提出"}</button>{onDone && <button type="button" onClick={onDone}>閉じる</button>}
  </form></Panel>;
}
function ProposalText({ view, proposal }: { view: GovernanceView; proposal: PolicyProposal }) {
  if (proposal.kind === "tax") return <p>税負担の水準：{proposal.level === 0 ? "標準" : `${proposal.level > 0 ? "+" : ""}${proposal.level}段階`}</p>;
  if (proposal.kind === "repeal") { const project = view.projects.find(p => p.id === proposal.projectId); return <p>{project ? `${policyName(view, project.policyId)}・${districtName(view, project.districtId)}` : "対象事業"}を廃止</p>; }
  return <p>{policyName(view, proposal.policyId)} / {districtName(view, proposal.districtId)} / {proposal.scale === 1 ? "標準" : "拡充"} / {proposal.funding === "cash" ? "市の現金" : "借入"}</p>;
}
const proposalFieldLabels: Record<string, string> = { kind: "議案の種類", policyId: "政策", districtId: "対象地区", scale: "規模", funding: "財源", level: "税負担", projectId: "廃止する事業" };
function proposalChanges(previous: PolicyProposal, current: PolicyProposal) {
  return Object.entries(current).filter(([key, value]) => Object.entries(previous).find(([oldKey]) => oldKey === key)?.[1] !== value).map(([key]) => proposalFieldLabels[key] ?? "内容").join("・");
}
function Bill({ view, send, bill }: ViewProps & { bill: GovBillView }) {
  const [editing, setEditing] = useState(false);
  const debating = bill.status === "debating", frozen = bill.freezeAt !== null && view.elapsed >= bill.freezeAt;
  return <article className={`gov-bill ${debating ? "active" : ""}`}><div className="gov-bill-heading"><div><p className="gov-eyebrow"><PartyName view={view} id={bill.proposerId} />の議案 · 第{bill.revision}版{bill.priority ? " · 政府優先" : ""}</p><h3>{bill.title}</h3></div><strong>{debating ? `採決まで ${timer((bill.deadline ?? view.elapsed) - view.elapsed)}` : bill.status === "queued" ? "審議待ち" : bill.status === "passed" ? "可決" : bill.status === "rejected" ? "否決" : "撤回"}</strong></div><ProposalText view={view} proposal={bill.proposal} />
    <details className="gov-revision-history"><summary>本文の変更履歴（{bill.revisions.length}版）</summary>{[...bill.revisions].reverse().map((revision, index) => { const previous = bill.revisions[bill.revisions.length - index - 2]; return <div key={revision.revision}><h4>第{revision.revision}版{revision.revision === bill.revision ? "・現在の本文" : ""} <small>{timer(revision.at)}</small></h4>{previous && <p className="gov-help">変更した項目：{proposalChanges(previous.proposal, revision.proposal) || "変更なし"}</p>}<ProposalText view={view} proposal={revision.proposal} /></div>; })}</details>
    {debating && <><p className="gov-help">{frozen ? "本文は確定しました。投票は締切まで変更できます。" : `本文の修正期限まで ${timer((bill.freezeAt ?? view.elapsed) - view.elapsed)}。修正時は賛否を入れ直してください。`}</p><fieldset className="gov-vote"><legend>あなたの投票（採決までは非公開）</legend>{(Object.entries(votes) as [VoteChoice, string][]).map(([choice, label]) => <button type="button" key={choice} aria-pressed={bill.selfVote === choice} className={bill.selfVote === choice ? "selected" : ""} onClick={() => send({ type: "vote", billId: bill.id, revision: bill.revision, choice })}>{label}</button>)}<span>現在：{bill.selfVote ? votes[bill.selfVote] : "未投票"}</span></fieldset><details><summary>賛否を公に表明する</summary><p className="gov-help">住民や他党に伝える行動の約束です。実際の投票は別に行います。表明と異なる投票は信用に影響します。</p><div className="gov-inline">{(Object.entries(votes) as [VoteChoice, string][]).map(([choice, label]) => <button key={choice} onClick={() => send({ type: "announceVote", billId: bill.id, choice })}>{label}を表明</button>)}</div></details></>}
    {Object.keys(bill.announcements).length > 0 && <div className="gov-announcements">公開の表明：{Object.entries(bill.announcements).map(([id, choice]) => <span key={id}><PartyName view={view} id={id} /> {votes[choice]}　</span>)}</div>}
    {bill.votes && <div className="gov-announcements">採決結果：{Object.entries(bill.votes).map(([id, choice]) => <span key={id}><PartyName view={view} id={id} /> {votes[choice]}（{bill.seatWeights?.[id] ?? "—"}議席）　</span>)}</div>}{bill.resultMessage && <p>{bill.resultMessage}</p>}
    {bill.proposerId === view.partyId && (debating && !frozen) && <button onClick={() => setEditing(!editing)}>{editing ? "修正を閉じる" : "本文を修正"}</button>}
    {editing && debating && !frozen && <ProposalComposer key={`${bill.id}-${bill.revision}`} view={view} send={send} bill={bill} onDone={() => setEditing(false)} />}
  </article>;
}
function Bills({ view, send }: ViewProps) {
  const active = view.bills.filter(b => b.status === "debating"), queue = view.bills.filter(b => b.status === "queued");
  return <Panel title="審議中の議案"><p className="gov-help">同時に審議するのは最大2件。賛否は採決時に公開します。未投票・棄権は賛成に数えません。</p>{active.length ? active.map(b => <Bill key={b.id} view={view} send={send} bill={b} />) : <p>審議中の議案はありません。政策を提案して議会に届けましょう。</p>}<details open={queue.length > 0}><summary>審議を待つ議案（{queue.length}件）</summary>{queue.map(b => <Bill key={b.id} view={view} send={send} bill={b} />)}</details></Panel>;
}
function Projects({ view, send }: ViewProps) {
  const societyTime = Math.max(0, view.term - 1) * view.config.governingSeconds + (view.phase === "governing" ? view.phaseElapsed : view.phase === "finished" ? view.config.governingSeconds : 0);
  return <Panel title="継続している政策・工事">{!view.projects.length && <p>成立した事業はまだありません。</p>}{view.projects.map(p => <article className="gov-project" key={p.id}><div><h3>{policyName(view, p.policyId)}</h3><p>{districtName(view, p.districtId)}・{p.scale === 1 ? "標準" : "拡充"} · {p.completed ? "実施中" : `工事中・完成まで${timer(p.completesAt - societyTime)}`}</p><p className="gov-help">初期支出 {number(p.cost)} / 継続費用 {number(p.upkeep)} / 年度</p></div>{view.phase === "governing" && <button onClick={() => send({ type: "propose", proposal: { kind: "repeal", projectId: p.id } })}>廃止を提案</button>}</article>)}</Panel>;
}
function City({ view }: { view: GovernanceView }) {
  const f = view.city.forecast;
  return <><Panel title="街の暮らしと安全"><p className="gov-help">指標は0〜100。高いほど良い状態です。支持率や得点とは別の値です。</p><div className="gov-metrics">{Object.entries(view.city.metrics).map(([key, n]) => <div key={key}><span>{view.metricLabels[key as GovMetric]}</span><strong>{number(n)}</strong><meter min={0} max={100} value={n} aria-label={view.metricLabels[key as GovMetric]} /></div>)}</div><div className="gov-district-grid">{view.districts.map(d => <details key={d.id}><summary>{d.name}</summary>{Object.entries(d.metrics).map(([key, n]) => <p key={key}>{view.metricLabels[key as GovMetric]} <strong>{number(n)}</strong></p>)}</details>)}</div></Panel>
    <Panel title="将来の支払いを確かめる"><div className="gov-numbers"><div><span>市の現金</span><strong>{number(view.city.cash)}</strong></div><div><span>年間税収</span><strong>{number(view.city.revenue)}</strong></div><div><span>年間の基礎支出</span><strong>{number(view.city.baseExpense)}</strong></div><div><span>借入の残高</span><strong>{number(f.debt)}</strong></div><div><span>年間返済</span><strong>{number(f.annualRepayment)}</strong></div><div><span>年間の政策維持費</span><strong>{number(f.annualUpkeep)}</strong></div><div><span>返済後の年間収支</span><strong>{number(f.structuralBalance)}</strong></div></div><p className={f.affordable ? "gov-positive" : "gov-error"}>{f.affordable ? "現在の計画は支払いを維持できる見通しです。" : "将来の財源が不足します。政策の維持や財源を見直してください。"}</p><p className="gov-help">手元の貯蓄で一時的に赤字を補えても、返済が終わった後の年間収支がマイナスなら、そのままの規模では維持できません。この継続的な不足も得点の見通しに反映します。</p><p>維持できるサービスの割合 <strong>{number(f.coverage * 100)}%</strong> / 年間収支 {number(f.annualBalance)} / 最も少ない現金 {number(f.minCash)}</p><details open><summary>予測の前提</summary><ul>{f.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul><p className="gov-help">未成立の増税・追加借入・楽観的な成長を当てにしません。返済後も継続支出を保てるか確認します。将来の結果を保証する予測ではありません。</p></details><div className="gov-table-wrap"><table><caption>現在から先の財政見通し</caption><thead><tr><th>何年度先</th><th>税収</th><th>支出</th><th>返済</th><th>現金</th><th>維持率</th></tr></thead><tbody>{f.rows.map((r, i) => <tr key={i}><th>{r.year}年度後</th><td>{number(r.revenue)}</td><td>{number(r.expenses)}</td><td>{number(r.repayment)}</td><td>{number(r.cash)}</td><td>{number(r.coverage * 100)}%</td></tr>)}</tbody></table></div><details><summary>借入の返済予定（{view.city.loans.length}件）</summary>{view.city.loans.map(l => <p key={l.id}>残額 {number(l.remaining)} / 元本 {number(l.principal)} / 金利 {number(l.rate * 100)}% / 残り{l.yearsLeft}年度 / 毎年元本 {number(l.annualPrincipal)}</p>)}</details></Panel></>;
}
function Parties({ view }: { view: GovernanceView }) {
  return <Panel title="4党の情勢と公開目標"><div className="gov-party-grid">{view.parties.map(p => <article key={p.id} className="gov-party-card" style={{ "--party": p.color } as CSSProperties}><h3><PartyName view={view} id={p.id} />{p.id === view.partyId && <small> あなた</small>}</h3><p>{p.isNpc ? "コンピューター" : p.connected ? "接続中" : "切断中・復帰可能"}{view.coalition.includes(p.id) ? " · 連立参加" : ""}</p><div className="gov-numbers"><div><span>議席</span><strong>{p.seats}</strong></div><div><span>支持</span><strong>{number(p.support)}%</strong></div><div><span>成果見通し</span><strong>{number(p.scorePreview.score)}</strong></div></div><h4>{p.ideology.name}</h4><p>{p.ideology.description}</p><p className="gov-help">{Object.entries(p.ideology.weights).map(([m, w]) => `${view.metricLabels[m as GovMetric]} ${Math.round(w * 100)}%`).join(" / ")}</p><h4>重点公約</h4>{p.pledges.length ? p.pledges.map((x, i) => <p key={i}>{policyName(view, x.policyId)} · {districtName(view, x.districtId)} · {x.scale === 1 ? "標準" : "拡充"}</p>) : <p>公約なし</p>}<p className="gov-help">支持する代表：{p.supportFor ? <PartyName view={view} id={p.supportFor} /> : "支持先なし"}</p></article>)}</div><p className="gov-help">支持率は議席の確定値ではありません。40議席は有効な政党票に応じて配分されます。同数の端数は、対局ごとに決めた公平な抽選順で配ります。無支持・棄権もあるため支持率の合計が100%になるとは限りません。生活の改善や負担、公開の行動、公約の実現は次の選挙の支持に影響します。</p><details><summary>地区別の支持情勢を見る</summary><div className="gov-table-wrap"><table><caption>地区別の支持情勢（選挙中は30秒ごとに更新）</caption><thead><tr><th>地区</th>{view.parties.map(p => <th key={p.id}>{p.name}</th>)}</tr></thead><tbody>{view.districts.map(d => <tr key={d.id}><th>{d.name}</th>{view.parties.map(p => <td key={p.id}>{number(d.support[p.id] ?? 0)}%</td>)}</tr>)}</tbody></table></div></details></Panel>;
}
function Negotiations({ view, send }: ViewProps) {
  const [to, setTo] = useState<string[]>([]), [publicOffer, setPublic] = useState(false), [billId, setBill] = useState(""), [requestedVote, setVote] = useState<VoteChoice>("yes"), [conditionBillId, setConditionBill] = useState(""), [conditionVote, setConditionVote] = useState<VoteChoice>("yes"), [text, setText] = useState("");
  const otherParties = view.parties.filter(p => p.id !== view.partyId), bills = view.bills.filter(b => b.status === "queued" || b.status === "debating");
  const billOptions = <><option value="">指定なし</option>{bills.map(b => <option key={b.id} value={b.id}>{b.title}（第{b.revision}版）</option>)}</>;
  return <><Panel title="条件を添えて協力を求める"><p>相手に求める賛否と、その見返りに自党が約束する賛否を指定します。合意しても投票は自動で行われません。</p><p className="gov-important">コンピューターは指定された条件で判断します。短文の意味を読み取って行動することはありません。</p><form onSubmit={e => { e.preventDefault(); send({ type: "offer", to: publicOffer ? otherParties.map(p => p.id) : to, billId: billId || null, requestedVote, conditionBillId: conditionBillId || null, conditionVote, text }); }}>
    <label className="gov-check"><input type="checkbox" checked={publicOffer} onChange={e => setPublic(e.target.checked)} />全党に送る</label>{!publicOffer && <fieldset className="gov-recipients"><legend>私的に送る相手（複数選択可）</legend>{otherParties.map(p => <label className="gov-check" key={p.id}><input type="checkbox" checked={to.includes(p.id)} onChange={e => setTo(e.target.checked ? [...to, p.id] : to.filter(id => id !== p.id))} />{p.name}</label>)}</fieldset>}
    <div className="gov-inline"><label>相手に協力を求める議案<select value={billId} onChange={e => setBill(e.target.value)}>{billOptions}</select></label><label>相手に求める投票<select value={requestedVote} onChange={e => setVote(e.target.value as VoteChoice)}>{Object.entries(votes).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></label></div>
    <div className="gov-inline"><label>見返りとして自党が協力する議案<select value={conditionBillId} onChange={e => setConditionBill(e.target.value)}>{billOptions}</select></label><label>自党が約束する投票<select value={conditionVote} onChange={e => setConditionVote(e.target.value as VoteChoice)}>{Object.entries(votes).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></label></div>
    <label>添える短文（160文字まで）<textarea value={text} onChange={e => setText(e.target.value)} maxLength={160} rows={3} /></label><p className="gov-help">{text.length} / 160文字。最初は当事者だけに表示されます。送信後に「記録を全党に公開」を押すと公表できます。私的な約束は自動で住民に伝わりません。</p><button className="gov-primary" disabled={!publicOffer && to.length === 0}>協力を提案</button>
  </form></Panel><Panel title="届いた提案・送った提案">{!view.offers.length && <p>まだ交渉の記録はありません。</p>}{[...view.offers].reverse().map(o => <article className="gov-offer" key={o.id}><p className="gov-eyebrow">{o.published ? "全党に公開" : "当事者だけに表示"} · {timer(o.createdAt)}</p><h3><PartyName view={view} id={o.from} /> → {o.to.map(id => <span key={id}><PartyName view={view} id={id} /> </span>)}</h3><p>求める協力：{o.billId ? view.bills.find(b => b.id === o.billId)?.title ?? "議案" : "指定なし"}への{votes[o.requestedVote]}</p><p>見返りの約束：{o.conditionBillId ? `${view.bills.find(b => b.id === o.conditionBillId)?.title ?? "議案"}への${votes[o.conditionVote]}` : "指定なし"}</p>{o.text && <blockquote>{o.text}</blockquote>}<p className="gov-help">合意した党：{o.acceptedBy.map(id => view.parties.find(p => p.id === id)?.name).join("、") || "まだありません"}。合意と投票は別の操作です。</p><div className="gov-inline">{o.to.includes(view.partyId) && <><button onClick={() => send({ type: "respondOffer", offerId: o.id, accept: true })}>この条件に合意</button><button onClick={() => send({ type: "respondOffer", offerId: o.id, accept: false })}>合意しない</button></>}{!o.published && (o.from === view.partyId || o.to.includes(view.partyId)) && <button onClick={() => send({ type: "publishOffer", offerId: o.id })}>記録を全党に公開</button>}</div></article>)}</Panel></>;
}
function Record({ view }: { view: GovernanceView }) {
  const finished = view.bills.filter(b => !["queued", "debating"].includes(b.status));
  return <><Panel title="議会の決定"><p className="gov-help">採決済みの本文と投票は記録に残ります。</p>{finished.length ? [...finished].reverse().map(b => <Bill key={b.id} view={view} bill={b} send={() => {}} />) : <p>採決済みの議案はありません。</p>}</Panel><Panel title="市政の記録"><ol className="gov-event-list">{[...view.events].reverse().map((e, i) => <li key={i}><time>{timer(e.at)}</time><span>{e.text}</span></li>)}</ol></Panel></>;
}
function Results({ view }: { view: GovernanceView }) {
  return <><div className="gov-result-heading"><p className="gov-eyebrow">川瀬市・2期の政治運営を終えて</p><h1>2期の成果</h1><p className="gov-winners">{view.winners.map(id => view.parties.find(p => p.id === id)?.name).join("・")} {view.winners.length > 1 ? "が共同勝利" : "が勝利"}</p><p>各任期末に、対局開始時からどれだけ街を改善したかを評価しました。</p></div><div className="gov-party-grid">{[...view.parties].sort((a, b) => b.totalScore - a.totalScore).map(p => <Panel key={p.id} title={p.name} className={view.winners.includes(p.id) ? "gov-winner" : ""}><p>{p.ideology.name}</p><div className="gov-numbers"><div><span>第1期の得点</span><strong>{number(p.scores[0] ?? 0)}</strong></div><div><span>第2期の得点</span><strong>{number(p.scores[1] ?? 0)}</strong></div><div><span>合計</span><strong>{number(p.totalScore)}</strong></div></div><p className="gov-help">同点は共同勝利です。</p>{p.scoreHistory.map((score, index) => <details key={index}><summary>第{index + 1}期の得点内訳</summary><p>街の成果 {number(score.raw)} / 財源を踏まえた成果 {number(score.sustainable)} / 得点 {number(score.score)}</p>{Object.entries(p.ideology.weights).map(([metric, weight]) => <p key={metric}>{view.metricLabels[metric as GovMetric]}：評価対象 {number(score.metrics[metric as GovMetric])}（配点{Math.round(weight * 100)}%）</p>)}</details>)}</Panel>)}</div><Goals view={view} /><p className="gov-help">「市の状態・財政」「公開の記録」で街の変化、維持できる財源、成立政策と各党の投票を振り返れます。</p></>;
}
