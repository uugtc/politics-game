# 市長選・公開ルーム bot 補充 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 市長選の公開ルームで、作成から60秒以内に2人目が来なければ bot を入れ、開発時は待合室から即時補充できるようにする。

**Architecture:** サーバーが `candidate2` をセッションなしの bot 席として追加する。毎秒、bot 用プレイヤー表示を読んでコマンドを作り、人間と同じ待ち行列へ載せてから `step` する。戦略は `mayorBotCommands` に閉じ、今回は既定公約・準備完了・評価用標準巡回だけを返す。

**Tech Stack:** TypeScript, Fastify, Socket.IO, React, Vitest, Playwright, PostgreSQL migrations. 新規依存なし。

**Spec:** `docs/superpowers/specs/2026-12-27-mayor-public-bots-design.md`

## Global Constraints

- 作業ディレクトリは `/Users/seiju/Desktop/Programs/politics_game-feat-mayor-public-bots`、ブランチは `feat/mayor-public-bots`。
- 対象は市長選の公開ルームだけ。招待対戦へ bot を入れない。人数選択UIは出さない。当面2人固定。
- 締切は部屋の `createdAt` から60秒。判定は壁時計。試験は偽時計か `createdAt` の巻き戻しを使い、実時間で60秒待たない。
- bot 補充は `room.state.config.mayor` がある部屋だけ。旧1.x設定の試験部屋は従来どおり30分空室期限のみ。
- 締切補充の条件: 公開、待合、席1つ、ホスト接続中、`Date.now() - createdAt >= 60_000`。
- デバッグ API は `POST /api/rooms/:matchId/fill-bot`。`NODE_ENV === "production"` では拒否。画面ボタンは `import.meta.env.DEV` のときだけ。
- bot の情報条件は `candidate2` 向け `PlayerView` と同じ。住民内部評価・相手の秘密・未来ニュースを渡さない。
- 仮の巡回: 選挙経過0秒の次秒（適用時刻1）に先頭3地区へ地域活動30人、4地区目へ資金集め10人。適用時刻 1, 181, 361, … に本人が公約先頭分野で4地区を順に演説、`repeat: true`。買収・動員・契約・調査・公約変更・広告はしない。
- 勝敗・支持率・資金・信用の式は変えない。`docs/game-balance-evaluation.md` の既存結果は上書きしない。147試合は再実行しない。
- ユーザーが頼むまで git commit しない。計画中の Commit 手順は実行しない。
- 各タスクは失敗する試験を先に書き、実装後に関連試験を通す。

## File Structure

- Create: `apps/server/src/mayor-bot.ts` — bot 表示からコマンド配列を返す。
- Create: `apps/server/migrations/002_mayor_bot_seats.sql` — `session_id` を NULL 可にし `bot` 列を足す。
- Create: `apps/server/test/mayor-bot.test.ts` — 仮 bot の準備・巡回。
- Create: `apps/server/test/mayor-bot-rooms.test.ts` — 締切、招待、切断、競合、fill-bot。
- Create: `tests/e2e/mayor-bots.spec.ts` — 待合の残り時間、デバッグボタン、bot 印、招待では出ないこと。
- Modify: `apps/server/src/repository.ts` — `SeatRecord.sessionId` を `string | null`、`bot: boolean`。
- Modify: `apps/server/src/runtime.ts` — 締切補充、待ち行列への bot コマンド、接続扱い。
- Modify: `apps/server/src/rooms/routes.ts` — `fill-bot`。
- Modify: `apps/server/src/views.ts` — `recruitRemaining` と候補の `bot`。
- Modify: `apps/server/src/postgres.ts` — 移行読み込みと bot 席の保存・復元。
- Modify: `packages/protocol/src/views.ts` — 表示型。
- Modify: `apps/web/src/network/client.ts` — `fillBot`。
- Modify: `apps/web/src/screens/Lobby.tsx`, `Waiting.tsx` — 説明、残り時間、デバッグボタン。
- Modify: `apps/web/src/mayor/CampaignHeader.tsx`, `MayorGame.tsx`, `contenders.ts` — bot 印。
- Modify: `apps/server/test/rooms.test.ts` — 公開市長選の待合は60秒で bot が入るので、既存の31分試験は招待か旧設定のまま維持し、市長選公開の期限は新試験へ分ける。
- Modify: `docs/game-balance-calculation.md`, `docs/verification/balance-evaluation/README.md`。
- Do not modify: `docs/game-balance-evaluation.md` の既存数値、`docs/verification/balance-evaluation/mayor-run.mjs` の147試合本体。

