import type { PlayerView } from "@politics/protocol";
import type { MatchConnection } from "../network/client";
export default function InvestigationPanel({ view, connection }: { view: PlayerView; connection: MatchConnection }) {
  return <section className="funding-panel">
    <h2>相手陣営の不正調査</h2>
    <p>スタッフに不正調査を指示すると、開始時点までの秘密援助の受領を調べます。証拠は公表するまで相手に伝わりません。</p>
        <section className="evidence-list" aria-label="発見した証拠">
          <b>発見した証拠</b>
          {view.self.evidence.length ? (
            view.self.evidence.map((evidence) => (
              <div className="evidence-row" key={evidence.id}>
                <span>
                  {view.candidates.find(
                    (candidate) => candidate.id === evidence.targetId,
                  )?.name ?? "対戦相手"}
                  の違反記録を確認済み
                </span>
                <button
                  className="button button-small button-primary"
                  disabled={evidence.published}
                  onClick={() =>
                    connection.send(
                      { type: "publish", evidenceId: evidence.id },
                      "調査結果を公表",
                    )
                  }
                >
                  {evidence.published ? "公表済み" : "公表する"}
                </button>
              </div>
            ))
          ) : (
            <p>公表できる証拠はありません。</p>
          )}
        </section>
        <section className="evidence-list">
          <h3>過去の調査履歴</h3>
          {view.self.investigations.length ? (
            view.self.investigations.map((investigation, index) => {
              const target = view.candidates.find(
                (candidate) => candidate.id === investigation.targetId,
              );
              return (
                <p key={`${investigation.at}-${index}`}>
                  {formatTime(investigation.at)}：{target?.name ?? "対戦相手"}の
                  {formatTime(investigation.through)}までの受領を
                  {investigation.found
                    ? "確認しました"
                    : "確認できませんでした"}
                </p>
              );
            })
          ) : (
            <p>調査履歴はありません。</p>
          )}
        </section>
        <p className="field-hint">
          公表は投票締切までです。最後の秒は反映が間に合わない場合があります。
        </p>
  </section>;
}
function formatTime(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}
