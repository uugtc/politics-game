import { useEffect, useState, type ReactNode } from "react";
import { mayorIssues, mayorIssueLabels, mayorOrganizationEligible } from "@politics/content";
import type { MayorCommand, MayorPlayerView, MayorTask, MayorTaskKind } from "@politics/protocol";
import { staffing, workerCount, previewOrder, workEstimate } from "./campaign";
import ActionEffect from "./ActionEffect";
import { Portrait } from "./ElectionDesk";
import { contenders } from "./contenders";
import Icon, { DistrictIcon, type SymbolName } from "./Icon";
export const taskLabels: Record<MayorTaskKind, string> = {
  outreach: "地域活動",
  fundraise: "資金集め",
  poll: "公約調査",
  financeInvestigate: "相手の資金調査",
  fieldInvestigate: "相手の地域活動調査",
  advertise: "地域広告",
  bribe: "有権者買収",
};
export type Preset = { kind: "bribe"; id: string } | { kind: "fieldInvestigate" | "financeInvestigate" };
export type Panel = "tasks" | "policies" | "organizations" | "evidence" | "district";
export type Actor = "staff" | "candidate";
export const clock = (seconds: number) =>
  `${Math.floor(Math.max(0, seconds) / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(Math.max(0, seconds) % 60)
    .toString()
    .padStart(2, "0")}`;
type Send = (command: MayorCommand, label: string) => void;

const primary = ["outreach", "fundraise", "poll", "advertise"] as const;
const extra = ["financeInvestigate", "fieldInvestigate", "bribe"] as const;