---

### Task 1: bot 席の保存形

**Files:**
- Modify: `apps/server/src/repository.ts`
- Modify: `apps/server/test/repository.test.ts`
- Test: `apps/server/test/repository.test.ts`

**Interfaces:**
- Consumes: 既存 `SeatRecord`, `MemoryRepository.addSeat`
- Produces: `SeatRecord { candidateId: string; sessionId: string | null; bot: boolean }`。人間席は `bot: false` かつ `sessionId` あり。bot 席は `sessionId: null`, `bot: true`。`history` は `sessionId` が一致する人間席だけ返す。

- [ ] **Step 1: Write the failing test**

`apps/server/test/repository.test.ts` に追加する。

```ts
it("stores a bot seat without a session and still finds the human history", async () => {
  const repo = new MemoryRepository();
  await repo.createMatch({
    id: "m1",
    runId: "run",
    createdAt: 1,
    updatedAt: 1,
    status: "waiting",
    config: { rulesVersion: "2.0.0" } as never,
    seed: 7,
    seats: [{ candidateId: "candidate1", sessionId: "human", bot: false }],
    inputs: [],
    elapsedTicks: 0,
    views: null,
  });
  await repo.addSeat("m1", {
    candidateId: "candidate2",
    sessionId: null,
    bot: true,
  });
  const saved = await repo.history("m1", "human");
  expect(saved?.seats).toEqual([
    { candidateId: "candidate1", sessionId: "human", bot: false },
    { candidateId: "candidate2", sessionId: null, bot: true },
  ]);
  expect(await repo.history("m1", "missing")).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run apps/server/test/repository.test.ts`
Expected: FAIL。`bot` が型にない、または `addSeat` が `sessionId: null` を拒否する。

- [ ] **Step 3: Write minimal implementation**

`SeatRecord` を次にする。

```ts
export interface SeatRecord {
  candidateId: string;
  sessionId: string | null;
  bot: boolean;
}
```

