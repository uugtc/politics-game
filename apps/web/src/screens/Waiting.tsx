import { useState } from "react";
import { api } from "../network/client";
import type { PlayerView } from "@politics/protocol";
import { clock } from "../mayor/Operations";
export default function Waiting({
  view,
  shareUrl,
  leaveMatch,
}: {
  view: PlayerView;
  shareUrl: string;
  leaveMatch: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState("");
  const [filling, setFilling] = useState(false);
  const publicWaiting = view.recruitRemaining !== undefined;
  const leave = async () => {
    try {
      await api.leaveRoom(view.matchId);
      leaveMatch();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "待合室を閉じることができませんでした。",
      );
    }
  };
  const copy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setNotice("招待リンク欄の文字を選択してコピーしてください。");
    }
  };
  const fillBot = async () => {
    if (filling) return;
    setFilling(true);
    setNotice("");
    try {
      await api.fillBot(view.matchId);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "bot を入れることができませんでした。",
      );
    } finally {
      setFilling(false);
    }
  };
  return (
    <main className="waiting-shell">
      <header className="app-header">
        <a className="brand-lockup" href="#" aria-label="川瀬市長選挙">
          <span className="seal">川</span>
          <span>
            <b>川瀬市</b>
            <small>市長選挙対戦室</small>
          </span>
        </a>
        <span className="phase-chip">対戦相手を待っています</span>
      </header>
      <section className="waiting-card">
        <div className="waiting-emblem" aria-hidden="true">
          <span>市</span>
        </div>
        <p className="eyebrow">ELECTION ROOM · {view.catalog.scenarioLabel}</p>
        <h1>
          もう一つの陣営を
          <br />
          待っています。
        </h1>
        {view.recruitRemaining !== undefined && (
          <p>あと {clock(view.recruitRemaining)} で bot が入ります</p>
        )}
        {import.meta.env.DEV && publicWaiting && (
          <button
            className="button button-outline"
            disabled={filling}
            onClick={() => void fillBot()}
          >
            {filling ? "bot を入れています…" : "今すぐbotを入れる"}
          </button>
        )}
        <p>
          対戦相手が入室すると、準備時間が始まります。公約は準備完了まで相手に公開されません。
        </p>
        {notice && <p role="status">{notice}</p>}
        <div className="candidate-queue">
          {view.candidates.map((candidate, index) => (
            <div className="queue-seat" key={candidate.id}>
              <span className="seat-number">0{index + 1}</span>
              <span>
                <b>{candidate.name}</b>
                <small>
                  {candidate.bot
                    ? "bot"
                    : candidate.connected
                      ? "入室済み"
                      : "参加待ち"}
                </small>
              </span>
              <i
                className={candidate.connected ? "seat-dot here" : "seat-dot"}
              />
            </div>
          ))}
        </div>
        {shareUrl && (
          <div className="waiting-invite">
            <label htmlFor="invite-link">招待リンク</label>
            <input
              id="invite-link"
              value={shareUrl}
              readOnly
              onFocus={(event) => event.currentTarget.select()}
            />
            <button className="button button-primary" onClick={copy}>
              {copied ? "コピーしました" : "招待リンクをコピー"}{" "}
              <span aria-hidden="true">↗</span>
            </button>
          </div>
        )}
        <button className="text-button" onClick={() => void leave()}>
          待合室を閉じてロビーへ戻る
        </button>
      </section>
      <div className="waiting-note">
        <span className="live-dot" />
        この画面を開いたままお待ちください
      </div>
    </main>
  );
}