export default function Operations({
  view,
  elapsed,
  selected: district,
  send,
  prefill,
  actor,
  setActor,
  status,
  locked,
}: {
  view: MayorPlayerView;
  elapsed: number;
  selected: string;
  send: Send;
  prefill: Preset | null;
  status: ReactNode;
  locked: boolean;
  actor: Actor;
  setActor: (actor: Actor) => void;
}) {
  const [personal, setPersonal] = useState<"speech" | "candidateFunds" | "recover">("speech");
  const [speech, setSpeech] = useState<(typeof mayorIssues)[number]>("employment");
  const [kind, setKind] = useState<MayorTaskKind>("outreach"),
    [count, setCount] = useState(20);
  const [issue, setIssue] = useState<(typeof mayorIssues)[number]>("employment"),
    [org, setOrg] = useState(view.catalog.organizations[0]!.id);
  useEffect(() => {
    if (prefill) {
      setKind(prefill.kind);
      if (prefill.kind === "bribe") setOrg(prefill.id);
    }
  }, [prefill]);
  const { free } = staffing(view, elapsed);
  const { upfront, perMinute, delay, resumed } = previewOrder(view, kind, district, issue, count);
  const target = view.districts.find((d) => d.id === district)!;
  const minimum = kind === "advertise" ? 5 : kind === "bribe" ? 10 : 1;
  const organization = view.catalog.organizations.find((o) => o.id === org)!;
  const invalidArea = kind === "bribe" && !organization.districts.includes(district);
  const invalidOrganization =
    kind === "bribe" &&
    (!mayorOrganizationEligible(organization, view.self.pledges) || view.self.blockedOrganizations.includes(org));
  const error = invalidOrganization
    ? "組織の公約・取引条件を確認"
    : invalidArea
      ? "この組織の対象地区を選択"
      : !Number.isInteger(count) || count < minimum
        ? minimum + "人以上の整数を指定"
        : count > free
          ? "待機人員が不足"
          : view.self.funds + 1e-8 < upfront
            ? "開始資金が不足"
            : kind === "bribe" && elapsed > view.catalog.illegalCutoff
              ? "受付終了"
              : "";
  const poll = view.self.polls.filter((p) => p.districtId === district).at(-1);
  const staff = actor === "staff";
  const active = view.self.action;
  const candidateDelay = Math.max(
    (active?.readyAt ?? 0) - elapsed,
    personal !== "recover" && district !== view.self.location ? view.catalog.movement : 0,
  );
  const candidateState = !active
    ? "待機中"
    : (active.readyAt > elapsed
        ? "移動中"
        : active.kind === "speech"
          ? "演説中"
          : active.kind === "fundraise"
            ? "集金中"
            : "回復中") +
      " " +
      clock(active.endsAt - elapsed);
  const topic = staff ? issue : speech;
  const special = !primary.some((id) => id === kind);
  const area =
    (staff && kind === "financeInvestigate") || (!staff && personal === "recover") ? "全市" : target.label;
  const reachLabel = staff ? kind : personal;
  const self = contenders(view).find((c) => c.self)!;
  const roleButtons = [
    ["candidate", "候補者", "候補者本人", candidateState],
    ["staff", "派遣", "スタッフ", "待機 " + free + "人"],
  ] as const;
  const actions: [typeof personal, SymbolName, string][] = [
    ["speech", "speech", "街頭演説"],
    ["candidateFunds", "fundraise", "資金集め"],
    ["recover", "recover", "信用回復"],
  ];
  const effect =
    reachLabel === "recover" ? null : (
      <ActionEffect
        view={view}
        district={district}
        issue={topic}
        kind={reachLabel}
        locked={locked}
        status={status}
        count={staff ? count : 1}
        delay={staff ? delay : candidateDelay}
        org={org}
      />
    );
  return (
    <aside className="campaign-orders" aria-label="選挙指示">
      <div className="order-place">
        <DistrictIcon id={area === "全市" ? "city" : district} />
        <strong>{area}</strong>
        {area === "全市" && <small>地区指定なし</small>}
      </div>
      <div className="role-picker">
        {roleButtons.map(([id, label, title, state]) => (
          <button key={id} aria-label={label} aria-pressed={actor === id} onClick={() => setActor(id)}>
            {id === "candidate" ? (
              <Portrait person={self} />
            ) : (
              <svg className="staff-symbol" aria-hidden="true" viewBox="0 0 64 64" fill="currentColor">
                {[15, 49, 32].map((x, i) => (
                  <g
                    key={x}
                    transform={"translate(" + x + " " + (i === 2 ? 5 : 11) + ")"}
                    opacity={i === 2 ? 1 : 0.62}
                  >
                    <circle cy="10" r="7" />
                    <path
                      d="M-10 32v-5q0-7 10-7t10 7v5M-5 26v19M5 26v19"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                  </g>
                ))}
              </svg>
            )}
            <span>
              <strong>{title}</strong>
              <small>{state}</small>
            </span>
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!staff) {
            send(
              {
                type: "mayorCandidate",
                kind: personal === "candidateFunds" ? "fundraise" : personal,
                districtId: district,
                issue: speech,
                repeat: true,
              },
              "候補者の活動を開始",
            );
            return;
          }
          if (error) return;
          send(
            {
              type: "mayorOrder",
              id: crypto.randomUUID(),
              kind,
              people: count,
              ...(kind === "financeInvestigate" ? {} : { districtId: district }),
              ...(kind === "outreach" || kind === "advertise" ? { issue } : {}),
              ...(kind === "bribe" ? { organizationId: org } : {}),
            },
            `${taskLabels[kind]}に配置`,
          );
        }}
      >
        {staff ? (
          <div className="action-picker" role="group" aria-label="活動を選択">
            {primary.map((id) => (
              <button type="button" key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>
                <Icon name={id} />
                {taskLabels[id]}
              </button>
            ))}
            <label className="extra-actions" data-active={special}>
              <Icon name={special ? "evidence" : "more"} />
              {special
                ? kind === "financeInvestigate"
                  ? "資金調査"
                  : kind === "fieldInvestigate"
                    ? "地域調査"
                    : "買収"
                : "その他 ▾"}
              <select
                aria-label="活動の種類"
                value={special ? kind : ""}
                onChange={(e) => setKind(e.target.value as MayorTaskKind)}
              >
                <option value="" disabled hidden>その他</option>
                {extra.map((id) => (
                  <option key={id} value={id}>
                    {taskLabels[id]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <div className="action-picker personal" role="group" aria-label="候補者の活動">
            {actions.map(([id, icon, label]) => (
              <button type="button" key={id} aria-pressed={personal === id} onClick={() => setPersonal(id)}>
                <Icon name={icon} />
                {label}
              </button>
            ))}
          </div>
        )}
        {["outreach", "advertise", "speech"].includes(reachLabel) && (
          <label className="topic-row">
            伝える争点
            <select
              aria-label={staff ? "伝える争点" : "演説の争点"}
              value={topic}
              onChange={(e) => (staff ? setIssue : setSpeech)(e.target.value as typeof issue)}
            >
              {mayorIssues.map((id) => (
                <option key={id} value={id}>
                  {mayorIssueLabels[id]}
                  {poll && "  ·  関心 " + Math.round(poll.weights[id] * 100) + "%"}
                </option>
              ))}
            </select>
          </label>
        )}
        {reachLabel === "bribe" && (
          <label className="topic-row">
            依頼先
            <select aria-label="依頼する組織" value={org} onChange={(e) => setOrg(e.target.value)}>
              {view.catalog.organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {staff ? (
          <div className="campaign-count">
            <label>
              配置人数
              <input
                aria-label="配置人数"
                type="number"
                min={minimum}
                max={Math.max(minimum, free)}
                value={count || ""}
                onChange={(e) => setCount(Number(e.target.value))}
              />
            </label>
            {[10, 20, 50].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={count === n}
                disabled={free < n}
                onClick={() => setCount(n)}
              >
                {n}人
              </button>
            ))}
            <button type="button" disabled={free < minimum} onClick={() => setCount(free)}>
              全員
            </button>
          </div>
        ) : (
          <div className="personal-state">
            {active ? (
              <>
                <strong>
                  {view.districts.find((d) => d.id === active.districtId)?.label ?? "全市"} · {candidateState}
                </strong>
                <button
                  type="button"
                  onClick={() => send({ type: "mayorCandidate", kind: "stop" }, "本人の活動を停止")}
                >
                  停止
                </button>
              </>
            ) : (
              <span>現在地　{view.districts.find((d) => d.id === view.self.location)?.label ?? "本部"}</span>
            )}
          </div>
        )}
        <div className="campaign-preview" aria-label="派遣プレビュー">
          <span>
            <Icon name="time" />
            準備 <b>{staff ? delay : candidateDelay}秒</b>
          </span>
          <span>
            <Icon name="wallet" />
            {staff ? "開始" : "費用"} <b>{staff ? upfront + "pt" : "無料"}</b>
          </span>
          <span>
            {staff ? "支出" : "繰返し"}{" "}
            <b>
              {staff
                ? perMinute.toFixed(2) + "pt/分"
                : (personal === "recover" ? view.catalog.recoverySeconds : 60) + "秒"}
            </b>
          </span>
        </div>
        {effect ?? (
          <div className="order-effect">
            <strong>
              信用　{view.self.credibility} → {Math.min(60, view.self.credibility + view.catalog.recoveryGain)}
            </strong>
            　上限60
          </div>
        )}
        {staff && resumed && <small>進捗を引き継ぎ、開始費は不要です</small>}
        <button className="mayor-primary campaign-submit" disabled={staff && !!error}>
          <Icon name="send" />
          {staff
            ? error || `${area}に${count}人を配置`
            : `${area}で${actions.find((a) => a[0] === personal)![2]}を開始`}
          {staff && !error && <span>残り{free - count}人</span>}
        </button>
      </form>
    </aside>
  );
}

export function Tasks({
  view,
  elapsed,
  send,
  taskId,
}: {
  view: MayorPlayerView;
  elapsed: number;
  send: Send;
  taskId: string;
}) {
  const tasks = [...view.self.tasks].sort((a, b) => Number(b.id === taskId) - Number(a.id === taskId));
  return (
    <section className="task-book">
      <h3>
        配置中 {staffing(view, elapsed).assigned}人　<small>人数変更で準備をやり直します</small>
      </h3>
      {tasks.length ? (
        tasks.map((t) => <TaskRow key={t.id} task={t} view={view} elapsed={elapsed} send={send} />)
      ) : (
        <p className="mayor-empty">進行中の任務はありません。</p>
      )}
    </section>
  );
}
function TaskRow({
  task,
  view,
  elapsed,
  send,
}: {
  task: MayorTask;
  view: MayorPlayerView;
  elapsed: number;
  send: Send;
}) {
  const actual = workerCount(task),
    [count, setCount] = useState(actual);
  useEffect(() => setCount(actual), [actual]);
  const research = view.self.research.find(
    (r) => r.key === `${task.kind}:${task.districtId ?? "all"}` || r.key === `bribe:${task.caseId}`,
  );
  const timed = ["poll", "financeInvestigate", "fieldInvestigate", "bribe"].includes(task.kind);
  const { remaining, progress: worked } = workEstimate(task.kind, actual, research);
  const progress =
    task.readyAt > elapsed
      ? (elapsed - task.startedAt) / Math.max(1, task.readyAt - task.startedAt)
      : timed
        ? worked
        : undefined;
  return (
    <article id={"campaign-task-" + task.id} tabIndex={-1} className="mayor-task">
      <div>
        <strong>{taskLabels[task.kind]}</strong>
        <span>
          {view.districts.find((d) => d.id === task.districtId)?.label ?? "全市"}
          {["outreach", "advertise"].includes(task.kind) ? ` · ${mayorIssueLabels[task.issue]}` : ""}
        </span>
        <small>
          {task.readyAt > elapsed
            ? `移動・準備 あと${task.readyAt - elapsed}秒`
            : task.kind === "bribe" && actual < 10
              ? "10人未満のため中断中"
              : timed
                ? `作業中 · 完了まで約${Math.max(0, remaining)}秒`
                : "活動中"}
          {task.hires.length ? ` · 追加人員${task.hires.reduce((n, h) => n + h.people, 0)}人を含む` : ""}
        </small>
        {progress !== undefined && (
          <progress aria-label={task.readyAt > elapsed ? "準備状況" : "作業進捗"} value={progress} max={1} />
        )}
      </div>
      <label>
        人数
        <input
          aria-label={`${taskLabels[task.kind]}の人数`}
          type="number"
          min={1}
          max={140}
          value={count}
          onChange={(e) => setCount(Number(e.target.value))}
        />
      </label>
      <button
        disabled={
          count === actual ||
          count > actual + staffing(view, elapsed).free ||
          !Number.isInteger(count) ||
          count < (task.kind === "bribe" ? 10 : task.kind === "advertise" ? 5 : 1)
        }
        onClick={() =>
          send(
            {
              type: "mayorOrder",
              id: task.id,
              kind: task.kind,
              people: count,
              ...(task.districtId ? { districtId: task.districtId } : {}),
              issue: task.issue,
              ...(task.organizationId ? { organizationId: task.organizationId } : {}),
            },
            "任務の人数を変更",
          )
        }
      >
        人数変更
      </button>
      <button
        className="mayor-text-button"
        onClick={() => send({ type: "mayorStop", id: task.id }, "任務を停止")}
      >
        停止
      </button>
    </article>
  );
}