`MemoryRepository.addSeat` の重複判定は、`seat.sessionId !== null` のときだけ `s.sessionId === seat.sessionId` を見る。`history` は `s.sessionId === sessionId` のまま。既存の `createMatch` 呼び出し側は後続タスクで `bot: false` を付けるまで、このタスクでは repository 試験用データだけ直せばよい。既存試験が `SeatRecord` を組み立てている箇所は `bot: false` を足す。

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run apps/server/test/repository.test.ts apps/server/test/rooms.test.ts apps/server/test/runtime.test.ts`
Expected: PASS。既存の席作成が型で落ちる場合は、人間席へ `bot: false` を足してから再実行する。

---

### Task 2: 仮 bot のコマンド関数

**Files:**
- Create: `apps/server/src/mayor-bot.ts`
- Create: `apps/server/test/mayor-bot.test.ts`
- Test: `apps/server/test/mayor-bot.test.ts`

**Interfaces:**
- Consumes: `PlayerView`（`phase`, `elapsed`, `mayor`）
- Produces: `mayorBotCommands(view: PlayerView): MayorCommand[]`。準備中は未完了なら公約と `ready`。選挙中は仕様の巡回。対象外フェーズは `[]`。

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { mayorScenarios } from "@politics/content";
import { createMatch, step } from "@politics/game-core";
import { buildPlayerView } from "../src/views.js";
import { mayorBotCommands } from "../src/mayor-bot.js";

function viewAt(state: ReturnType<typeof createMatch>) {
  return buildPlayerView(state, {
    matchId: "m",
    candidateId: "candidate2",
    connectionEpoch: 0,
    persistence: "volatile",
  });
}

describe("mayorBotCommands", () => {
  it("submits default pledges and ready during preparation", () => {
    const state = createMatch(mayorScenarios[0]!, ["candidate1", "candidate2"], 7);
    expect(mayorBotCommands(viewAt(state))).toEqual([
      { type: "mayorPledges", pledges: mayorScenarios[0]!.mayor!.defaultPledges },
      { type: "ready" },
    ]);
  });

  it("opens the campaign with the standard layout and repeating speech", () => {
    let state = createMatch(mayorScenarios[0]!, ["candidate1", "candidate2"], 7);
    state = step(state, [
      { candidateId: "candidate1", commandId: "a", applyAt: 1, command: { type: "ready" } },
      { candidateId: "candidate2", commandId: "b", applyAt: 1, command: { type: "ready" } },
    ]).state;
    expect(state.phase).toBe("campaign");
    expect(state.elapsed).toBe(0);
    const commands = mayorBotCommands(viewAt(state));
    expect(commands).toEqual([
      { type: "mayorOrder", id: "region-0", kind: "outreach", people: 30, districtId: "station-oldtown", issue: "development" },
      { type: "mayorOrder", id: "region-1", kind: "outreach", people: 30, districtId: "factory-riverside", issue: "development" },
      { type: "mayorOrder", id: "region-2", kind: "outreach", people: 30, districtId: "suburban", issue: "development" },
      { type: "mayorOrder", id: "fund", kind: "fundraise", people: 10, districtId: "hillside" },
      { type: "mayorCandidate", kind: "speech", districtId: "station-oldtown", issue: "development", repeat: true },
    ]);
  });
});
```

既定公約の先頭は `development.phased` なので演説争点は `development`。

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run apps/server/test/mayor-bot.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Write minimal implementation**

`apps/server/src/mayor-bot.ts`:

```ts
import type { MayorCommand, PlayerView } from "@politics/protocol";

export function mayorBotCommands(view: PlayerView): MayorCommand[] {
  const mayor = view.mayor;
  if (!mayor) return [];
  if (view.phase === "preparation") {
    if (view.candidates.find((c) => c.id === view.candidateId)?.ready) return [];
    return [
      { type: "mayorPledges", pledges: [...mayor.catalog.defaultPledges] },
      { type: "ready" },
    ];
  }
  if (view.phase !== "campaign") return [];
  const districtIds = view.catalog.districts.map((d) => d.id);
  const pledge = mayor.self.pledges[0];
  const issue =
    mayor.catalog.policies.find((p) => p.id === pledge)?.issue ?? "employment";
  const commands: MayorCommand[] = [];
  if (view.elapsed === 0) {
    districtIds.slice(0, 3).forEach((districtId, i) => {
      commands.push({
        type: "mayorOrder",
        id: `region-${i}`,
        kind: "outreach",
        people: 30,
        districtId,
        issue,
      });
    });
    commands.push({
      type: "mayorOrder",
      id: "fund",
      kind: "fundraise",
      people: 10,
      districtId: districtIds[3]!,
    });
  }
  if (view.elapsed % 180 === 0) {
    commands.push({
      type: "mayorCandidate",
      kind: "speech",
      districtId: districtIds[Math.floor(view.elapsed / 180) % 4]!,
      issue,
      repeat: true,
    });
  }
  return commands;
}
```

地区IDは `PlayerView.catalog.districts` の順を使う。市長選カタログの先頭は `station-oldtown`, `factory-riverside`, `suburban`, `hillside`。

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run apps/server/test/mayor-bot.test.ts`
Expected: PASS

---

### Task 3: 公開待合の締切補充

**Files:**
- Modify: `apps/server/src/runtime.ts`
- Modify: `apps/server/test/rooms.test.ts`
- Create: `apps/server/test/mayor-bot-rooms.test.ts`
- Test: `apps/server/test/mayor-bot-rooms.test.ts`

**Interfaces:**
- Consumes: Task 1 の `SeatRecord`
- Produces: `Runtime.fillBotSeat(room: Room): Promise<void>`。成功時 `candidate2` が `{ candidateId: "candidate2", sessionId: null, bot: true }`。`tick()` が条件を満たす部屋でこれを呼ぶ。`RECRUIT_MS = 60_000`。

- [ ] **Step 1: Write the failing test**

`apps/server/test/mayor-bot-rooms.test.ts`:

```ts
import { afterEach, expect, it, vi } from "vitest";
import { mayorScenarios } from "@politics/content";
import { Runtime } from "../src/runtime.js";
import { MemoryRepository } from "../src/repository.js";

