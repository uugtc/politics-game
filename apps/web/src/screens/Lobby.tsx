import { useEffect, useState } from "react";
import type { LobbyData } from "@politics/protocol";
import { api, type RoomEntry } from "../network/client";

export default function Lobby({
  data,
  error,
  onClearError,
  onRefresh,
  onOpenMatch,
  onError,
}: {
  data: LobbyData | null;
  error: string;
  onClearError: () => void;
  onRefresh: () => Promise<LobbyData>;
  onOpenMatch: (room: RoomEntry, shareUrl?: string) => void;
  onError: (message: string) => void;
}) {
  const [scenarioId, setScenarioId] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [roomName, setRoomName] = useState("だれでも歓迎");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const first = data?.scenarios[0];
    if (first && !scenarioId) setScenarioId(first.id);
  }, [data, scenarioId]);

  async function createRoom() {
    if (!scenarioId || loading) return;
    setLoading(true);
    onClearError();
    try {
      const room = await api.createRoom({
        scenarioId,
        visibility,
        name: roomName,
      });
      const url = new URL(location.href);
      url.search = "";
      url.searchParams.set("match", room.matchId);
      if (room.inviteCode) url.searchParams.set("invite", room.inviteCode);
      const share = visibility === "private" ? url.toString() : "";
      if (share && navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(share);
          setNotice("招待リンクをコピーしました。対戦相手に共有してください。");
        } catch {
          setNotice(
            "待合室を作成しました。招待リンクをコピーして共有してください。",
          );
        }
      }
      onOpenMatch(room, share);
    } catch (err) {
      onError(toMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function join(matchId: string) {
    setLoading(true);
    onClearError();
    try {
      onOpenMatch(await api.joinRoom(matchId));
    } catch (err) {
      onError(toMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function refresh() {
    setLoading(true);
    onClearError();
    try {
      await onRefresh();
      setNotice("公開ルーム一覧を更新しました。");
    } catch (err) {
      onError(toMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const selectedScenario = data?.scenarios.find(
    (scenario) => scenario.id === scenarioId,
  );
  return (
    <main className="lobby-page">
      <header className="masthead">
        <a
          className="brand-lockup"
          href="#top"
          aria-label="川瀬市長選挙 ホーム"
        >
          <span className="seal">川</span>
          <span>
            <b>川瀬市</b>
            <small>市長選挙対戦室</small>
          </span>
        </a>
        <div className="masthead-meta">
          <span className="live-dot" />
          オンライン対戦 <span className="edition">第 01 号</span>
          {import.meta.env.DEV && <a className="mode-back" href="?mode=mayor&debug=1">市長選デバッグ</a>}
          <a className="mode-back" href="/">モード選択へ</a>
        </div>
      </header>

      <section className="lobby-hero" id="top">
        <div className="hero-copy">
          <p className="eyebrow">2人対戦 · リアルタイム選挙ゲーム</p>
          <h1>
            街を読み、
            <br />
            <em>選挙戦に勝て。</em>
          </h1>
          <p className="hero-text">
            再開発か、暮らしの足もとか。公約と選挙活動を組み立て、もう一つの陣営との選挙戦へ。
          </p>
          <a className="text-link" href="#how-to-play">
            遊び方を見る <span aria-hidden="true">↓</span>
          </a>
          <div className="hero-stats">
            <span>👥 2人対戦</span>
            <span>⏱ 約20分</span>
            <span>🗺️ 4地区</span>
          </div>
        </div>
        <div
          className="hero-art"
          aria-label="川瀬市の川沿いと街の風景"
          role="img"
        >
          <div className="sun" />
          <svg viewBox="0 0 530 330" aria-hidden="true" focusable="false">
            <path
              className="hill hill-back"
              d="M0 212 106 155l68 45 84-97 80 70 85-51 107 75v133H0z"
            />
            <path
              className="hill hill-front"
              d="M0 238 81 196l82 28 89-67 77 53 99-39 102 47v112H0z"
            />
            <path className="river" d="M0 268q112-37 234 8t296-2v56H0z" />
            <path
              className="bridge"
              d="M174 235h244M209 220v31m45-44v53m47-47v48m46-54v64m45-54v50"
            />
            <g className="buildings">
              <path d="M36 209h34v57H36zM76 191h46v74H76zM128 214h27v52h-27zM367 186h30v69h-30zM404 170h53v87h-53zM462 202h39v54h-39z" />
              <path d="M93 180h12v11H93zM419 158h17v12h-17z" />
            </g>
            <path
              className="tree"
              d="m28 260 12-26 12 26zm7-2h10v12H35zM326 254l11-24 12 24zm6-1h10v13h-10z"
            />
          </svg>
          <span className="art-caption">暮らしの風景、その先へ。</span>
        </div>
      </section>

      {error && (
        <div className="inline-alert" role="alert">
          <span>{error}</span>
          <button
            className="icon-button"
            aria-label="エラーを閉じる"
            onClick={onClearError}
          >
            ×
          </button>
        </div>
      )}
      {notice && (
        <p className="inline-notice" role="status">
          {notice}
        </p>
      )}

      {data?.resumeMatchId && (
        <div className="inline-notice">
          <span>参加中の対戦があります。</span>
          <button
            className="button button-outline"
            onClick={() => void join(data.resumeMatchId!)}
          >
            参加中の対戦に戻る
          </button>
        </div>
      )}
      <section className="lobby-content" aria-label="対戦の準備">
        <section
          className="panel create-panel"
          aria-labelledby="create-heading"
        >
          <div className="panel-topline">
            <span className="section-index">01</span>
            <span>NEW ELECTION</span>
          </div>
          <h2 id="create-heading">対戦を始める</h2>
          <p className="muted">
            街の課題を選び、対戦相手を招待するか、公開ルームで募集します。
          </p>
          <label className="field-label" htmlFor="scenario-choice">
            今回の街の課題
          </label>
          <select
            id="scenario-choice"
            value={scenarioId}
            onChange={(e) => setScenarioId(e.target.value)}
            disabled={!data?.scenarios.length}
          >
            {(data?.scenarios ?? []).map((scenario) => (
              <option key={scenario.id} value={scenario.id}>
                {scenario.label}
              </option>
            ))}
          </select>
          {selectedScenario && (
            <p className="scenario-description">
              {selectedScenario.description}
            </p>
          )}
          <label className="field-label" htmlFor="room-name">
            対戦名
          </label>
          <select
            id="room-name"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
          >
            <option value="だれでも歓迎">だれでも歓迎</option>
            <option value="初めての選挙">初めての選挙</option>
            <option value="じっくり対戦">じっくり対戦</option>
            <option value="気軽に対戦">気軽に対戦</option>
          </select>
          <fieldset className="visibility-options">
            <legend className="field-label">対戦相手の募集</legend>
            <label
              className={
                visibility === "public" ? "choice-card selected" : "choice-card"
              }
            >
              <input
                type="radio"
                name="visibility"
                value="public"
                checked={visibility === "public"}
                onChange={() => setVisibility("public")}
              />
              <span>
                <b>公開ルーム</b>
                <small>一覧に表示して、参加者を募集。1分以内に相手が来なければ bot が入ります</small>
              </span>
            </label>
            <label
              className={
                visibility === "private"
                  ? "choice-card selected"
                  : "choice-card"
              }
            >
              <input
                type="radio"
                name="visibility"
                value="private"
                checked={visibility === "private"}
                onChange={() => setVisibility("private")}
              />
              <span>
                <b>招待対戦</b>
                <small>招待リンクを知っている人だけ</small>
              </span>
            </label>
          </fieldset>
          <button
            className="button button-primary create-button"
            disabled={loading || !data?.accepting || !scenarioId}
            onClick={createRoom}
          >
            {loading
              ? "準備しています…"
              : visibility === "private"
                ? "招待ルームを作成"
                : "公開ルームを作成"}{" "}
            <span aria-hidden="true">↗</span>
          </button>
          {!data?.accepting && (
            <p className="field-hint">現在、新しい対戦を受け付けていません。</p>
          )}
        </section>

        <section className="panel rooms-panel" aria-labelledby="rooms-heading">
          <div className="panel-topline">
            <span className="section-index">02</span>
            <span>OPEN ROOMS</span>
            <button
              className="refresh-button"
              onClick={refresh}
              disabled={loading}
              aria-label="公開ルーム一覧を更新"
            >
              ↻ 更新
            </button>
          </div>
          <div className="rooms-heading">
            <h2 id="rooms-heading">公開ルーム</h2>
            <span className="count-pill">{data?.rooms.length ?? 0} 件</span>
          </div>
          <p className="muted">参加者が1人のルームへ入室できます。</p>
          {data?.rooms.length ? (
            <ul className="room-list">
              {data.rooms.map((room) => (
                <li key={room.id}>
                  <div className="room-symbol" aria-hidden="true">
                    市
                  </div>
                  <div className="room-info">
                    <b>{room.name}</b>
                    <span>
                      {room.scenarioLabel} · 参加者 {room.players}/2
                    </span>
                  </div>
                  <button
                    className="button button-outline"
                    disabled={loading || room.players >= 2}
                    onClick={() => join(room.id)}
                  >
                    {room.players >= 2 ? "満席" : "参加する"}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-rooms">
              <span className="empty-icon" aria-hidden="true">
                ○
              </span>
              <b>募集中のルームはありません</b>
              <span>新しいルームを作成して、対戦相手を待ちましょう。</span>
            </div>
          )}
          <div className="rooms-footnote">
            <span className="live-dot" />{" "}
            {data?.accepting ? "新しいルームを受付中" : "現在受付停止中"}
          </div>
        </section>
      </section>

      <section
        className="how-to"
        id="how-to-play"
        aria-labelledby="how-heading"
      >
        <div>
          <p className="eyebrow">A CAMPAIGN IN THREE STEPS</p>
          <h2 id="how-heading">準備から開票まで</h2>
        </div>
        <ol>
          <li>
            <span>1</span>
            <b>公約を選ぶ</b>
            <small>街の課題と予算を見て、政策を組み立てる。</small>
          </li>
          <li>
            <span>2</span>
            <b>陣営を動かす</b>
            <small>本人・スタッフ・広告で街へ働きかける。</small>
          </li>
          <li>
            <span>3</span>
            <b>結果を振り返る</b>
            <small>地区ごとの票と選挙中の判断を確かめる。</small>
          </li>
        </ol>
      </section>
      <footer className="site-footer">
        <span>川瀬市長選挙対戦室</span>
        <span>架空の都市・人物による対戦シミュレーション</span>
      </footer>
    </main>
  );
}
function toMessage(err: unknown): string {
  return err instanceof Error
    ? err.message
    : "予期しないエラーが発生しました。";
}
