import type { CampaignNotice } from "./useCampaignNotices";
import { useState } from "react";
import GameDialog from "./GameDialog";
import type {
  ActionKind,
  ActionRequest,
  Issue,
  PlayerView,
  SlotId,
  SlotView,
} from "@politics/protocol";
import type { MatchConnection, PendingCommand } from "../network/client";

const ISSUES: Record<Issue, string> = {
  development: "まちづくり",
  transit: "公共交通",
  service: "生活サービス",
};
const ACTIONS: Record<ActionKind, string> = {
  speech: "街頭演説",
  fundraise: "資金集め",
  outreach: "地域活動",
  advertise: "地域広告",
  poll: "公約調査",
  investigate: "不正調査",
  recover: "信頼回復",
};
const CREW: {
  id: SlotId;
  label: string;
  icon: string;
  actions: ActionKind[];
}[] = [
  {
    id: "candidate",
    label: "候補者本人",
    icon: "🎤",
    actions: ["speech", "fundraise", "recover"],
  },
  {
    id: "staff1",
    label: "スタッフ 1班",
    icon: "🤝",
    actions: ["outreach", "poll", "investigate"],
  },
  {
    id: "staff2",
    label: "スタッフ 2班",
    icon: "🔎",
    actions: ["outreach", "poll", "investigate"],
  },
  { id: "advertising", label: "広告枠", icon: "📣", actions: ["advertise"] },
];
interface Draft {
  kind: ActionKind;
  districtId: string;
  issue: Issue;
  targetId: string;
  repeat: boolean;
  intensity: "standard" | "focused";
}
const usesDistrict = (kind: ActionKind) =>
  ["speech", "outreach", "poll", "advertise"].includes(kind);
const usesIssue = (kind: ActionKind) =>
  ["speech", "outreach", "advertise"].includes(kind);
const canRepeat = (kind: ActionKind) =>
  kind === "speech" || kind === "fundraise";
const sameActivity = (
  current: NonNullable<SlotView["action"]>,
  next: ActionRequest,
) =>
  current.kind === next.kind &&
  (current.districtId ?? undefined) === next.districtId &&
  (current.issue ?? undefined) === next.issue &&
  (current.targetId ?? undefined) === next.targetId &&
  Boolean(current.repeat) === Boolean(next.repeat) &&
  (current.kind !== "advertise" ||
    (current.intensity === "focused" ? "focused" : "standard") ===
      (next.intensity === "focused" ? "focused" : "standard"));

