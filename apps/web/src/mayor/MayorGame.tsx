import { organizationStatus } from "./organizationStatus";
import OrganizationMark from "./OrganizationMark";
import { isMayorName, mayorNameLimit } from "@politics/protocol/mayor-name";
import { DistrictLabel } from "./DistrictLabel";
import { contenders } from "./contenders";
import { ElectionDesk } from "./ElectionDesk";
import MayorCrew, { districtOrder } from "./MayorCrew";
import { useState, type ReactNode } from "react";
import { mayorIssues, mayorIssueLabels } from "@politics/content";
import type { MayorCommand, MayorPlayerView, PlayerView } from "@politics/protocol";
import type { MatchConnection } from "../network/client";
import Pledges from "./Pledges";
import Operations, { clock, Tasks, type Panel, type Preset, type Actor } from "./Operations";
import { demographicProfile } from "./campaign";
import { Bulletin, CampaignHeader, useResourceEffects } from "./CampaignHeader";
import "./mayor.css";
import "./campaign.css";
import "./broadcast.css";
import "./console.css";
import GameDialog from "../components/GameDialog";
import Icon from "./Icon";
const money = (n: number) => n.toFixed(1);
const crimeLabel = (kind: string) =>
  kind === "funding" ? "秘密資金援助" : kind === "bribe" ? "有権者買収" : "違法動員";