const host = { id: "host", tokenHash: "h", expiresAt: Date.now() + 1e6 };
const guest = { id: "guest", tokenHash: "g", expiresAt: Date.now() + 1e6 };

async function openPublic() {
  const runtime = new Runtime(new MemoryRepository(), mayorScenarios);
  await runtime.initialize();
  const room = await runtime.createRoom(host, {
    scenarioId: mayorScenarios[0]!.scenarioId,
    name: "だれでも歓迎",
    visibility: "public",
  });
  runtime.connect(room.id, host.id);
  return { runtime, room };
}

afterEach(() => vi.useRealTimers());

it("does not add a bot before the 60s deadline", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(59_000);
  runtime.tick();
  expect(room.seats).toHaveLength(1);
  expect(runtime.view(room, "candidate1").phase).toBe("waiting");
});

it("adds a bot after 60s when the host is connected", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await Promise.resolve();
  expect(room.seats).toEqual([
    { candidateId: "candidate1", sessionId: "host", bot: false },
    { candidateId: "candidate2", sessionId: null, bot: true },
  ]);
  expect(runtime.view(room, "candidate1").phase).toBe("preparation");
});

it("does not add a bot to a private invitation room", async () => {
  vi.useFakeTimers();
  const runtime = new Runtime(new MemoryRepository(), mayorScenarios);
  await runtime.initialize();
  const room = await runtime.createRoom(host, {
    scenarioId: mayorScenarios[0]!.scenarioId,
    name: "だれでも歓迎",
    visibility: "private",
  });
  runtime.connect(room.id, host.id);
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  expect(room.seats).toHaveLength(1);
});

it("does not add a bot while the host is disconnected, then fills after reconnect", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  const connection = [...room.epochs.keys()][0]!;
  runtime.disconnect(room.id, "candidate1", room.epochs.get("candidate1")!);
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  expect(room.seats).toHaveLength(1);
  runtime.connect(room.id, host.id);
  runtime.tick();
  await Promise.resolve();
  expect(room.seats.some((s) => s.bot)).toBe(true);
  expect(connection).toBe("candidate1");
});

it("keeps a human joiner and does not add a bot", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  await runtime.joinRoom(guest, room.id);
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  expect(room.seats.map((s) => s.bot)).toEqual([false, false]);
});

it("never seats more than two candidates when join and fill race", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  const fill = runtime.drainFills();
  const join = runtime.joinRoom(guest, room.id).catch((error: Error) => error);
  await Promise.all([fill, join]);
  expect(room.seats).toHaveLength(2);
  expect(new Set(room.seats.map((s) => s.candidateId)).size).toBe(2);
});
```

`fillBotSeat` が async なら、試験側で `await runtime.flush()` か補充完了を待つ。実装は `tick` 内で補充を開始し、同じ tick の終わりまでに席が揃うようにする。`tick` を async にはしない。補充は `tick` から `void this.fillBotSeat(room)` ではなく、席追加を同期的にメモリへ反映し、保存は既存 `flush` に任せる。`repository.addSeat` は async なので、`tick` から呼ぶなら `fillBotSeat` を同期メモリ更新＋ `room.dirty = true` にし、永続化は次の flush で行う。既存 `joinRoom` は参加時に `addSeat` を await している。bot 補充も tick 内で await できないなら、メモリを先に更新し `dirty` にする。Postgres の `saveMatch` は seats を更新しないので、bot 席は `addSeat` で INSERT する必要がある。したがって `tick` は同期のまま、補充処理は `pendingFill` フラグを立て、`flush` または専用の `drainFills()` で await する。試験は次で待つ。

```ts
runtime.tick();
await runtime.drainFills();
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run apps/server/test/mayor-bot-rooms.test.ts`
Expected: FAIL。60秒後も席が1つのまま。

- [ ] **Step 3: Write minimal implementation**

`runtime.ts` に定数と処理を足す。

```ts
export const RECRUIT_MS = 60_000;

