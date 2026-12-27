import { clock } from "./Operations";
import { useEffect, useState } from "react";
import { buildPlayerView } from "../../../server/src/views";
import { advance, enqueue, startDebug } from "./debugMatch";
import MayorGame from "./MayorGame";
import { timerTone } from "./stockTone";

export default function MayorDebug() {
  const [match, setMatch] = useState(() =>
    startDebug(new URLSearchParams(location.search).get("debug") === "prep"),
  );
  const { state, paused, pending, message } = match;
  useEffect(() => {
    if (paused || state.phase === "finished") return;
    const timer = window.setInterval(() => setMatch((m) => (m.paused ? m : advance(m, 1))), 1000);
    return () => window.clearInterval(timer);
  }, [paused, state.phase]);
  const view = buildPlayerView(state, {
    candidateId: "candidate1",
    matchId: "local-debug",
    connectionEpoch: 1,
    persistence: "volatile",
  });
  const prep = state.phase === "preparation";
  const remaining = prep ? view.preparationRemaining : view.remaining;
  const action = paused ? "再生" : "一時停止";
  const controls = (
    <button
      type="button"
      className={"sim-clock " + (prep ? "mayor-timer" : "mayor-countdown")}
      data-tone={timerTone(remaining)}
      aria-label={action + " · 残り" + clock(remaining)}
      title={message || action}
      onClick={() => setMatch((m) => ({ ...m, message: "", paused: !m.paused }))}
    >
      <span>
        {message ? "指示エラー" : pending.length ? "予約 " + pending.length : prep ? "公約の準備" : "投票まで"}
      </span>
      <b>
        {paused ? "▶" : "Ⅱ"} {clock(remaining)}
      </b>
    </button>
  );
  return (
    <MayorGame
      view={view}
      debugControls={controls}

      connection={{ send: (command) => setMatch((m) => enqueue(m, command)) }}
      leaveMatch={() => location.assign("?mode=mayor")}
    />
  );
}