export default function ActionPanel({
  view,
  connection,
  districtId,
  pending = [],
  completionNotices = [],
  onCompletion,
}: {
  view: PlayerView;
  connection: MatchConnection;
  districtId: string;
  pending?: PendingCommand[];
  completionNotices?: CampaignNotice[];
  onCompletion?: (notice: CampaignNotice) => void;
}) {
  const [selected, setSelected] = useState<SlotId>("candidate");
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<SlotId, Draft>>(() => {
    const base = {
      districtId,
      issue: view.self.focus,
      targetId:
        view.candidates.find((c) => c.id !== view.candidateId)?.id ?? "",
      repeat: false,
      intensity: "standard" as const,
    };
    return {
      candidate: { ...base, kind: "speech" },
      staff1: { ...base, kind: "outreach" },
      staff2: { ...base, kind: "poll" },
      advertising: { ...base, kind: "advertise" },
    };
  });
  const crew = CREW.find((c) => c.id === selected)!;
  const slot = view.self.slots[selected];
  const draft = drafts[selected];
  const changeDraft = (patch: Partial<Draft>) =>
    setDrafts((current) => ({
      ...current,
      [selected]: { ...current[selected], ...patch },
    }));
  const districtName = (id?: string | null) =>
    view.catalog.districts.find((d) => d.id === id)?.label ?? "陣営本部";
  const candidateName = (id?: string) =>
    view.candidates.find((c) => c.id === id)?.name ?? "対戦相手";
  const request: ActionRequest = {
    kind: draft.kind,
    ...(usesDistrict(draft.kind) ? { districtId: draft.districtId } : {}),
    ...(usesIssue(draft.kind) ? { issue: draft.issue } : {}),
    ...(draft.kind === "investigate" ? { targetId: draft.targetId } : {}),
    ...(canRepeat(draft.kind) ? { repeat: draft.repeat } : {}),
    ...(draft.kind === "advertise" ? { intensity: draft.intensity } : {}),
  };
  const actionName = (action: ActionRequest) =>
    action.kind === "advertise" && action.intensity === "focused"
      ? "集中広告"
      : ACTIONS[action.kind];
  const summary = (action: ActionRequest) =>
    [
      actionName(action),
      action.districtId ? districtName(action.districtId) : null,
      action.issue ? ISSUES[action.issue] : null,
      action.targetId ? `${candidateName(action.targetId)}を調査` : null,
      action.repeat ? "反復あり" : null,
    ]
      .filter(Boolean)
      .join(" · ");
  const activityStatus = (s: SlotView, id: SlotId) =>
    !s.action
      ? "待機中"
      : s.action.stage === "moving"
        ? id === "advertising"
          ? "掲載準備中"
          : "移動中"
        : `${actionName(s.action)} 実行中`;
  const remaining = (s: SlotView) =>
    s.action?.endsAt == null
      ? "継続中"
      : `残り ${formatTime(Math.max(0, s.action.endsAt - view.elapsed))}`;
  const progress = (s: SlotView) =>
    s.action?.endsAt == null
      ? 0
      : Math.max(
          0,
          Math.min(
            100,
            ((view.elapsed - s.action.startedAt) /
              Math.max(1, s.action.endsAt - s.action.startedAt)) *
              100,
          ),
        );
  const busy = pending.some(
    (p) =>
      p.label.startsWith(`${crew.label}：`) &&
      (p.status === "sending" || p.status === "accepted"),
  );
  const invalidTarget =
    draft.kind === "investigate" &&
    !view.candidates.some(
      (c) => c.id === draft.targetId && c.id !== view.candidateId,
    );
  const moving = slot.action?.stage === "moving";
  const runningSameOrder =
    !!slot.action &&
    slot.action.stage === "working" &&
    sameActivity(slot.action, request);
  const startLabel = !slot.action
    ? `${actionName(request)}を開始`
    : moving
      ? `${selected === "advertising" ? "準備後" : "到着後"}に${actionName(request)}`
      : runningSameOrder
        ? `${actionName(request)}を実行中`
        : `中断して${actionName(request)}`;
  const queueAllowed = !!slot.action && slot.action.endsAt !== null && !moving;
  const costs = view.catalog.costs,
    timings = view.catalog.timings,
    offer = view.self.fundraising,
    focusedDraft = draft.kind === "advertise" && draft.intensity === "focused";
  const details: Record<ActionKind, string> = {
    speech: `${costs.speech}pt · ${timings.speech}秒`,
    fundraise: `完了時 +${offer.nextIncome}pt（次の秒に開始した場合） · ${timings.fundraise}秒`,
    recover: `${costs.recover}pt · ${timings.recover}秒`,
    outreach: `${costs.staffPerMinute}pt/分 · 停止するまで継続`,
    poll: `${costs.poll}pt · ${timings.poll}秒`,
    investigate: `${costs.investigate}pt · ${timings.investigate}秒`,
    advertise: focusedDraft
      ? `${costs.focusedAdPerMinute}pt/分 · ${timings.focusedAd}秒で停止 · 接触量${costs.focusedAdContact}（通常${costs.adContact}）`
      : `${costs.adPerMinute}pt/分 · 停止するまで継続 · 接触量${costs.adContact}`,
  };
  const effects: Record<ActionKind, string> = {
    speech: "地区での認知と、公約への理解を広げます。",
    fundraise:
      "適法な個人献金などをまとめた通常の調達です。完了したときだけ入り、短時間に繰り返すと減ります。未申告の団体援助とは別です。",
    recover: "候補者の信用を少し回復します。",
    outreach: "地域の人と接点をつくり、認知と公約への理解を広げます。",
    poll: "この地区が重視する争点と、各公約への賛否を調べます。",
    investigate: "調査開始時点までの、相手の援助受領記録を調べます。",
    advertise: focusedDraft
      ? "短い時間だけ接触を強めます。終わると掲載は止まり、通常広告には戻りません。不人気な公約を強く知らせる不利と、認知・理解の頭打ちは残ります。"
      : "広告を掲載し、地区での認知と公約への理解を広げます。止めるまで継続します。",
  };
  const send = (queued: boolean) => {
    const action =
      queued && canRepeat(request.kind)
        ? { ...request, repeat: false }
        : request;
    connection.send(
      { type: queued ? "queueAction" : "startAction", slot: selected, action },
      `${crew.label}：${summary(action)}を${queued ? "1回だけ予約" : "開始"}`,
      selected,
    );
  };

  return (
    <section className="action-panel" aria-labelledby="action-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">CAMPAIGN CREW</p>
          <h2 id="action-title">陣営の行動</h2>
        </div>
        <span className="count-pill">4つの担当</span>
      </div>
      <div className="crew-roster" aria-label="担当を選ぶ">
        {CREW.map((c) => {
          const s = view.self.slots[c.id];
          return (
            <button
              key={c.id}
              className={`crew-card ${selected === c.id ? "selected" : ""} ${s.action ? "is-active" : ""}`}
              aria-label={`${c.label}の指示を編集`}
              aria-describedby={`${c.id}-status`}
              aria-pressed={selected === c.id}
              onClick={() => {
                setSelected(c.id);
                setEditing(true);
              }}
            >
              <span className="crew-card-heading">
                <span className="crew-icon" aria-hidden="true">
                  {c.icon}
                </span>
                <b>{c.label}</b>
                {completionNotices.some(n => n.slotId === c.id) && <small className="notice-badge">調査完了</small>}
              </span>
              <span className="crew-summary">
                <span id={`${c.id}-status`} className="order-status">
                  {activityStatus(s, c.id)}
                </span>
                <span className="crew-location">
                  {s.action?.districtId
                    ? `${s.action.stage === "moving" ? "→ " : ""}${districtName(s.action.districtId)}`
                    : districtName(s.location)}
                </span>
                {s.action && <span>{remaining(s)}</span>}
                {s.queued && (
                  <span className="crew-queue">
                    予約：{actionName(s.queued)}
                  </span>
                )}
              </span>
              {s.action?.endsAt != null && (
                <progress
                  className="crew-progress"
                  max={100}
                  value={progress(s)}
                  aria-label={`${c.label}の活動の進行状況`}
                />
              )}
            </button>
          );
        })}
      </div>
      {completionNotices.length > 0 && <div className="crew-completions">{completionNotices.slice(0, 3).map(notice =>
        <button key={notice.id} onClick={() => onCompletion?.(notice)}>{CREW.find(c => c.id === notice.slotId)?.label}：調査結果を見る →</button>
      )}</div>}

      <GameDialog
        open={editing}
        title="陣営への指示"
        onClose={() => setEditing(false)}
        locked={!connection.getSnapshot().connected}
      >
        <section
          className="order-workspace slot-card"
          aria-label={`${crew.label}の指示`}
        >
          <div className="order-heading">
            <span className="crew-icon" aria-hidden="true">
              {crew.icon}
            </span>
            <div className="order-heading-text">
              <h3>{crew.label}</h3>
              <p className="field-hint">
                信用による公約説明の効き目：{Math.round(view.self.understandingEffect * 100)}%。認知の広がりは変わりません。
              </p>
            </div>
          </div>
          <div className="order-current" data-testid="current-action">
            <span className="order-stage">現在の行動</span>
            <h3>{activityStatus(slot, selected)}</h3>
            <div className="order-meta">
              <span>
                現在地：<b>{districtName(slot.location)}</b>
              </span>
              {slot.action?.districtId && (
                <span>
                  {moving
                    ? selected === "advertising"
                      ? "掲載先"
                      : "移動先"
                    : "対象地区"}
                  ：<b>{districtName(slot.action.districtId)}</b>
                </span>
              )}
              {slot.action?.issue && (
                <span>
                  争点：<b>{ISSUES[slot.action.issue]}</b>
                </span>
              )}
              {slot.action?.kind === "advertise" && (
                <span>
                  掲載：
                  <b>
                    {slot.action.intensity === "focused" ? "集中" : "通常"}
                  </b>
                </span>
              )}
              {slot.action?.kind === "fundraise" &&
                slot.action.payout !== undefined && (
                  <span>
                    完了時：<b>+{slot.action.payout}pt（開始時に確定）</b>
                  </span>
                )}
              {slot.action?.targetId && (
                <span>
                  調査対象：<b>{candidateName(slot.action.targetId)}</b>
                </span>
              )}
            </div>
            {slot.action ? (
              <>
                <strong>{remaining(slot)}</strong>
                {slot.action.endsAt !== null && (
                  <progress
                    className="order-progress"
                    max={100}
                    value={progress(slot)}
                    aria-label={`${crew.label}の活動の進行状況`}
                  />
                )}
                {slot.action.repeat && (
                  <span className="order-status">完了後に繰り返す</span>
                )}
                {slot.action.intensity === "focused" &&
                  slot.action.stage === "working" && (
                    <span className="order-status">
                      残り時間が尽きると集中広告は停止します
                    </span>
                  )}
                <button
                  className="button button-stop"
                  disabled={busy}
                  onClick={() =>
                    connection.send(
                      { type: "stopAction", slot: selected },
                      `${crew.label}：活動を停止`,
                      selected,
                    )
                  }
                >
                  {moving
                    ? selected === "advertising"
                      ? "準備後に停止"
                      : "到着後に停止"
                    : "活動を停止"}
                </button>
              </>
            ) : (
              <p>指示を出すと、この担当が動き始めます。</p>
            )}
            {slot.queued && (
              <div className="order-queue" data-testid="queued-order">
                <b>
                  {moving
                    ? selected === "advertising"
                      ? "準備後の切り替え"
                      : "到着後の切り替え"
                    : "確定した次の予約（1回）"}
                </b>
                <span>{summary(slot.queued)}</span>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() =>
                    connection.send(
                      { type: "cancelQueue", slot: selected },
                      `${crew.label}：予約を解除`,
                      selected,
                    )
                  }
                >
                  予約を解除
                </button>
              </div>
            )}
          </div>

          <div className="order-draft" data-testid="draft-order">
            <span className="order-stage">次に出す指示</span>
            <div className="order-form-grid">
              <label className="field-label" htmlFor={`action-${selected}`}>
                活動を選ぶ
                <select
                  id={`action-${selected}`}
                  value={draft.kind}
                  onChange={(e) =>
                    changeDraft({ kind: e.target.value as ActionKind })
                  }
                >
                  {crew.actions.map((kind) => (
                    <option key={kind} value={kind}>
                      {ACTIONS[kind]}
                    </option>
                  ))}
                </select>
              </label>
              {usesDistrict(draft.kind) && (
                <label
                  className="field-label draft-target-location"
                  htmlFor={`district-${selected}`}
                >
                  指示先の地区
                  <select
                    id={`district-${selected}`}
                    value={draft.districtId}
                    onChange={(e) =>
                      changeDraft({ districtId: e.target.value })
                    }
                  >
                    {view.catalog.districts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {usesIssue(draft.kind) && (
                <label className="field-label" htmlFor={`issue-${selected}`}>
                  訴える争点
                  <select
                    id={`issue-${selected}`}
                    value={draft.issue}
                    onChange={(e) =>
                      changeDraft({ issue: e.target.value as Issue })
                    }
                  >
                    {(Object.keys(ISSUES) as Issue[]).map((issue) => (
                      <option key={issue} value={issue}>
                        {ISSUES[issue]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {draft.kind === "advertise" && (
                <label className="field-label" htmlFor="ad-intensity">
                  掲載の強さ
                  <select
                    id="ad-intensity"
                    value={draft.intensity}
                    onChange={(e) =>
                      changeDraft({
                        intensity: e.target.value as Draft["intensity"],
                      })
                    }
                  >
                    <option value="standard">通常広告</option>
                    <option value="focused">集中広告</option>
                  </select>
                </label>
              )}
              {draft.kind === "investigate" && (
                <label className="field-label" htmlFor={`target-${selected}`}>
                  調査する陣営
                  <select
                    id={`target-${selected}`}
                    value={draft.targetId}
                    onChange={(e) => changeDraft({ targetId: e.target.value })}
                  >
                    {view.candidates
                      .filter((c) => c.id !== view.candidateId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </div>
            <div className="order-preview">
              <b>{summary(request)}</b>
              <p>{effects[draft.kind]}</p>
              <strong>{details[draft.kind]}</strong>
              {(draft.kind === "speech" || draft.kind === "outreach") &&
                slot.location !== draft.districtId && (
                  <span>地区移動 {timings.movement}秒が先に必要です</span>
                )}
              {draft.kind === "advertise" && (
                <span>
                  掲載準備 {timings.adPrepare}秒が先に必要です。準備中は料金も接触も発生しません。
                  {focusedDraft
                    ? " 集中広告は掲載時間を終えると停止し、通常広告には戻りません。"
                    : ""}
                </span>
              )}
              {draft.kind === "fundraise" && (
                <span>
                  {offer.fatigue === 0
                    ? `いまは最大の${offer.fullIncome}ptです。`
                    : offer.recoverSecondsRemaining <= 1
                      ? "開始と同時に1段階回復した額です。"
                      : `あと${offer.recoverSecondsRemaining}秒で1段階回復します。`}
                  {` 連続して完了すると${offer.step}ptずつ減り、最低${offer.floorIncome}ptです。${offer.recoverSeconds}秒ごとに1段階回復します。`}
                  {offer.lockedIncome !== null
                    ? ` 進行中は完了時 +${offer.lockedIncome}pt で確定しています。`
                    : ""}
                  {offer.chainIncome !== null
                    ? ` 完了後すぐ始めると +${offer.chainIncome}pt です。`
                    : ""}
                </span>
              )}
            </div>
            {canRepeat(draft.kind) && (
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={draft.repeat}
                  onChange={(e) => changeDraft({ repeat: e.target.checked })}
                />
                <span>開始した活動を、完了後も繰り返す</span>
              </label>
            )}
            {draft.kind === "investigate" &&
              timings.investigate > view.remaining && (
                <p className="warning-note">
                  この調査は投票までに完了しません。
                </p>
              )}
            {moving && (
              <p className="order-notice">
                {selected === "advertising" ? "掲載準備" : "移動"}
                は続きます。切り替えると、完了後に元の指示を取り消し、この下書きの活動を始めます。
              </p>
            )}
            {slot.action?.endsAt === null && (
              <p className="order-notice">
                継続する活動には終了時刻がありません。切り替える場合は開始ボタンを使います。
              </p>
            )}
            <div className="order-buttons">
              <button
                className="button button-primary"
                data-testid="send-order-now"
                disabled={busy || invalidTarget || runningSameOrder}
                onClick={() => send(false)}
              >
                {startLabel}
              </button>
              <button
                className="button button-outline"
                data-testid="send-order-queue"
                disabled={busy || !queueAllowed || invalidTarget}
                onClick={() => send(true)}
              >
                終了後に1回だけ予約
              </button>
            </div>
            {busy ? (
              <p className="order-notice" role="status">
                指示を確認中です。確定後に現在の状態へ反映します。
              </p>
            ) : (
              <p className="order-notice">
                送信するまで現在の活動は変わりません。指示先はこの画面で選びます。
              </p>
            )}
          </div>
        </section>
        <details className="action-rules">
          <summary>切り替え・中断のルール</summary>
          <p>
            演説・調査・回復の着手金は中断しても戻りません。移動や掲載準備の時間は短縮されません。集中広告を途中で止めても、掲載済みの秒数の料金は戻りません。資金集めを中断すると収入は入らず、減額も発生しません。活動を最後まで続ける場合は、次の指示を予約できます。
          </p>
        </details>
      </GameDialog>
    </section>
  );
}
function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}分${String(Math.floor(seconds % 60)).padStart(2, "0")}秒`;
}