private filling = new Set<string>();

private shouldFillBot(room: Room) {
  return (
    !!room.state.config.mayor &&
    room.visibility === "public" &&
    room.seats.length === 1 &&
    room.state.phase !== "finished" &&
    room.connected.has("candidate1") &&
    Date.now() - room.createdAt >= RECRUIT_MS
  );
}

async drainFills() {
  await Promise.all([...this.filling].map((id) => this.fillBotSeat(id)));
}

async fillBotSeat(id: string) {
  const room = this.rooms.get(id);
  if (!room || room.joining || room.seats.length >= 2) return;
  room.joining = true;
  this.filling.add(id);
  try {
    const seat = { candidateId: "candidate2", sessionId: null, bot: true };
    await this.repository.addSeat(id, seat);
    room.seats.push(seat);
    room.connected.add("candidate2");
    room.dirty = true;
    this.onUpdate(room);
  } finally {
    room.joining = false;
    this.filling.delete(id);
  }
}
```

`tick()` の `seats.length < 2` 分岐で、空室30分期限の前に `shouldFillBot(room)` なら `this.filling.add(room.id)` する。`create-app.ts` の時計コールバックは `runtime.tick(); void runtime.drainFills();` にする。試験は `tick` のあと `await runtime.drainFills()`。

`joinRoom` は既存どおり `room.joining` を見る。bot 補充中の参加は `ROOM_UNAVAILABLE`。人間参加が先なら `seats.length >= 2` で補充しない。

`createRoom` / `joinRoom` の人間席に `bot: false` を付ける。`connect` は bot 席をセッション検索しない。

既存 `apps/server/test/rooms.test.ts` は `@politics/content` の旧 `config` を使うので、`mayor` が無く bot は入らない。31分の期待はそのまま残す。

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run apps/server/test/mayor-bot-rooms.test.ts apps/server/test/rooms.test.ts`
Expected: PASS

---

### Task 4: 表示と毎秒の bot 操作

**Files:**
- Modify: `packages/protocol/src/views.ts`
- Modify: `apps/server/src/views.ts`
- Modify: `apps/server/src/runtime.ts`
- Modify: `apps/server/src/create-app.ts`
- Modify: `apps/server/test/mayor-bot-rooms.test.ts`
- Test: `apps/server/test/mayor-bot-rooms.test.ts`

**Interfaces:**
- Consumes: `mayorBotCommands(view)`, bot 席
- Produces: `PlayerView.recruitRemaining?: number`, `PlayerView.candidates[].bot: boolean`。`runtime.view` が公開待合で残り秒を載せる。試合 tick で bot コマンドを `bot-` ID で待ち行列へ足す。

- [ ] **Step 1: Write the failing test**

```ts
it("exposes recruit remaining time only for public waiting rooms", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(15_000);
  const view = runtime.view(room, "candidate1");
  expect(view.recruitRemaining).toBe(45);
  expect(view.candidates.every((c) => c.bot === false)).toBe(true);
});

it("queues default bot preparation commands after fill", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await runtime.drainFills();
  runtime.tick();
  expect(room.queue.some((i) => i.candidateId === "candidate2" && i.command.type === "ready")).toBe(true);
  runtime.tick();
  expect(room.state.candidates.find((c) => c.id === "candidate2")?.ready).toBe(true);
  expect(runtime.view(room, "candidate1").candidates.find((c) => c.id === "candidate2")?.bot).toBe(true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run apps/server/test/mayor-bot-rooms.test.ts`
Expected: FAIL。`recruitRemaining` が undefined。

- [ ] **Step 3: Write minimal implementation**

