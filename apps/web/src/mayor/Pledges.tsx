import { Portrait } from "./ElectionDesk";
import { contenders } from "./contenders";
import { useEffect, useState, type ReactNode } from "react";
import { mayorIssues, mayorIssueLabels, validateMayorPledges, type MayorIssue } from "@politics/content";
import type { MayorPlayerView } from "@politics/protocol";
import { clock } from "./Operations";
import Icon from "./Icon";

type Props = {
  view: MayorPlayerView;
  preparation: boolean;
  ready: boolean;
  onSave: (ids: string[]) => void;
  district?: string | undefined;
  identity?: ReactNode;
  invalidName?: boolean;
};
export default function Pledges({ view, preparation, ready, onSave, district, identity, invalidName }: Props) {
  const [selected, setSelected] = useState(view.self.pledges);
  const [issue, setIssue] = useState<MayorIssue>("education");
  const [report, setReport] = useState("");
  const [review, setReview] = useState(false);
  const saved = view.self.pledges.join("|");
  useEffect(() => setSelected([...view.self.pledges]), [saved]);
  useEffect(() => {
    setReport("");
    setReview(false);
  }, [district]);
  const budget = validateMayorPledges(view.catalog, selected);
  const affected = new Set(view.catalog.policies
    .filter((p) => selected.includes(p.id) !== view.self.pledges.includes(p.id))
    .map((p) => p.issue));
  const different = [...selected].sort().join("|") !== [...view.self.pledges].sort().join("|");
  const label = (id: string) => view.catalog.policies.find((p) => p.id === id)?.label ?? id;
  const conflicts = view.catalog.policies.filter(
    (p) => selected.includes(p.id) && p.conflicts.some((id) => selected.includes(id)),
  );
  const polls = [...view.self.polls].reverse();
  const poll = polls.find((p) => (report ? p.districtId + "-" + p.at === report : p.districtId === district));
  const place = (id?: string) => view.districts.find((d) => d.id === id)?.label;
  const roster = contenders(view);
  const rivals = roster.filter((c) => !c.self);
  const issues = poll ? [...mayorIssues].sort((a, b) => poll.weights[b] - poll.weights[a]) : mayorIssues;
  const pending = !!view.self.pendingPledges;
  return (
    <section className="policy-desk">
      <div className="policy-tools">
        {preparation ? (
          <div className="policy-identity">
            <Portrait person={roster.find((c) => c.self)!} />
            <div>
              <h2>重点公約を組み立てる</h2>
              {identity}
            </div>
          </div>
        ) : (
          <label>
            <Icon name="poll" />
            公約調査の結果
            <select aria-label="調査地区と時刻" value={report} onChange={(e) => setReport(e.target.value)}>
              <option value="">
                {place(district)} · {polls.find((p) => p.districtId === district) ? "最新" : "未調査"}
              </option>
              {polls.map((p) => (
                <option key={p.districtId + "-" + p.at} value={p.districtId + "-" + p.at}>
                  {place(p.districtId)} · {clock(p.at)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="policy-modes" role="group" aria-label="表示内容">
          <button aria-pressed={!review} onClick={() => setReview(false)}>
            施策を選ぶ
          </button>
          <button aria-pressed={review} onClick={() => setReview(true)}>
            {preparation ? "選択中の公約" : "公約を比較"}
          </button>
        </div>
        <div className={budget.valid ? "budget" : "budget invalid"} aria-live="polite">
          <small>
            政策予算 ·{" "}
            {budget.spent > budget.available
              ? budget.spent - budget.available + "点超過"
              : "残り" + (budget.available - budget.spent) + "点"}
          </small>
          <strong>
            {budget.spent} / {budget.available}
          </strong>
        </div>
      </div>
      <div className="policy-layout">
        <div className="issue-list" aria-label="争点">
          {poll && <small className="interest-key">関心度順</small>}
          {issues.map((id, index) => {
            const count = view.catalog.policies.filter((p) => p.issue === id && selected.includes(p.id)).length;
            return (
              <button
                key={id}
                title={poll ? "関心度 " + Math.round(poll.weights[id] * 100) + "%" : undefined}
                aria-pressed={!review && issue === id}
                onClick={() => {
                  setIssue(id);
                  setReview(false);
                }}
              >
                {poll && <em className="interest-place">{index + 1}</em>}
                <span className="issue-name">{mayorIssueLabels[id]}</span>
                {!!count && <b>{count}</b>}
                {poll && (
                  <i
                    className="interest-bar"
                    aria-label={"関心度 " + Math.round(poll.weights[id] * 100) + "%"}
                    style={{ width: (poll.weights[id] / Math.max(0.001, poll.weights[issues[0]!])) * 100 + "%" }}
                  />
                )}
              </button>
            );
          })}
        </div>
        {review ? (
          <div className="platforms">
            {[
              { id: "draft", name: "自分の案", pledges: selected, color: roster.find((c) => c.self)!.color },
              ...(preparation ? [] : rivals),
            ].map((c) => (
              <article key={c.id} style={{ borderColor: c.color }}>
                <h3>{c.name}</h3>
                {c.pledges.map((id) => (
                  <p key={id}>{label(id)}</p>
                ))}
                {!c.pledges.length && "全分野で現状維持"}
              </article>
            ))}
          </div>
        ) : (
          <div className="policy-options">
            <strong>
              {mayorIssueLabels[issue]}　
              {poll
                ? place(poll.districtId) +
                  "の関心 " +
                  Math.round(poll.weights[issue] * 100) +
                  "% · " +
                  clock(poll.at)
                : ""}
            </strong>
            {view.catalog.policies
              .filter((p) => p.issue === issue)
              .map((p) => {
                const result = poll?.policies.find((policy) => policy.id === p.id);
                const deficit =
                  !selected.includes(p.id) && p.cost > 0 ? budget.spent + p.cost - budget.available : 0;
                const proposed = rivals.filter((c) => c.pledges.includes(p.id));
                return (
                  <label className={"mayor-policy" + (selected.includes(p.id) ? " selected" : "")} key={p.id}>
                    <input
                      type="checkbox"
                      disabled={ready || pending}
                      checked={selected.includes(p.id)}
                      onChange={() =>
                        setSelected((ids) =>
                          ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id],
                        )
                      }
                    />
                    <span>
                      <strong>{p.label}</strong>
                      {!!proposed.length && (
                        <b className="rival-pledge">{proposed.map((c) => c.name).join("・")}の公約</b>
                      )}
                      <small>{p.description}</small>
                      <em>
                        <b className={"price-tag" + (deficit > 0 ? " shortage" : p.cost < 0 ? " revenue" : "")}>
                          <Icon name="wallet" />
                          {p.cost < 0 ? "財源 +" + -p.cost : "予算 " + p.cost}点
                          {deficit > 0 && " · " + deficit + "点不足"}
                        </b>
                        {p.conflicts.length ? " · 両立不可　" + p.conflicts.map(label).join("・") : ""}
                      </em>
                    </span>
                    {result && (
                      <div className="approval">
                        <b>賛成 {Math.round((result.distribution[3]! + result.distribution[4]!) * 100)}%</b>
                        <span
                          className="mayor-approval"
                          title={result.distribution.map((n) => Math.round(n * 100) + "%").join(" ／ ")}
                          aria-label={
                            "強い反対から強い賛成まで " +
                            result.distribution.map((n) => Math.round(n * 100) + "%").join("、")
                          }
                        >
                          {result.distribution.map((n, i) => (
                            <i key={i} style={{ width: n * 100 + "%" }} />
                          ))}
                        </span>
                        {result.approval > 0.05 ? "賛成寄り" : result.approval < -0.05 ? "反対寄り" : "中立"}
                      </div>
                    )}
                  </label>
                );
              })}
            <small>
              {poll
                ? "単独で追加した場合の賛否　赤は反対、灰は中立、緑は賛成"
                : preparation
                  ? "同じ争点から複数選べます。選ばない争点は現状維持。政策予算と選挙資金は別です。"
                  : "スタッフを公約調査に派遣すると、この地区の関心度と賛否がわかります。"}
            </small>
          </div>
        )}
      </div>
      <div className="policy-bottom">
        {conflicts.length || budget.spent > budget.available ? (
          <strong role="alert" className="mayor-error">
            {conflicts.length ? "両立不可　" + conflicts.map((p) => p.label).join("、") : null}
            {budget.spent > budget.available &&
              " 政策予算を" + (budget.spent - budget.available) + "点超過。施策を外すか財源を追加してください。"}
          </strong>
        ) : preparation ? (
          <span>両者の準備完了で公約を同時公開</span>
        ) : null}
        <button
          className={preparation ? "mayor-primary" : "mayor-primary change-pledges"}
          disabled={invalidName || !budget.valid || ready || pending || (!preparation && !different)}
          onClick={() => onSave(selected)}
        >
          {preparation
            ? ready
              ? "準備完了・相手を待っています"
              : "公約を確定して準備完了"
            : (
              <>
                <strong>{pending ? "変更を準備中" : "この公約へ変更する"}</strong>
                <span>{pending ? "反映時" : view.catalog.changeSeconds + "秒後に反映"} · <b>信用 −5</b> ·
                  {affected.size && !pending ? affected.size + "争点" : "変更争点"}の理解度半減</span>
              </>
            )}
        </button>
      </div>
    </section>
  );
}
