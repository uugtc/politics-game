import type { PlayerView } from "@politics/protocol";
import type { MatchConnection } from "../network/client";
export default function FundingPanel({
  view,
  connection,
}: {
  view: PlayerView;
  connection: MatchConnection;
}) {
  const policyById = new Map(
    view.catalog.policies.map((policy) => [policy.id, policy]),
  );
  const { open, close, amount, payments, interval } = view.catalog.funding;
  const beforeOpen = view.elapsed < open;
  const allowed = !beforeOpen && view.elapsed <= close;
  const windowRemaining = Math.max(
    0,
    (beforeOpen ? open : close) - view.elapsed,
  );
  const contract = view.self.contract;
  const contractOrg =
    contract &&
    view.catalog.organizations.find(
      (org) => org.id === contract.organizationId,
    );
  const remainingPayments = contract
    ? Math.max(0, payments - contract.payments)
    : 0;
  const nextPaymentAt = contract
    ? contract.acceptedAt + contract.payments * interval
    : null;
  const fundingStatus = contract
    ? contract.exposed
      ? "is-exposed"
      : contract.stopped
        ? "is-closed"
        : remainingPayments === 0
          ? "is-complete"
          : "is-open"
    : beforeOpen
      ? "is-before"
      : allowed
        ? "is-open"
        : "is-closed";
  const fundingStatusLabel = contract
    ? contract.exposed
      ? "調査で発覚・支給停止"
      : contract.stopped
        ? "条件変更で支給停止"
        : remainingPayments === 0
          ? "支給完了"
          : "契約中・支給予定あり"
    : beforeOpen
      ? "受付前"
      : allowed
        ? "受付中"
        : "受付終了";
  return (
    <section className="funding-panel" aria-labelledby="funding-heading">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">CAMPAIGN FINANCE</p>
          <h2 id="funding-heading">団体からの資金援助</h2>
        </div>
        <span className={`funding-status ${fundingStatus}`}>
          {fundingStatusLabel}
        </span>
      </div>
      {!contract && (
        <div className="funding-deadline">
          {beforeOpen
            ? "受付開始まで"
            : allowed
              ? "受付終了まで"
              : "受付は終了しました"}
          {view.elapsed <= close && (
            <strong>{formatTime(windowRemaining)}</strong>
          )}
        </div>
      )}
      <div className="funding-facts">
        <div className="funding-offer">
          <b>{amount * payments} pt</b>
          <span>
            {amount} pt × {payments}回
          </span>
        </div>
        <div className="funding-risk">
          <b>未申告の援助</b>
          <span>
            相手に証拠をつかまれ、公表されると信用−20・残りの支給が停止します
          </span>
        </div>
      </div>
      <div className="disclosure-body">
        {!contract ? (
          <>
            <div className="organization-list">
              {view.catalog.organizations.map((organization) => {
                const required = policyById.get(organization.policyId);
                const eligible =
                  view.self.policies[required?.issue ?? "development"] ===
                  organization.policyId;
                return (
                  <article className="organization-card" key={organization.id}>
                    <div>
                      <b>{organization.label}</b>
                      <small>条件：{required?.label ?? "公約条件"}</small>
                      <small>
                        条件を維持すると最大{payments}回に分けて支給
                      </small>
                    </div>
                    <button
                      className="button button-small button-outline"
                      disabled={!allowed || !eligible}
                      onClick={() =>
                        connection.send(
                          {
                            type: "acceptFunding",
                            organizationId: organization.id,
                          },
                          `${organization.label}から援助を受ける`,
                        )
                      }
                    >
                      {!allowed
                        ? beforeOpen
                          ? "受付前"
                          : "受付終了"
                        : eligible
                          ? "条件を確認して受ける"
                          : "公約条件外"}
                    </button>
                  </article>
                );
              })}
            </div>
            <p className="field-hint">
              受付：試合開始 {formatMinutes(open)}〜{formatMinutes(close)}
              。受諾直後に初回分が入り、以後は{formatMinutes(interval)}
              ごとに支給されます。選挙資金は政策予算とは別です。
              候補者本人の資金集めは、適法に処理する個人献金などをまとめた通常の調達です。この画面は、架空の選挙規則で禁止されている未申告の団体資金援助です。政策への支持や推薦そのものは違反ではありません。
            </p>
          </>
        ) : (
          <>
            <div className="contract-status">
              <span className="contract-seal">
                {contract.exposed
                  ? "発覚"
                  : contract.stopped
                    ? "停止"
                    : remainingPayments === 0
                      ? "完了"
                      : "契約中"}
              </span>
              <div>
                <b>{contractOrg?.label ?? "団体援助"}</b>
                <small>
                  受領 {contract.payments}/{payments} 回 ·{" "}
                  {contract.exposed
                    ? "相手に公表され信用が低下"
                    : contract.stopped
                      ? "条件変更により以後の支給なし"
                      : remainingPayments === 0
                        ? "予定支給完了"
                        : "未申告の援助"}
                </small>
              </div>
            </div>
            <div className="funding-receipt-summary">
              {contract.exposed
                ? "相手に証拠を公表され、信用が20低下しました。今後の支給はありません。"
                : contract.stopped
                  ? "条件変更により今後の支給はありません。"
                  : remainingPayments > 0
                    ? `残り ${remainingPayments} 回（${remainingPayments * amount} pt） · 次回 ${formatTime(nextPaymentAt ?? view.elapsed)}`
                    : "予定された支給はすべて完了しました。"}
            </div>
            <div className="receipt-list">
              <b>受領記録</b>
              {view.self.receipts.length ? (
                view.self.receipts.map((receipt) => (
                  <div key={receipt.id}>
                    <span>{formatTime(receipt.at)} に入金</span>
                    <strong>+{receipt.amount}</strong>
                  </div>
                ))
              ) : (
                <p>支給記録はまだありません。</p>
              )}
            </div>
          </>
        )}

      </div>
    </section>
  );
}
function formatMinutes(seconds: number) {
  return `${Math.floor(seconds / 60)}分`;
}
function formatTime(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}
