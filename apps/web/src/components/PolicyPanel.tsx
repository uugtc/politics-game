import { useMemo, useState } from "react";
import type { Issue, PlayerView, Policies } from "@politics/protocol";
import type { MatchConnection } from "../network/client";
const ISSUES: Issue[] = ["development", "transit", "service"];
const LABEL: Record<Issue, string> = {
  development: "まちづくり",
  transit: "公共交通",
  service: "生活サービス",
};
export default function PolicyPanel({
  view,
  connection,
}: {
  view: PlayerView;
  connection: MatchConnection;
}) {
  const [draft, setDraft] = useState<Policies>({ ...view.self.policies });
  const [message, setMessage] = useState("");
  const spent = useMemo(
    () =>
      ISSUES.reduce(
        (sum, issue) =>
          sum +
          (view.catalog.policies.find((item) => item.id === draft[issue])
            ?.cost ?? 0),
        0,
      ),
    [draft, view.catalog.policies],
  );
  const change = () => {
    if (spent > view.catalog.budget) {
      setMessage(`政策予算を${spent - view.catalog.budget}点超えています。`);
      return;
    }
    connection.send(
      { type: "changePolicies", policies: draft },
      "公約変更を開始",
    );
    setMessage(
      "公約変更を申請しました。完了まで60秒かかり、信用が5下がります。",
    );
  };
  return (
    <details className="disclosure-panel policy-disclosure">
      <summary>
        <span>
          <b>公約を見直す</b>
          <small>立場の変更は60秒、信用−5</small>
        </span>
        <span className="summary-arrow" aria-hidden="true">
          ⌄
        </span>
      </summary>
      <div className="disclosure-body">
        <div className="policy-edit-grid">
          {ISSUES.map((issue) => (
            <label key={issue} className="policy-edit-field">
              <span>{LABEL[issue]}</span>
              <select
                value={draft[issue]}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    [issue]: event.target.value,
                  }))
                }
              >
                {view.catalog.policies
                  .filter((policy) => policy.issue === issue)
                  .map((policy) => (
                    <option key={policy.id} value={policy.id}>
                      {policy.label}（{policy.cost}点）
                    </option>
                  ))}
              </select>
            </label>
          ))}
        </div>
        <p className="field-hint">
          政策予算 {spent}/{view.catalog.budget}点。変更中は元の公約が有効です。
        </p>
        {view.self.policyChange && (
          <p className="warning-note">
            公約の変更を公表中：残り{" "}
            {Math.max(0, view.self.policyChange.endsAt - view.elapsed)} 秒
          </p>
        )}
        {message && (
          <p className="field-hint" role="status">
            {message}
          </p>
        )}
        <button
          className="button button-outline"
          disabled={spent > view.catalog.budget || !!view.self.policyChange}
          onClick={change}
        >
          この公約に変更する
        </button>
      </div>
    </details>
  );
}
