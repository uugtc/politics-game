import { useRef, useState, type KeyboardEvent } from "react";
import type { Issue, PlayerView, PollView } from "@politics/protocol";
import "./survey-report.css";

const ISSUES: Issue[] = ["development", "transit", "service"];
const ISSUE_LABEL: Record<Issue, string> = {
  development: "まちづくり",
  transit: "公共交通",
  service: "生活サービス",
};
const BUCKET_LABELS = ["強く反対", "反対", "中立", "賛成", "強く賛成"] as const;
const BUCKET_CLASSES = [
  "strongly-against",
  "against",
  "neutral",
  "support",
  "strongly-support",
] as const;
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

export default function SurveyReport({
  view,
  districtId,
  onDistrictChange,
}: {
  view: PlayerView;
  districtId: string;
  onDistrictChange: (id: string) => void;
}) {
  const [selectedIssue, setSelectedIssue] = useState<Issue>("development");
  const tabRefs = useRef<Partial<Record<Issue, HTMLButtonElement | null>>>({});
  const selectedDistrict =
    view.catalog.districts.find((d) => d.id === districtId) ??
    view.catalog.districts[0];
  const poll = [...view.self.polls]
    .reverse()
    .find((item) => item.districtId === selectedDistrict?.id);
  const policies = view.catalog.policies.filter(
    (policy) => policy.issue === selectedIssue,
  );
  const opponentPolicies = view.candidates.filter(
    (candidate) => candidate.id !== view.candidateId,
  );
  const selectedTabId = `survey-tab-${selectedIssue}`;
  const panelId = `survey-panel-${selectedIssue}`;

  const selectAdjacentTab = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = ISSUES.indexOf(selectedIssue);
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % ISSUES.length;
    if (event.key === "ArrowLeft")
      nextIndex = (index + ISSUES.length - 1) % ISSUES.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = ISSUES.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = ISSUES[nextIndex]!;
    setSelectedIssue(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="survey-report">
      <div className="survey-report-toolbar">
        <label className="survey-district-field">
          <span>調査結果を見る地区</span>
          <select
            aria-label="調査結果の地区"
            value={selectedDistrict?.id ?? ""}
            onChange={(event) => onDistrictChange(event.target.value)}
          >
            {view.catalog.districts.map((district) => (
              <option key={district.id} value={district.id}>
                {district.label}
              </option>
            ))}
          </select>
        </label>
        {poll && (
          <div className="survey-snapshot-meta">
            <span>
              調査取得時点 <b>{clock(poll.at)}</b>
            </span>
            <span>{Math.max(0, view.elapsed - poll.at)}秒前に完了</span>
          </div>
        )}
      </div>

      {!poll ? (
        <div className="survey-empty" role="status">
          <span className="survey-empty-mark" aria-hidden="true">
            ⌕
          </span>
          <h3>まだ調査していません</h3>
          <p>スタッフの指示画面で「公約調査」と対象地区を選んでください。</p>
          <p className="survey-empty-cost">
            調査は{view.catalog.costs.poll}pt、完了まで
            {view.catalog.timings.poll}秒かかります。
          </p>
        </div>
      ) : !poll.research ? (
        <LegacyPoll poll={poll} view={view} />
      ) : (
        <>
          <p className="survey-snapshot-note">
            この結果は調査完了時点の記録です。時間がたっても自動更新されません。
          </p>
          <section
            className="survey-importance"
            aria-labelledby="survey-importance-title"
          >
            <div className="survey-section-heading">
              <div>
                <h3 id="survey-importance-title">争点の重視度</h3>
              </div>
              <p>地区の有権者が各争点に置く比重</p>
            </div>
            <div className="survey-importance-list">
              {ISSUES.map((issue) => {
                const value = poll.research!.issueWeights[issue];
                return (
                  <div className="survey-importance-row" key={issue}>
                    <span>{ISSUE_LABEL[issue]}</span>
                    <div className="survey-importance-track" aria-hidden="true">
                      <span
                        style={{
                          width: `${Math.max(0, Math.min(1, value)) * 100}%`,
                        }}
                      />
                    </div>
                    <b>{percent(value)}</b>
                  </div>
                );
              })}
            </div>
          </section>

          <section
            className="survey-policy-section"
            aria-labelledby="survey-policy-title"
          >
            <div className="survey-section-heading survey-policy-heading">
              <div>
                <h3 id="survey-policy-title">公約ごとの賛否</h3>
              </div>
              <p>合計賛成・反対の割合を比べられます</p>
            </div>
            <div className="survey-tabs" role="tablist" aria-label="争点を選ぶ">
              {ISSUES.map((issue) => (
                <button
                  key={issue}
                  ref={(element) => {
                    tabRefs.current[issue] = element;
                  }}
                  id={`survey-tab-${issue}`}
                  type="button"
                  role="tab"
                  aria-selected={selectedIssue === issue}
                  aria-controls={`survey-panel-${issue}`}
                  tabIndex={selectedIssue === issue ? 0 : -1}
                  onClick={() => setSelectedIssue(issue)}
                  onKeyDown={selectAdjacentTab}
                >
                  {ISSUE_LABEL[issue]}
                </button>
              ))}
            </div>
            <div
              className="survey-policy-panel"
              role="tabpanel"
              id={panelId}
              aria-labelledby={selectedTabId}
              tabIndex={0}
            >
              {policies.map((policy) => {
                const result = poll.research!.policies.find(
                  (entry) => entry.policyId === policy.id,
                );
                const approval = result?.approval ?? [0, 0, 0, 0, 0];
                const oppositionTotal = approval[0] + approval[1];
                const supportTotal = approval[3] + approval[4];
                const isOwnPolicy =
                  view.self.policies[selectedIssue] === policy.id;
                const opponentNames = opponentPolicies
                  .filter(
                    (candidate) =>
                      candidate.policies?.[selectedIssue] === policy.id,
                  )
                  .map((candidate) => candidate.name);
                const imageLabel = `${policy.label}の賛否の内訳：${BUCKET_LABELS.map((label, index) => `${label}${percent(approval[index] ?? 0)}`).join("、")}`;
                return (
                  <article className="survey-policy-card" key={policy.id}>
                    <div className="survey-policy-topline">
                      <div>
                        <h4>{policy.label}</h4>
                        <details className="survey-policy-description">
                          <summary>公約の説明</summary>
                          <p>{policy.description}</p>
                        </details>
                      </div>
                      <div
                        className="survey-policy-badges"
                        aria-label="候補者の公約"
                      >
                        {isOwnPolicy && (
                          <span className="survey-badge is-own">
                            自分の公約
                          </span>
                        )}
                        {opponentNames.map((name) => (
                          <span className="survey-badge is-opponent" key={name}>
                            {name}の公約
                          </span>
                        ))}
                      </div>
                    </div>
                    <div
                      className="survey-approval-bar"
                      role="img"
                      aria-label={imageLabel}
                    >
                      {approval.map((value, index) => (
                        <span
                          className={`survey-approval-segment ${BUCKET_CLASSES[index]}`}
                          key={BUCKET_LABELS[index]}
                          style={{
                            width: `${Math.max(0, Math.min(1, value)) * 100}%`,
                          }}
                        />
                      ))}
                    </div>
                    <div className="survey-policy-summary">
                      <strong>
                        <i className="survey-summary-dot is-support" />
                        賛成 {percent(supportTotal)}
                      </strong>
                      <strong>
                        <i className="survey-summary-dot is-opposition" />
                        反対 {percent(oppositionTotal)}
                      </strong>
                      <span>中立 {percent(approval[2] ?? 0)}</span>
                    </div>
                    <div
                      className="survey-legend"
                      aria-label={`${policy.label}の内訳`}
                    >
                      {BUCKET_LABELS.map((label, index) => (
                        <span key={label}>
                          <i
                            className={`survey-legend-swatch ${BUCKET_CLASSES[index]}`}
                            aria-hidden="true"
                          />
                          {label} <b>{percent(approval[index] ?? 0)}</b>
                        </span>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
          <p className="survey-disclaimer">
            公約への賛否は候補者への支持率とは別の指標です。候補者の支持率は地図に表示され、30秒ごとに更新されます。
          </p>
        </>
      )}
    </div>
  );
}

function LegacyPoll({ poll, view }: { poll: PollView; view: PlayerView }) {
  const rows = [
    ...view.candidates.map((candidate) => ({
      id: candidate.id,
      label:
        candidate.id === view.candidateId
          ? `${candidate.name}（自分）`
          : candidate.name,
      range: poll.ranges[candidate.id],
    })),
    { id: "abstention", label: "無支持", range: poll.abstention },
  ];
  return (
    <section className="survey-legacy" aria-labelledby="survey-legacy-title">
      <p className="survey-legacy-tag">旧形式の記録</p>
      <h3 id="survey-legacy-title">この調査には公約別の内訳がありません</h3>
      <p>
        支持率と無支持率の推定範囲を表示します。公約への賛否は記録されていません。
      </p>
      <div className="survey-legacy-ranges">
        {rows
          .filter(
            (row): row is typeof row & { range: [number, number] } =>
              !!row.range,
          )
          .map((row) => (
            <div className="survey-legacy-row" key={row.id}>
              <span>{row.label}</span>
              <div
                className="survey-legacy-track"
                role="img"
                aria-label={`${row.label}の推定範囲 ${row.range[0]}〜${row.range[1]}%`}
              >
                <span
                  style={{
                    left: `${row.range[0]}%`,
                    width: `${row.range[1] - row.range[0]}%`,
                  }}
                />
              </div>
              <b>
                {row.range[0]}〜{row.range[1]}%
              </b>
            </div>
          ))}
      </div>
      <p className="survey-legacy-note">
        帯は調査時に記録された推定範囲を表します。
      </p>
    </section>
  );
}