`packages/protocol/src/views.ts` の `PlayerView` に足す。

```ts
recruitRemaining?: number;
```

候補型に `bot: boolean` を足す。

`buildPlayerView` は `ctx.bots?: Set<string>` と `ctx.recruitRemaining?: number` を受け、候補へ `bot: ctx.bots?.has(c.id) ?? false` を載せる。`runtime.view` は bot 席 ID を集め、公開待合なら

```ts
recruitRemaining: Math.max(0, Math.ceil((room.createdAt + RECRUIT_MS - Date.now()) / 1000))
```

を渡す。招待待合では `recruitRemaining` を付けない。

`tick()` で席が2つ揃ったあと、bot 席ごとに:

```ts
const view = this.view(r, seat.candidateId);
for (const command of mayorBotCommands(view)) {
  r.queue.push({
    candidateId: seat.candidateId,
    commandId: `bot-${randomUUID()}`,
    applyAt: this.nextAt(r),
    command,
  });
}
```

bot は `connected` に入れたまま、`disconnect` は人間席だけ。公開待合の毎秒表示更新は `tick` の待合分岐で `this.onUpdate(room)` する。`create-app.ts` の `onUpdate` は人間席の socket にだけ送る。bot 席に socket はない。

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run apps/server/test/mayor-bot-rooms.test.ts apps/server/test/mayor.test.ts apps/server/test/views.test.ts`
Expected: PASS。既存ビュー試験が候補オブジェクトの完全一致なら `bot: false` を期待値へ足す。

---

### Task 5: 開発用 fill-bot API

**Files:**
- Modify: `apps/server/src/rooms/routes.ts`
- Modify: `apps/server/src/runtime.ts`
- Modify: `apps/server/test/app.test.ts`
- Modify: `apps/web/src/network/client.ts`
- Test: `apps/server/test/app.test.ts`

**Interfaces:**
- Consumes: `Runtime.fillBotSeat`, `Runtime.connect` 済みホスト
- Produces: `POST /api/rooms/:matchId/fill-bot`。成功 200 `{ ok: true }`。拒否は 403/404/409。`api.fillBot(matchId)`。

- [ ] **Step 1: Write the failing test**

`apps/server/test/app.test.ts` に、既存 `makeServer` を使って追加する。市長選設定で部屋を作る必要がある。`createApp` の既定 configs は `mayorScenarios`。

```ts
it("lets a connected public host fill a bot outside production and rejects production", async () => {
  const { server } = await makeServer();
  const session = await server.app.inject({ method: "GET", url: "/api/session" });
  const token = cookieOf(session).split("=")[1]!;
  const created = await server.app.inject({
    method: "POST",
    url: "/api/rooms",
    headers: { origin },
    cookies: { kawase_session: token },
    payload: { scenarioId: "employment", visibility: "public", name: "だれでも歓迎" },
  });
  const matchId = created.json().matchId as string;
  server.runtime.connect(matchId, session.json().id);
  const filled = await server.app.inject({
    method: "POST",
    url: `/api/rooms/${matchId}/fill-bot`,
    headers: { origin },
    cookies: { kawase_session: token },
    payload: {},
  });
  expect(filled.statusCode).toBe(200);
  expect(server.runtime.rooms.get(matchId)?.seats.some((s) => s.bot)).toBe(true);

  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const denied = await server.app.inject({
      method: "POST",
      url: `/api/rooms/${matchId}/fill-bot`,
      headers: { origin },
      cookies: { kawase_session: token },
      payload: {},
    });
    expect(denied.statusCode).toBe(404);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
```

`session.json().id` がセッション ID か、cookie 解決後の id かを既存 `/api/session` 応答に合わせる。試験内で `runtime.connect` する代わりに、実装が HTTP だけでは socket 未接続なら、fill-bot は「席に座っていること」を必須にし、接続判定は runtime の `connected` を見る。試験では `connect` を呼ぶ。

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run apps/server/test/app.test.ts`
Expected: FAIL with 404 on `/fill-bot` before the route exists.

- [ ] **Step 3: Write minimal implementation**

`registerRoomRoutes` に追加する。production 判定は `process.env.NODE_ENV === "production"`。条件を満たさなければ `ROOM_UNAVAILABLE`。成功時 `await runtime.fillBotSeat(id)`。招待、満席、他人、未接続、終了は拒否。

`apps/web/src/network/client.ts`:

```ts
fillBot: (matchId: string) =>
  request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(matchId)}/fill-bot`, {
    method: "POST",
    body: "{}",
  }),
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run apps/server/test/app.test.ts`
Expected: PASS

---

### Task 6: PostgreSQL の bot 席

**Files:**
- Create: `apps/server/migrations/002_mayor_bot_seats.sql`
- Modify: `apps/server/src/postgres.ts`
- Test: `apps/server/test/persistence.test.ts`（DATABASE_URL が無い通常の `npm test` では対象外。統合試験がある場合だけ実行）

**Interfaces:**
- Consumes: Task 1 の `SeatRecord`
- Produces: 移行後、bot 席を INSERT/SELECT できる。`history` は人間の `session_id` で引ける。

- [ ] **Step 1: Write the migration and loader change first, with a unit-level SQL assertion if no DB**

`002_mayor_bot_seats.sql`:

```sql
ALTER TABLE seats ALTER COLUMN session_id DROP NOT NULL;
ALTER TABLE seats ADD COLUMN IF NOT EXISTS bot boolean NOT NULL DEFAULT false;
```

`postgres.ts` の `initialize` で `001_initial.sql` のあとにこのファイルを読む。INSERT は `bot` を含める。SELECT は `candidate_id, session_id, bot`。`sessionId` は `s.session_id` が null なら `null`。

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 3: If DATABASE_URL is available, run integration**

Run: `npm run test:integration`
Expected: PASS。DB が無ければ実行せず、完了報告に「PostgreSQL 統合は未実行」と書く。

---

### Task 7: 待合・ロビー・試合画面

**Files:**
- Modify: `apps/web/src/screens/Lobby.tsx`
- Modify: `apps/web/src/screens/Waiting.tsx`
- Modify: `apps/web/src/mayor/contenders.ts`
- Modify: `apps/web/src/mayor/CampaignHeader.tsx`
- Modify: `apps/web/src/mayor/MayorGame.tsx`
- Modify: `apps/web/src/mayor/Pledges.tsx`（準備画面に候補一覧がある場合）
- Test: `apps/web/test/mayor-debug.test.ts` は対象外。画面は E2E と手動確認。

**Interfaces:**
- Consumes: `view.recruitRemaining`, `view.candidates[].bot`, `api.fillBot`
- Produces: ロビー文言、待合の「あと m:ss で bot が入ります」、DEV ボタン「今すぐbotを入れる」、候補名横の `bot` 印。

- [ ] **Step 1: Update lobby copy**

公開ルームの説明を「一覧に表示して、参加者を募集。1分以内に相手が来なければ bot が入ります」にする。招待の説明は変えない。人数選択は足さない。

- [ ] **Step 2: Update waiting room**

`Waiting` で `view.recruitRemaining !== undefined` なら見出し近くに残り時間を出す。秒は既存 `clock` 相当で `m:ss`。席の `small` は、bot なら `bot`、接続済みなら `入室済み`、それ以外は `参加待ち`。`import.meta.env.DEV` かつ公開待合なら「今すぐbotを入れる」ボタンを置き、`api.fillBot(view.matchId)` を呼ぶ。閉じるボタンの位置は変えない。

- [ ] **Step 3: Show the bot mark in preparation and campaign**

`contenders` に `bot` を通す。`CampaignHeader` の名前横、準備ヘッダー付近の候補表示に、`bot` なら `<span className="desk-self">bot</span>` を出す。地図の「相手」表記は変えない。

- [ ] **Step 4: Typecheck**

Run: `npm run typecheck`
Expected: PASS

---

### Task 8: E2E と文書

**Files:**
- Create: `tests/e2e/mayor-bots.spec.ts`
- Modify: `playwright.mayor.config.ts` の `testMatch` を `mayor*.spec.ts` にするか、既存 `mayor.spec.ts` に試験を足す。既存招待試験を壊さない。
- Modify: `docs/game-balance-calculation.md`
- Modify: `docs/verification/balance-evaluation/README.md`
- Modify: `docs/superpowers/specs/2026-12-27-mayor-public-bots-design.md` の状態行を実装着手後に合わせてよい。

**Interfaces:**
- Consumes: 画面と fill-bot
- Produces: E2E と計算・評価文書

- [ ] **Step 1: Write the failing E2E**

```ts
import { test, expect } from "@playwright/test";
import { guest } from "./helpers.js";

test("public waiting shows the bot deadline and the debug fill starts preparation", async ({ browser }) => {
  const a = await guest(browser);
  const page = await a.newPage();
  await page.goto("/?mode=mayor");
  await page.getByRole("button", { name: "公開ルームを作成" }).click();
  await expect(page.getByText(/あと \d:\d\d で bot が入ります/)).toBeVisible();
  await page.getByRole("button", { name: "今すぐbotを入れる" }).click();
  await expect(page.getByText("重点公約を組み立てる")).toBeVisible();
  await page.getByRole("button", { name: "公約を確定して準備完了" }).click();
  await expect(page.getByRole("region", { name: "全市の公開支持率" })).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".desk-score")).toContainText("bot");
});

