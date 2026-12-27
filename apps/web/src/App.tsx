import { useEffect, useState, useSyncExternalStore } from "react";
import type { LobbyData } from "@politics/protocol";
import { api, MatchConnection, type RoomEntry } from "./network/client";
import Lobby from "./screens/Lobby";
import Preparation from "./screens/Preparation";
import Campaign from "./screens/Campaign";
import Results from "./screens/Results";
import Waiting from "./screens/Waiting";
import ModeSelection, { resolveGameMode } from "./screens/ModeSelection";
import GovernanceApp from "./governance/GovernanceApp";
import MayorGame from "./mayor/MayorGame";

export default function App() {
  const mode = resolveGameMode(location.search, true);
  if (mode === "governance") return <GovernanceApp />;
  if (mode === "mayor") return <MayorApp />;
  return <ModeSelection governanceEnabled />;
}

function MayorApp() {
  const [boot, setBoot] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [lobby, setLobby] = useState<LobbyData | null>(null);
  const [connection, setConnection] = useState<MatchConnection | null>(null);
  const [shareUrl, setShareUrl] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        // Establish the guest session before making any other request.
        await api.session();
        const data = await api.lobby();
        if (!live) return;
        setLobby(data);
        setBoot("ready");
        const query = new URLSearchParams(location.search);
        const matchId = query.get("match");
        const inviteCode = query.get("invite") ?? undefined;
        const resumeId = matchId ?? data.resumeMatchId;
        if (resumeId) {
          try {
            const joined = await api.joinRoom(resumeId, inviteCode);
            if (live)
              openMatch(joined, inviteCode ? makeInviteUrl(joined) : "");
          } catch (err) {
            if (live) setError(readError(err));
          }
        }
      } catch (err) {
        if (live) {
          setError(readError(err));
          setBoot("error");
        }
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  useEffect(
    () => () => {
      connection?.close();
    },
    [connection],
  );

  function openMatch(room: RoomEntry, url = "") {
    setShareUrl(url || (room.inviteCode ? makeInviteUrl(room) : ""));
    const route = new URL(location.href);
    route.search = "";
    route.searchParams.set("match", room.matchId);
    history.replaceState(null, "", route);
    connection?.close();
    setConnection(new MatchConnection(room.matchId));
  }

  async function refreshLobby() {
    const data = await api.lobby();
    setLobby(data);
    return data;
  }

  function leaveMatch() {
    connection?.close();
    setConnection(null);
    setShareUrl("");
    const clean = `${location.pathname}?mode=mayor${location.hash}`;
    history.replaceState(null, "", clean);
    void refreshLobby().catch((err) => setError(readError(err)));
  }

  if (boot === "loading")
    return (
      <div className="boot-screen">
        <div className="seal">川</div>
        <p>川瀬市の選挙準備室を開いています…</p>
      </div>
    );
  if (boot === "error")
    return (
      <main className="fatal-screen">
        <div className="seal">川</div>
        <h1>接続を準備できませんでした</h1>
        <p>{error}</p>
        <button
          className="button button-primary"
          onClick={() => location.reload()}
        >
          もう一度読み込む
        </button>
      </main>
    );
  if (connection)
    return (
      <MatchApp
        connection={connection}
        shareUrl={shareUrl}
        leaveMatch={leaveMatch}
      />
    );
  return (
    <Lobby
      data={lobby}
      error={error}
      onClearError={() => setError("")}
      onRefresh={refreshLobby}
      onOpenMatch={openMatch}
      onError={(message) => setError(message)}
    />
  );
}

function MatchApp({
  connection,
  shareUrl,
  leaveMatch,
}: {
  connection: MatchConnection;
  shareUrl: string;
  leaveMatch: () => void;
}) {
  const state = useSyncExternalStore(
    connection.subscribe,
    connection.getSnapshot,
    connection.getSnapshot,
  );
  const view = state.view;
  return (
    <>
      {state.message && (
        <div className="global-toast" role="status">
          {state.message}
          <button
            aria-label="通知を閉じる"
            onClick={() => connection.dismissMessage()}
          >
            ×
          </button>
        </div>
      )}
      {!state.connected && (
        <div className="connection-banner" role="status">
          {state.socketConnected
            ? "再接続しました。最新の選挙状況を確認するまで操作を一時停止しています。"
            : "接続が切れています。選挙時計は進行しています。操作は再接続まで停止中です。"}
        </div>
      )}
      <div
        className={state.connected ? "match-inputs" : "match-inputs locked"}
        inert={!state.connected}
      >
        {view?.phase === "waiting" && (
          <Waiting view={view} shareUrl={shareUrl} leaveMatch={leaveMatch} />
        )}
        {view?.mayor && view.phase !== "waiting" && <MayorGame view={view} locked={!state.connected} connection={connection} leaveMatch={leaveMatch} />}
        {!view?.mayor && view?.phase === "preparation" && (
          <Preparation view={view} connection={connection} />
        )}
        {!view?.mayor && view?.phase === "campaign" && (
          <Campaign
            view={view}
            connection={connection}
            pending={state.pending}
          />
        )}
        {!view?.mayor && view?.phase === "finished" && (
          <Results view={view} leaveMatch={leaveMatch} />
        )}
      </div>
      {!view && (
        <main className="boot-screen">
          <div className="seal">川</div>
          <p>選挙状況を同期しています…</p>
        </main>
      )}
    </>
  );
}

function makeInviteUrl(room: RoomEntry): string {
  const url = new URL(location.href);
  url.search = "";
  url.searchParams.set("match", room.matchId);
  if (room.inviteCode) url.searchParams.set("invite", room.inviteCode);
  return url.toString();
}
function readError(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "予期しないエラーが発生しました。";
}
