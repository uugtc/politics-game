import type { PlayerView } from "@politics/protocol";
export default function Results({
  view,
  leaveMatch,
}: {
  view: PlayerView;
  leaveMatch: () => void;
}) {
  const result = view.result;
  const candidates = view.candidates;
  const outcome = result ? resultOutcome(result, view.candidateId) : null;
  const districtRows = view.catalog.districts.map((district) => ({
    district,
    votes: result?.districts[district.id] ?? {},
  }));
  const votesCast = result
    ? Object.values(result.votes).reduce((sum, votes) => sum + votes, 0)
    : 0;
  const electorate = result ? votesCast + result.abstention : 0;
  return (
    <main className="results-shell">
      <header className="app-header">
        <a className="brand-lockup" href="#" aria-label="川瀬市長選挙">
          <span className="seal">川</span>
          <span>
            <b>{view.catalog.cityName}</b>
            <small>市長選挙対戦室</small>
          </span>
        </a>
        <span className="phase-chip">開票・振り返り</span>
      </header>
      {!result ? (
        <div className="boot-screen">
          <p>開票結果を同期しています…</p>
        </div>
      ) : (
        <>
          <section className={`result-hero ${outcome?.kind}`}>
            <p className="eyebrow">THE VOTE · {view.catalog.cityName}</p>
            <h1>{outcome?.headline}</h1>
            {outcome?.verdict ? (
              <p className="result-verdict">{outcome.verdict}</p>
            ) : null}
            <p>{result.message}</p>
            <div className="result-meta">
              <span>
                候補者への投票 <b>{votesCast.toLocaleString("ja-JP")}</b>
              </span>
              <span>
                棄権 <b>{result.abstention.toLocaleString("ja-JP")}</b>
              </span>
              <span>
                有権者集計 <b>{electorate.toLocaleString("ja-JP")}</b>
              </span>
              <span>
                試合記録{" "}
                <b>
                  {view.persistence === "saved"
                    ? "保存済み"
                    : view.persistence === "pending"
                      ? "保存待ち"
                      : "メモリ上のみ"}
                </b>
              </span>
            </div>
          </section>
          <section className="result-body">
            <div className="vote-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">FINAL COUNT</p>
                  <h2>開票結果</h2>
                </div>
              </div>
              <div className="candidate-votes">
                {candidates.map((candidate) => {
                  const votes = result.votes[candidate.id] ?? 0;
                  const percent = electorate
                    ? Math.round((votes / electorate) * 100)
                    : 0;
                  return (
                    <article
                      className={`candidate-vote ${candidate.id === view.candidateId ? "self" : ""}`}
                      key={candidate.id}
                    >
                      <div className="vote-candidate-label">
                        <span className="candidate-mark">
                          {candidate.name.slice(0, 1)}
                        </span>
                        <div>
                          <b>{candidate.name}</b>
                          <small>
                            {result.winners.includes(candidate.id)
                              ? "当選"
                              : candidate.id === view.candidateId
                                ? "あなたの陣営"
                                : "対戦相手"}
                          </small>
                        </div>
                        <strong>
                          {votes.toLocaleString("ja-JP")} <small>票</small>
                        </strong>
                      </div>
                      <div className="vote-bar">
                        <span style={{ width: `${percent}%` }} />
                        <i>{percent}%</i>
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="district-results">
                <div className="district-results-head">
                  <b>地区別の得票</b>
                  <span>地区内の投票数</span>
                </div>
                {districtRows.map(({ district, votes }) => (
                  <div className="district-result-row" key={district.id}>
                    <span>{district.label}</span>
                    {candidates.map((candidate) => (
                      <span key={candidate.id}>
                        {candidate.name}:{" "}
                        <b>
                          {(votes[candidate.id] ?? 0).toLocaleString("ja-JP")}
                        </b>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <aside className="review-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">CAMPAIGN REVIEW</p>
                  <h2>陣営の振り返り</h2>
                </div>
              </div>
              {view.review?.map((entry) => {
                const candidate = candidates.find(
                  (item) => item.id === entry.candidateId,
                );
                const organization =
                  entry.contract &&
                  view.catalog.organizations.find(
                    (org) => org.id === entry.contract?.organizationId,
                  );
                return (
                  <section className="review-candidate" key={entry.candidateId}>
                    <h3>{candidate?.name ?? "候補者"}</h3>
                    <dl className="review-resources">
                      <div>
                        <dt>最終資金</dt>
                        <dd>{entry.resources.finalFunds.toFixed(1)}</dd>
                      </div>
                      <div>
                        <dt>活動支出</dt>
                        <dd>{entry.resources.totalSpent.toFixed(1)}</dd>
                      </div>
                      <div>
                        <dt>資金集め</dt>
                        <dd>+{entry.resources.totalFundraising}</dd>
                      </div>
                      <div>
                        <dt>団体援助</dt>
                        <dd>+{entry.resources.totalFunding}</dd>
                      </div>
                      <div>
                        <dt>最終信用</dt>
                        <dd>{entry.resources.finalCredibility}</dd>
                      </div>
                    </dl>
                    <div className="review-summary">
                      <span>活動の記録</span>
                      <b>{entry.events.length} 件</b>
                    </div>
                    {entry.events.length ? (
                      <ol className="review-events">
                        {[...entry.events]
                          .sort((a, b) => a.at - b.at)
                          .map((event, index) => (
                            <li key={`${event.at}-${index}`}>
                              <time>{formatTime(event.at)}</time>
                              <p>{event.message}</p>
                            </li>
                          ))}
                      </ol>
                    ) : (
                      <p className="field-hint">活動履歴を確認できません。</p>
                    )}
                    <p className="review-contract">
                      {organization
                        ? `団体援助：${organization.label}・支給 ${entry.contract?.payments ?? 0} 回`
                        : "団体援助の記録はありません。"}
                      {entry.receipts.length
                        ? `・入金 ${entry.receipts.length} 件`
                        : ""}
                      {entry.evidence.length
                        ? `・調査証拠 ${entry.evidence.length} 件`
                        : ""}
                    </p>
                  </section>
                );
              })}
            </aside>
          </section>
          <div className="results-actions">
            <p>次の一戦では、別の街の課題にも挑戦できます。</p>
            <button className="button button-primary" onClick={leaveMatch}>
              新しい対戦へ <span aria-hidden="true">↗</span>
            </button>
          </div>
        </>
      )}
    </main>
  );
}
function resultOutcome(result: NonNullable<PlayerView["result"]>, candidateId: string) {
  if (result.reason === "invalid") {
    return { kind: "invalid", headline: "無効試合", verdict: null };
  }
  if (result.winners.length !== 1) {
    return {
      kind: "draw",
      headline: result.winners.length > 1 ? "同票" : "引き分け",
      verdict: null,
    };
  }
  if (result.winners.includes(candidateId)) {
    return {
      kind: "victory",
      headline: "当選",
      verdict: "当選、おめでとうございます！",
    };
  }
  return {
    kind: "defeat",
    headline: "落選",
    verdict: "今回は当選に届きませんでした。",
  };
}
function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
