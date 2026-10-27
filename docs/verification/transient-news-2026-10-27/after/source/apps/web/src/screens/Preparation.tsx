import { useMemo, useState } from "react";
import type { Issue, PlayerView, Policies } from "@politics/protocol";
import type { MatchConnection } from "../network/client";

const ISSUE_LABEL: Record<Issue, string> = {
  development: "まちづくり",
  transit: "公共交通",
  service: "生活サービス",
};
const ISSUE_ORDER: Issue[] = ["development", "transit", "service"];
export default function Preparation({
  view,
  connection,
}: {
  view: PlayerView;
  connection: MatchConnection;
}) {
  const initial = view.self.policies;
  const [draft, setDraft] = useState<Policies>({ ...initial });
  const [focus, setFocus] = useState<Issue>(view.self.focus);
  const [error, setError] = useState("");
  const selected = view.candidates.find(
    (candidate) => candidate.id === view.candidateId,
  );
  const spent = useMemo(
    () =>
      ISSUE_ORDER.reduce(
        (total, issue) =>
          total +
          (view.catalog.policies.find((p) => p.id === draft[issue])?.cost ?? 0),
        0,
      ),
    [draft, view.catalog.policies],
  );
  const unready = view.candidates.filter(
    (candidate) => !candidate.ready,
  ).length;
  const changePolicy = (issue: Issue, id: string) => {
    setDraft((current) => ({ ...current, [issue]: id }));
    setError("");
  };
  const ready = () => {
    if (spent > view.catalog.budget) {
      setError(
        `政策予算を${spent - view.catalog.budget}点超えています。選び直してください。`,
      );
      return;
    }
    connection.send(
      { type: "selectPolicies", policies: draft, focus },
      "公約を確定",
    );
    connection.send({ type: "ready" }, "準備完了");
  };
  return (
    <main className="preparation-shell">
      <header className="app-header">
        <a className="brand-lockup" href="#" aria-label="川瀬市長選挙">
          <span className="seal">川</span>
          <span>
            <b>{view.catalog.cityName}</b>
            <small>市長選挙対戦室</small>
          </span>
        </a>
        <div className="preparation-clock">
          <span>準備時間</span>
          <strong>{formatTime(view.preparationRemaining)}</strong>
        </div>
      </header>
      <div className="preparation-main">
        <div className="preparation-intro">
          <p className="eyebrow">PHASE 01 · CAMPAIGN PLATFORM</p>
          <h1>
            街の課題を知り、
            <br />
            <em>公約を選ぶ。</em>
          </h1>
          <p>{view.catalog.scenarioDescription}</p>
        </div>
        <aside className="city-brief">
          <div className="city-brief-top">
            <span className="brief-stamp">川瀬市</span>
            <span>選挙資料</span>
          </div>
          <p className="brief-title">{view.catalog.scenarioLabel}</p>
          <p>{view.catalog.scenarioDescription}</p>
          <div className="district-mini-list">
            {view.catalog.districts.map((district) => (
              <div key={district.id}>
                <span>{district.label}</span>
                <b>{Math.round(district.populationShare * 100)}%</b>
                <small>{district.description}</small>
              </div>
            ))}
          </div>
          <p className="brief-foot">
            公約は相手が準備完了するまで公開されません。
          </p>
        </aside>
        <section className="policy-editor" aria-labelledby="platform-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">YOUR PLATFORM</p>
              <h2 id="platform-title">3つの争点に立場を示す</h2>
            </div>
            <span
              className={
                spent > view.catalog.budget
                  ? "budget-meter over"
                  : "budget-meter"
              }
            >
              <b>{spent}</b> / {view.catalog.budget} 政策予算
            </span>
          </div>
          <div className="policy-grid">
            {ISSUE_ORDER.map((issue, index) => {
              const choices = view.catalog.policies.filter(
                (policy) => policy.issue === issue,
              );
              return (
                <fieldset className="policy-card" key={issue}>
                  <legend>
                    <span className="policy-number">0{index + 1}</span>
                    <b>{ISSUE_LABEL[issue]}</b>
                  </legend>
                  <div className="policy-choices">
                    {choices.map((policy) => (
                      <label
                        key={policy.id}
                        className={
                          draft[issue] === policy.id
                            ? "policy-choice active"
                            : "policy-choice"
                        }
                      >
                        <input
                          type="radio"
                          name={`policy-${issue}`}
                          value={policy.id}
                          checked={draft[issue] === policy.id}
                          onChange={() => changePolicy(issue, policy.id)}
                        />
                        <span className="policy-choice-copy">
                          <b>{policy.label}</b>
                          <small>{policy.description}</small>
                        </span>
                        <span className="policy-cost">{policy.cost} 点</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </div>
          <div className="focus-row">
            <div>
              <b>最初に訴える争点</b>
              <small>演説や広告では、あとから変更できます。</small>
            </div>
            <div
              className="focus-choices"
              role="group"
              aria-label="最初に訴える争点"
            >
              {ISSUE_ORDER.map((issue) => (
                <button
                  key={issue}
                  className={
                    focus === issue ? "focus-chip active" : "focus-chip"
                  }
                  onClick={() => setFocus(issue)}
                  aria-pressed={focus === issue}
                >
                  {ISSUE_LABEL[issue]}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <div className="inline-alert" role="alert">
              {error}
            </div>
          )}
          <p className="field-hint">
            準備時間が切れた時点で未完了の陣営には、既定公約（
            {Object.values(view.catalog.defaultPolicies)
              .map(
                (id) => view.catalog.policies.find((p) => p.id === id)?.label,
              )
              .join("／")}
            ）を適用します。準備完了した公約はそのまま有効です。
          </p>
          <div className="prep-footer">
            <p>
              {selected?.ready
                ? "あなたの準備は完了です。対戦相手の選択を待っています。"
                : unready === 1
                  ? "対戦相手は準備完了です。公約を確認して準備を整えましょう。"
                  : "公約を決めたら準備完了にしてください。2人そろうと選挙活動が始まります。"}
            </p>
            <button
              className="button button-primary"
              onClick={ready}
              disabled={selected?.ready || spent > view.catalog.budget}
            >
              {selected?.ready
                ? "準備完了・対戦相手を待っています"
                : "公約を確定して準備完了"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
function formatTime(seconds: number) {
  return `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, "0")}`;
}