const titles = {
  tasks: "任務",
  policies: "公約・調査",
  organizations: "組織",
  evidence: "不正調査",
  district: "地区情報",
};
type Props = {
  view: PlayerView;
  connection: Pick<MatchConnection, "send">;
  leaveMatch: () => void;
  debugControls?: ReactNode;

  locked?: boolean;
};
export default function MayorGame({
  view: outer,
  connection,
  leaveMatch,
  debugControls,

  locked = false,
}: Props) {
  const view = outer.mayor!;
  const ready = outer.candidates.find((c) => c.id === outer.candidateId)!.ready;
  const [alias, setAlias] = useState("");
  const valid = !alias.trim() || isMayorName(alias.trim());
  const [selected, setSelected] = useState(view.districts[0]!.id);
  const [prefill, setPrefill] = useState<Preset | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [actor, setActor] = useState<Actor>("staff");
  const [taskId, setTaskId] = useState("");
  const send = (command: MayorCommand, label: string) => connection.send(command, label);
  const campaign = outer.phase === "campaign";
  const effects = useResourceEffects(view, outer.elapsed);
  const status = <>{debugControls ?? "投票まで " + clock(outer.remaining)}{effects}</>;
  const counters = {
    tasks: view.self.tasks.length,
    policies: view.self.polls.length,
    organizations: view.self.contracts.filter((c) => !c.stopped).length,
    evidence: view.self.evidence.filter((e) => !e.published).length,
  };
  const identity = (
    <>
      <label className="alias">
        候補者名
        <input
          maxLength={mayorNameLimit}
          disabled={ready}
          aria-invalid={!valid}
          value={ready ? view.candidates.find((c) => c.id === view.self.id)!.name : alias}
          placeholder="任意・対戦相手に公開"
          onChange={(e) => setAlias(e.target.value)}
        />
      </label>
      {!valid && <small role="alert">文字・数字・空白・中点で8文字以内</small>}
    </>
  );
  const inspect = (section: string) => {
    if (section === "candidate") {
      setActor("candidate");
      return;
    }
    setTaskId(section.startsWith("task-") ? section.slice(5) : "");
    setPanel("tasks");
  };

  return (
    <main className={campaign ? "mayor-game campaign" : "mayor-game"}>
      {campaign ? (
        <CampaignHeader effects={effects} timer={debugControls} view={view} remaining={outer.remaining} elapsed={outer.elapsed} seats={outer.candidates} />
      ) : (
        <header className="mayor-header">
          <div>
            <span className="mayor-eyebrow">KAWASE MAYORAL ELECTION</span>
            <h1>
              川瀬市長選 <small>生活と未来を選ぶ20分</small>
            </h1>
            {outer.phase === "preparation" && (
              <p className="mayor-prep-roster">
                {contenders(view, outer.candidates).map((c) => (
                  <span key={c.id}>
                    {c.name}
                    {c.self && <span className="desk-self">自分</span>}
                    {c.bot && <span className="desk-self">bot</span>}
                  </span>
                ))}
              </p>
            )}
          </div>
          {outer.phase === "preparation" && debugControls ? (
            debugControls
          ) : (
            <div className="mayor-timer">
              <span>
                {outer.phase === "preparation"
                  ? "公約の準備"
                  : outer.phase === "finished"
                    ? "投票終了"
                    : "投票まで"}
              </span>
              <strong>
                {clock(outer.phase === "preparation" ? outer.preparationRemaining : outer.remaining)}
              </strong>
            </div>
          )}
        </header>
      )}
      {outer.phase === "preparation" ? (
        <Pledges
          view={view}
          identity={identity}
          invalidName={!valid}
          preparation
          ready={ready}
          onSave={(pledges) => {
            send(
              { type: "mayorPledges", pledges, ...(alias.trim() ? { name: alias.trim() } : {}) },
              "重点公約を確定",
            );
            connection.send({ type: "ready" }, "準備完了");
          }}
        />
      ) : outer.phase === "finished" ? (
        <MayorResults view={view} outer={outer} leaveMatch={leaveMatch} />
      ) : (
        <>
          <div className="campaign-toolbar">
            <Bulletin send={send} view={view} elapsed={outer.elapsed} />
            <nav aria-label="選挙本部">
              {(["tasks", "policies", "organizations", "evidence"] as const).map((id) => (
                <button
                  key={id}
                  onClick={() => {
                    setTaskId("");
                    setPanel(id);
                  }}
                  aria-haspopup="dialog"
                >
                  <Icon name={id} />
                  {titles[id]} {!!counters[id] && <b>{counters[id]}</b>}
                </button>
              ))}
            </nav>
          </div>
          <div className="campaign-board">
            <Districts
              elapsed={outer.elapsed}
              view={view}
              selected={selected}
              onSelect={setSelected}
              onDetails={(id) => {
                setSelected(id);
                setPanel("district");
              }}
              onInspect={inspect}
            />
            <Operations
              view={view}
              elapsed={outer.elapsed}
              selected={selected}
              send={send}
              prefill={prefill}
              actor={actor}
              setActor={setActor}
              locked={locked}
              status={status}
            />
          </div>
          <GameDialog
            open={panel === "policies"}
            title={titles.policies}
            onClose={() => setPanel(null)}
            status={status}
            locked={locked}
          >
            <Pledges
              view={view}
              district={panel === "policies" ? selected : undefined}
              preparation={false}
              ready={false}
              onSave={(pledges) => send({ type: "mayorPledges", pledges }, "公約変更を準備")}
            />
          </GameDialog>
          <GameDialog
            open={panel !== null && panel !== "policies"}
            title={
              panel === "district"
                ? view.districts.find((d) => d.id === selected)!.label + "の有権者"
                : panel
                  ? titles[panel]
                  : "選挙本部"
            }
            onClose={() => setPanel(null)}
            status={status}
            locked={locked}
          >
            {panel === "district" && (
              <DistrictDetails view={view} selected={selected} onPoll={() => setPanel("policies")} />
            )}
            {panel === "tasks" && <Tasks view={view} elapsed={outer.elapsed} send={send} taskId={taskId} />}
            {panel === "organizations" && (
              <Organizations
                view={view}
                elapsed={outer.elapsed}
                selected={selected}
                send={send}
                onBribe={(id) => {
                  setPrefill({ kind: "bribe", id });
                  setActor("staff");
                  setPanel(null);
                }}
              />
            )}
            {panel === "evidence" && (
              <section className="mayor-panel investigation">
                <h2><Icon name="evidence" /> 相手陣営の不正調査・告発</h2>
                <div className="investigate-options">
                  {(["financeInvestigate", "fieldInvestigate"] as const).map((kind) => (
                    <button
                      key={kind}
                      onClick={() => {
                        setPrefill({ kind });
                        setActor("staff");
                        setPanel(null);
                      }}
                    >
                      <Icon name={kind === "financeInvestigate" ? "wallet" : "district"} />
                      {kind === "financeInvestigate"
                        ? "全市の秘密資金を調査"
                        : "選択地区の買収・違法動員を調査"}{" "}
                      ›
                    </button>
                  ))}
                </div>
                <p>
                  通常寄付の累計 {money(view.self.donations)}pt ／ 残債務 {money(view.self.debt)}pt
                </p>
                {view.self.evidence.length === 0 && (
                  <p className="mayor-empty">調査で証拠をつかむと、ここから告発できます。</p>
                )}
                {view.self.evidence.map((e) => (
                  <article className="mayor-evidence" key={e.id}>
                    <div>
                      <strong>{crimeLabel(e.kind)}</strong>
                      <p>
                        {e.organizationId
                          ? view.catalog.organizations.find((o) => o.id === e.organizationId)?.label
                          : view.districts.find((d) => d.id === e.districtId)?.label}{" "}
                        · 調査範囲 {clock(e.from)}〜{clock(e.through)}
                      </p>
                      <small>確認した金額 {money(e.principal)}pt</small>
                    </div>
                    <button
                      className="mayor-primary"
                      disabled={e.published}
                      onClick={() => send({ type: "mayorPublish", evidenceId: e.id }, "証拠を公表")}
                    >
                      {e.published ? "公表済み" : "証拠を公表して告発"}
                    </button>
                  </article>
                ))}
                {view.self.surveyed.map((r) => (
                  <p className="mayor-note" key={r.key}>
                    {r.key.startsWith("finance")
                      ? "資金調査"
                      : r.key.startsWith("poll")
                        ? "公約調査"
                        : "地域活動調査"}
                    ：{clock(r.through)}まで確認。以後の行為は未調査です。
                  </p>
                ))}
                <h3>未確認の通知</h3>
                {view.self.notices.map((n) => (
                  <p key={n.id}>
                    {clock(n.at)} {n.text}{" "}
                    <button onClick={() => send({ type: "mayorDismiss", id: n.id }, "通知を確認")}>確認</button>
                  </p>
                ))}
                <h3>選挙戦の履歴</h3>
                <ol className="mayor-log">
                  {outer.timeline
                    .slice(-60)
                    .reverse()
                    .map((n, i) => (
                      <li key={`${n.at}-${i}`}>
                        <time>{clock(n.at)}</time>
                        {n.message}
                      </li>
                    ))}
                </ol>
              </section>
            )}
          </GameDialog>
        </>
      )}
    </main>
  );
}
function Districts({
  elapsed,
  view,
  selected,
  onSelect,
  onDetails,
  onInspect,
}: {
  onInspect: (section: string) => void;
  elapsed: number;
  view: MayorPlayerView;
  selected: string;
  onDetails: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="campaign-map" aria-label="川瀬市の選挙地図">
      <div className="mayor-districts">
        <img src="/mayor/kawase.webp" alt="" className="mayor-landscape" />
        {districtOrder.map((id) => {
          const d = view.districts.find((entry) => entry.id === id)!;
          return (
            <div className="map-tile" key={d.id}>
              <button
                className={"choose-area" + (d.id === selected ? " selected" : "")}
                onClick={() => onSelect(d.id)}
                aria-pressed={d.id === selected}
                aria-labelledby={"label-" + d.id}
              />
              <DistrictLabel view={view} district={d} elapsed={elapsed} onDetails={() => onDetails(d.id)} />
            </div>
          );
        })}
        <MayorCrew view={view} elapsed={elapsed} onInspect={onInspect} />
      </div>
    </section>
  );
}
function DistrictDetails({
  view,
  selected,
  onPoll,
}: {
  onPoll: () => void;
  view: MayorPlayerView;
  selected: string;
}) {
  const district = view.districts.find((d) => d.id === selected)!;
  const poll = view.self.polls.filter((p) => p.districtId === selected).at(-1);
  const { breakdown, standout } = demographicProfile(view, district);
  return (
    <section className="voters">
      <button className="district-poll" onClick={onPoll}>
        <Icon name="poll" />
        {poll ? (
          <>
            関心上位 · {clock(poll.at)}　
            {[...mayorIssues]
              .sort((a, b) => poll.weights[b] - poll.weights[a])
              .slice(0, 2)
              .map((i) => mayorIssueLabels[i] + " " + Math.round(poll.weights[i] * 100) + "%")
              .join(" ／ ")}
            　全結果 ›
          </>
        ) : (
          "関心度は未調査 · 公約・調査を開く ›"
        )}
      </button>
      <div className="district-report">
        {contenders(view).map((c) => {
          const slots = c.advertisements.filter((a) => a.districtId === district.id).length;
          return (
            <div key={c.id}>
              <strong style={{ color: c.color }}>
                {c.name}
                {c.self && "（自分）"}　{Math.round(district.support[c.id]! * 100)}%
              </strong>
              {!c.self && <span>活動量　{district.activity[c.id]}</span>}
              <span>広告　{slots}枠</span>
              {c.speech?.districtId === district.id && <span>演説　{mayorIssueLabels[c.speech.issue]}</span>}
            </div>
          );
        })}
        <div>無支持　{Math.round(district.abstention * 100)}%</div>
      </div>
      <h3>
        有権者 {Math.round(district.population).toLocaleString()}人 · {standout.label} {standout.percent}%（全市比
        +{standout.gap.toFixed(1)}pt）
      </h3>
      {breakdown.map((group, i) => (
        <div className="voter-group" key={i}>
          {group.map((g) => (
            <span key={g.label}>
              {g.label} <b>{g.percent}%</b>
            </span>
          ))}
        </div>
      ))}
      <p>
        雇用者は会社員と短時間・有期就労者の合計。支持率1ポイントは約{Math.round(district.population / 100)}
        票です。
      </p>
      <h3>自陣営の認知度 {(district.selfReach.awareness * 100).toFixed(1)}% · 争点別の理解度</h3>
      <div className="understanding">
        {mayorIssues.map((id) => (
          <span key={id}>
            {mayorIssueLabels[id]} <b>{(100 * district.selfReach.understanding[id]).toFixed(1)}%</b>
            <progress max={1} value={district.selfReach.understanding[id]} />
          </span>
        ))}
      </div>
    </section>
  );
}
function Organizations({
  view,
  elapsed,
  selected,
  send,
  onBribe,
}: {
  view: MayorPlayerView;
  elapsed: number;
  selected: string;
  send: (c: MayorCommand, label: string) => void;
  onBribe: (id: string) => void;
}) {
  const [district, setDistrict] = useState(selected);
  const [choice, setChoice] = useState(view.catalog.organizations[0]!.id);
  const policy = (id: string) => view.catalog.policies.find((p) => p.id === id)?.label ?? id;
  const hireReason = elapsed > view.catalog.illegalCutoff ? "受付終了"
    : view.self.hires.reduce((n, h) => n + h.people, 0) + view.catalog.hireSize > view.catalog.additionalLimit
      ? "動員上限" : view.self.funds < view.catalog.hireCost ? "資金不足" : "";
  const organizations = view.catalog.organizations.map((org) => ({
    org, ...organizationStatus(view, org, elapsed),
  }));
  return (
    <div className="policy-layout organization-desk">
      <div className="issue-list org-list">
        {organizations.map(({ org, status }) => (
          <button key={org.id} aria-label={org.label} aria-pressed={choice === org.id} onClick={() => setChoice(org.id)}>
            <OrganizationMark id={org.id} />
            {org.label}
            <b data-state={status}>{status}</b>
          </button>
        ))}
        <button aria-pressed={choice === "hire"} onClick={() => setChoice("hire")}>
          <OrganizationMark id="hire" />
          違法動員
          <b data-state={hireReason || "動員可"}>{hireReason || "動員可"}</b>
        </button>
      </div>
      {choice !== "hire" ? (
        <section className="mayor-panel">
          <div>
            {organizations
              .filter(({ org }) => org.id === choice)
              .map(({ org, contract, eligible, restriction, wait }) => {
                const adopted = (id: string) => view.self.pledges.includes(id);
                const required = org.requiredAny.some(adopted);
                const conflict = org.forbidden.some(adopted);
                return (
                  <article key={org.id} className="mayor-organization">
                    <h3>
                      <OrganizationMark id={org.id} />
                      {org.label}
                    </h3>
                    <p>{org.description}</p>
                    <div className="org-conditions">
                      {org.requiredAny.length > 0 && (
                        <div data-ok={required}>
                          <strong>{required ? "✓" : "×"} 必要公約{org.requiredAny.length > 1 && "（いずれか）"}</strong>
                          {org.requiredAny.map((id) => (
                            <span key={id} data-adopted={adopted(id)}>{adopted(id) ? "✓ " : "○ "}{policy(id)}</span>
                          ))}
                        </div>
                      )}
                      {org.forbidden.length > 0 && (
                        <div data-ok={!conflict}>
                          <strong>{conflict ? "× 抵触中" : "✓ 抵触なし"}</strong>
                          {org.forbidden.map((id) => (
                            <span key={id} data-adopted={adopted(id)}>{policy(id)}と両立不可</span>
                          ))}
                        </div>
                      )}
                    </div>
                    {org.publicSupport && (
                      <p className="public-aid" data-active={eligible}>
                        <b>{eligible ? "公開支援中" : "公開支援なし"}</b> · 条件達成で所属住民への接触量 +4%（合計上限12%）· 契約不要
                      </p>
                    )}
                    <div className="secret-deal">
                      <span className="confidential">秘密取引</span>
                      <strong>
                        最大{org.amount * org.payments}pt{" "}
                        <small>
                          （{org.amount}pt × {org.payments}回）
                        </small>
                      </strong>
                      <p className="mayor-note">
                        支給間隔{org.interval}秒 · 摘発時 信用−{org.penalty}・受領額返還
                        <br />
                        買収の接点：
                        {org.districts.map((id) => view.districts.find((d) => d.id === id)?.label).join("・")}
                      </p>
                      {contract ? (
                        <>
                          <span className={`mayor-tag ${contract.stopped ? "stopped" : ""}`}>
                            {contract.stopped ? `停止：${contract.reason}` : "契約中"}
                          </span>
                          <p>
                            受領 {contract.payments * org.amount}pt / {contract.payments}回
                            {!contract.stopped && contract.payments < org.payments
                              ? ` · 次回まで${clock(contract.acceptedAt + contract.payments * org.interval - elapsed)}`
                              : ""}
                          </p>
                          {!contract.stopped && (
                            <button
                              onClick={() =>
                                send({ type: "mayorEndDeal", organizationId: org.id }, "秘密契約を解約")
                              }
                            >
                              契約を解約する
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          className="mayor-primary"
                          aria-label={`${org.label}と秘密契約`}
                          disabled={!!restriction || wait > 0}
                          onClick={() => send({ type: "mayorDeal", organizationId: org.id }, "秘密契約を締結")}
                        >
                          {restriction ? "秘密契約 · " + restriction : wait ? "契約まで " + clock(wait) : "秘密契約を結ぶ"}
                        </button>
                      )}
                      <button disabled={!!restriction} onClick={() => onBribe(org.id)}>
                        {restriction ? "買収 · " + restriction : "買収の派遣設定へ ›"}
                      </button>
                      <small>複数契約可 · 解約後も受領の証拠は残ります</small>
                    </div>
                  </article>
                );
              })}
          </div>
        </section>
      ) : (
        <section className="mayor-panel">
          <h2>
            <OrganizationMark id="hire" />
            違法な追加人員
          </h2>
          <p>
            登録された通常枠100人を秘密裏に超えて動員します。20人ごとに{view.catalog.hireCost}
            pt、準備60秒、利用180秒、最大40人です。
          </p>
          <p className="mayor-risk">
            追加人員は待機中も毎分{(20 * view.catalog.staffCost * 2).toFixed(1)}
            pt／20人。任務の費用は別途必要です。摘発で退出し、信用−20・{view.catalog.hireCost + 10}
            ptの金銭処分があります。
          </p>
          <label>
            募集・管理拠点
            <select aria-label="募集・管理拠点" value={district} onChange={(e) => setDistrict(e.target.value)}>
              {view.districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="mayor-primary"
            disabled={!!hireReason}
            onClick={() => send({ type: "mayorHire", districtId: district }, "違法な人員追加を準備")}
          >
            {hireReason || "追加20人を準備する"}
          </button>
          {view.self.hires.map((h) => (
            <p key={h.id}>
              {h.people}人 · {view.districts.find((d) => d.id === h.districtId)?.label} ·{" "}
              {h.startsAt > elapsed
                ? `準備完了まで${clock(h.startsAt - elapsed)}`
                : `退出まで${clock(h.endsAt - elapsed)}`}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
function MayorResults({
  view,
  outer,
  leaveMatch,
}: {
  view: MayorPlayerView;
  outer: PlayerView;
  leaveMatch: () => void;
}) {
  const result = outer.result;
  return (
    <section className="mayor-results">
      <ElectionDesk view={view} result={result} />
      <h2>選挙戦の振り返り</h2>
      <div className="mayor-organization-grid">
        {view.review?.map((c) => (
          <article className="mayor-panel" key={c.id}>
            <h3>
              {c.id === view.self.id
                ? "自分の陣営"
                : view.candidates.find((person) => person.id === c.id)?.name + "の陣営"}
            </h3>
            <p>
              通常寄付 {money(c.donations)}pt ／ 秘密援助 {money(c.funding)}pt
              <br />
              活動支出 {money(c.spent)}pt ／ 残資金 {money(c.funds)}pt
              <br />
              残債務 {money(c.debt)}pt ／ 最終信用 {c.credibility}
            </p>
            <p>
              事件 {c.cases.length}件・摘発 {c.cases.filter((x) => x.exposed).length}件
            </p>
            {c.contracts.map((contract) => (
              <p key={contract.organizationId}>
                {view.catalog.organizations.find((o) => o.id === contract.organizationId)?.label}：
                {contract.payments}回受領／{contract.reason ?? "支給条件を維持"}
              </p>
            ))}
          </article>
        ))}
      </div>
      <button className="mayor-primary" onClick={leaveMatch}>
        ロビーに戻る
      </button>
    </section>
  );
}