test("invitation waiting does not offer bot fill", async ({ browser }) => {
  const a = await guest(browser);
  const page = await a.newPage();
  await page.goto("/?mode=mayor");
  await page.getByRole("radio", { name: "招待対戦" }).check();
  await page.getByRole("button", { name: "招待ルームを作成" }).click();
  await expect(page.getByRole("button", { name: "招待リンクをコピー" })).toBeVisible();
  await expect(page.getByText(/bot が入ります/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "今すぐbotを入れる" })).toHaveCount(0);
});
```

E2E の Vite は development なのでボタンが出る。準備完了後、bot も ready なら選挙が始まる。始まらない場合は `__test/advance` で準備を進める。

- [ ] **Step 2: Run E2E to verify it fails**

Run: `npx playwright test --config playwright.mayor.config.ts`
Expected: 新試験が FAIL。既存招待試験は PASS のまま。

- [ ] **Step 3: Fix remaining UI gaps found by E2E**

残り時間の正規表現、ボタン名、準備完了後の遷移を画面に合わせる。

- [ ] **Step 4: Update calculation and evaluation docs**

`docs/game-balance-calculation.md` の市長選2.0節へ、締切60秒、公開のみ、bot 席、仮巡回、情報条件、招待では補充しないことを追記する。式は変えないと明記する。

`docs/verification/balance-evaluation/README.md` へ評価項目を足す。

- bot 補充あり / なし（人間が締切前に入る）
- 1分待つ費用
- デバッグ即時開始
- 招待では補充しない
- 仮 bot は標準巡回し、対抗しない

`docs/game-balance-evaluation.md` は更新しない。人間対仮 bot の勝率は未測定と完了報告に書く。

- [ ] **Step 5: Run full verification**

Run:

```sh
npm run typecheck
npm test
npm run build
npx playwright test --config playwright.mayor.config.ts
```

Expected: すべて PASS。続けて開発サーバーで PC 1280×720 とスマホ 390×844 を確認する。見る操作は、公開ルーム作成、残り時間、デバッグボタン、準備完了、選挙の bot 印と巡回、招待では bot が入らないこと。狭い画面で残り時間とボタンが欠けないこと。

手動確認できなければ、完了報告に未確認と書く。

---

## Spec coverage

- 公開のみ・60秒・ホスト接続: Task 3
- 招待は補充しない: Task 3, 8
- デバッグボタンと production 拒否: Task 5, 7, 8
- bot 席保存: Task 1, 6
- 仮巡回と情報条件: Task 2, 4
- 画面の残り時間と bot 印: Task 7, 8
- 計算・評価文書: Task 8
- 人数選択を出さない: Task 7
- 147試合を再実行しない: Task 8
