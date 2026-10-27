# Web client

A Japanese React/Vite client for the Kawase City mayoral election. It uses only `@politics/protocol` types in the browser; the server's participant-specific `PlayerView` is the authoritative game state.

## Flow

- Lobby: load `/api/session` before `/api/lobby`; create public or invitation rooms, join an open room, and show the scenario before entering preparation.
- Preparation: choose one policy per issue within the public budget, choose an opening focus, then confirm readiness.
- Campaign: select one of four districts, run candidate/staff/advertising slots, inspect public outlook and polls, compare public platforms, and review own funding/evidence privately.
- Results: show final and district vote counts, campaign logs for both candidates, funding/investigation records, and persistence state.

The client sends `command` envelopes with a fresh UUID, current connection epoch, and (for slot commands) the latest slot revision. Pending command IDs are stored per match, queried with `receipts` after reconnect, and never replayed. Controls remain inert until a new `view` snapshot arrives.

## Browser labels useful for E2E

- Lobby: `今回の街の課題`, `対戦名`, `公開ルーム`, `招待対戦`, `公開ルームを作成`, `招待ルームを作成`, `公開ルーム一覧を更新`, `参加する`.
- Waiting: `招待リンク`, `招待リンクをコピー`, `ロビーへ戻る`.
- Preparation: `最初に訴える争点`, `公約を確定して準備完了`.
- Campaign: `4つの地区`, `陣営の行動`, per-slot `今すぐ開始` / `中断して切替`, `終了後に予約`, `活動を停止`; `降参` asks for a second confirmation.
- Results: `開票結果`, `地区別の得票`, `陣営の振り返り`, `新しい対戦へ`.

## Local development

`npm run dev --workspace @politics/web` serves Vite and proxies `/api` and `/socket.io` to `http://localhost:3001`. `npm run build --workspace @politics/web` builds the production bundle.
