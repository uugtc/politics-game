# 政治ゲームMVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. ユーザーが分担を選んだ場合のみsuperpowers:subagent-driven-developmentを検討する。Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 2人がPCブラウザーからリアルタイム市長選を準備・対戦・開票まで遊べるMVPを作る。

**Architecture:** 単一サーバーが試合の正本を持ち、参加者別に情報を選別して配信する。ルール計算・調整データ・通信・画面を分離し、進行中の状態はメモリー、権限と履歴はDBに置く。

**Tech Stack:** TypeScript / React / Vite / Node.js 24 LTS / Fastify / Socket.IO 4 / Zod / PostgreSQL + pg / Vitest / Playwright / npm workspaces。

**Spec:** [全体設計](../../political-game-mvp-design.md)（第16節を優先）、[技術設計](../../political-game-architecture.md)。2026-10-20に実装・ローカル検証を実施。最終結果と未実施項目は[検証報告](../../verification/implementation-report.md)を参照。

## Global Constraints

- 人間2人、4地区、8集団、各2〜3タイプ、3争点。準備最大120秒・活動1080秒。
- 早い調査・公表期限を設けない。調査は開始境界までの受領を調べ、記録があれば確実に発見する。
- 候補者一覧を使い、内部支持計算を4候補でも検査する。4人UI・NPCは実装しない。
- 初期資金100、本人1、スタッフ2、広告1、信用60。金額と時間は調整データに置く。
- 情勢は30秒更新で地区別の支持率・無支持率を無料公開。公約調査はスタッフ45秒・4ptで完了時点の争点の重視度と各公約への5段階の賛否を取得する（2026-10-21の了承により変更）。
- 取引受付120〜600秒、支給15×3回、間隔120秒。団体は非独占、1候補1契約。
- 切断90秒で敗北、投票締切が同時または先なら投票を優先。両者切断なら無効。サーバー復旧からの試合再開は対象外。
- 終了まで相手の秘密を送信しない。終了後も詳細履歴は参加者限定。
- git init / git commitを行わない。sources/を変更しない。契約・課金・公開はこの実装計画の自動実行対象外。
- 最初は固定シナリオ。公開MVPまでに3シナリオ・公開ルーム一覧を加える。

## Review Focus

1. 同一指示の再送・古い接続・二重タブ：二重課金も相手の席操作も起きない（Task 4）。
2. 終了境界の完了・公表・切断：処理順で候補が優遇されず、投票確定後に票が変わらない（Task 3、5）。
3. 秘密がエラー・原因説明・復帰状態から漏れる：送信した全JSONを検査する（Task 4、5）。
4. DB停止・サーバー再起動・更新：保存成功を偽らず、競技上の敗北にしない（Task 6、8）。
5. 候補IDの順番・4人の支持計算・資金不足：対称性と割合の保存、継続行動の停止が成立する（Task 2、3）。

## 作成するファイルの責任

```text
package.json / package-lock.json / tsconfig.base.json / .gitignore
packages/content/src/{types,city,policies,scenarios,balance}.ts
packages/game-core/src/{types,create-match,step,actions,support,funding,evidence,tally}.ts
packages/protocol/src/{commands,views,events,index}.ts
apps/server/src/{app,main}.ts
apps/server/src/auth/sessions.ts
apps/server/src/rooms/{service,routes}.ts
apps/server/src/matches/{runtime,clock,command-gateway,view,registry}.ts
apps/server/src/db/{pool,repository,migrate}.ts
apps/server/migrations/001_initial.sql
apps/web/src/{main,App}.tsx
apps/web/src/network/client.ts
apps/web/src/screens/{Lobby,Preparation,Campaign,Results}.tsx
apps/web/src/components/{DistrictMap,ActionPanel,PolicyPanel,FundingPanel,Timeline}.tsx
apps/web/src/styles.css
各packageのpackage.json / tsconfig.json、apps/web/index.html / vite.config.ts
vitest.config.ts / playwright.config.ts / tests/e2e/ / tests/load/
docker-compose.yml / Dockerfile / .env.example / docs/runbook.md
```

ファイル名は初期の作業割当。肥大化した画面は分割してよいが、ルールを画面へ移さない。以下のテストファイルは対象と同じpackageに置き、rootのtestスクリプトから実行する。

## Task 1：動く骨組みと通信契約

**対象：** root設定、各workspace設定、contentの全ファイル、protocolの全ファイル、core/types.ts、server/app.ts・main.ts、web/main.tsx・App.tsx・index.html・vite.config.ts。

**契約：** contentは`GameConfig`を提供。coreの`MatchState`は内部状態、protocolの`PlayerView`は公開情報と本人情報だけ。`GameCommand`は公約選択、準備完了、活動開始・停止・予約、公約変更、援助受諾、証拠公表、降参の判別可能な共用体。封筒・接続世代・slotRevisionは技術設計第5節に従う。

- [x] npm workspacesとNode 24の実行条件を設定。依存の互換性をインストール時に確認し、ロックファイルを生成する。
- [x] `packages/content/test/config.test.ts`で政策参照、予算内の既定値、人口・タイプ比率、ニュース・団体の参照先を検証し、通る固定データを作る。最初のシナリオだけを有効にする。
- [x] `packages/protocol/test/commands.test.ts`で未知の指示、過大入力、不正なID、数値異常を拒否する検査を作る。指示の型を実装する。
- [x] serverに`/health`、webに接続状態を表示し、ローカル起動できる最小構成を作る。
- [x] rootに`npm run typecheck`、`npm test`、`npm run build`、`npm run dev`を定義し、前3つが成功することを確認する。

**完了：** 画面とサーバーが起動し、街データと通信契約を検査できる。

## Task 2：住民・政策・支持の計算

**対象：** core/create-match.ts・support.ts・tally.ts、`packages/game-core/test/support.test.ts`・`tally.test.ts`。

**入力：** `GameConfig`、候補ID一覧、シード。**出力：** `createMatch(config, candidateIds, seed): MatchState`、`updateSupport(state, seconds: 1): MatchState`、`tally(state): ElectionResult`。時刻や乱数を関数内部で外部から取得しない。

- [x] 同じ政策・同じ活動の候補の支持が等しいこと、候補の列挙順を変えても得票が変わらないことを先にテストする。
- [x] 2候補・4候補それぞれで支持と無支持の合計1、負の支持なし、政策理解が低相性候補の不利にも働くことを検査する。
- [x] 技術設計第3節の支持式、接触の逓減、タイプ別の集計を実装する。初期支持は同じ式から生成する。
- [x] 全市で合算してから候補ごとに切り捨て、同票なら引き分けになる集計を実装する。表示の丸めで勝者を決めない。
- [x] `npm test -- packages/game-core/test/support.test.ts packages/game-core/test/tally.test.ts`が成功し、同じ入力で繰り返し同じ結果になることを確認する。

**完了：** 画面・通信なしで、異なる公約が住民へ届いた場合の支持を計算できる。

## Task 3：18分の活動と時計

**対象：** core/step.ts・actions.ts、server/matches/clock.ts、`packages/game-core/test/actions.test.ts`・`boundaries.test.ts`、`apps/server/test/clock.test.ts`。

**契約：** `step(state, inputs: AppliedInput[]): StepResult`は一秒だけ進め、`StepResult`はstate・各指示の確定結果・内部イベントを返す。`AppliedInput`は認証済み候補ID・ID・適用秒・指示を持つ。`advanceTo(monotonicMs)`が必要回数stepを呼ぶ。

- [x] 移動15秒、演説60秒、資金集め60秒、調査45秒、回復90秒、広告準備15秒の境界を仮想時計でテストする。移動中の切替で所要時間を短縮できないことも含める。
- [x] 即時中断・次の予約・反復、予約優先、継続活動の重なり、スタッフ再配置、着手金不返還、完了時だけの収入を実装する。
- [x] 資金を1/60単位の整数で扱う。資金不足で全継続活動停止、無料資金集めで回復、勝手に活動再開しないことをテストする。
- [x] 公約変更の60秒・信用−5・変更争点の理解半減、予算検査を実装する。変更完了後は全活動が新政策を訴えることを検査する。
- [x] 技術設計第4節の処理順を実装。締切時の完了は反映し、その境界で新たに実行する指示は拒否する。投票と切断期限の同時到来も検査する。
- [x] 遅れたタイマーの追いつきと5秒以上の停止時の障害通知をテストする。
- [x] `npm test -- packages/game-core/test apps/server/test/clock.test.ts`を通し、仮想時間で一試合完走する。

**完了：** 公約・通常活動・支持・開票を一つの時計で再現できる。

## Task 4：招待対戦と本人別の情報

**対象：** server/auth/sessions.ts、rooms/配下、matches/runtime.ts・command-gateway.ts・view.ts・registry.ts、web/network/client.ts、Lobby.tsx・Preparation.tsx・Campaign.tsx・Results.tsx、DistrictMap.tsx・ActionPanel.tsx・PolicyPanel.tsx・Timeline.tsx・styles.css。

**契約：** `submit(session, envelope): Receipt`、`buildPlayerView(state, candidateId): PlayerView`。runtimeが席を解決し、受付と適用を分ける。DB実装までは`SessionRepository`と`MatchRepository`のメモリー版をテスト用に注入する。永続化した公開運用はTask 6以降。

- [x] `apps/server/test/commands.test.ts`で重複ID、権限のないmatchId、古い接続世代、不一致slotRevision、過大・過頻度入力を拒否するテストを書く。
- [x] `apps/server/test/views.test.ts`で送信JSONに相手の資金・スタッフ・予約が含まれず、無料情勢が30秒ごとにしか変わらないことを確認する。
- [x] ゲストCookie・招待入室・二人揃ってからの準備時計・同時公約公開・既定公約適用を実装する。
- [x] 指示の受付・適用結果と重複排除を実装。切断時は操作を止め、再接続で未確定IDの確認と全状態取得を行う。二重タブの旧接続を無効化する。
- [x] 地図・活動・公約・予約・費用・残り時間・開票を操作できる画面を作る。サーバーが返した確定状態と操作待ち表示を分ける。
- [x] `tests/e2e/invite-match.spec.ts`で独立した2ブラウザーから入室・公約選択・行動・開票を確認する。`reconnect.spec.ts`で復帰・旧接続切断・90秒・両者切断・投票優先を確認する。
- [x] `npm test`、`npm run test:e2e`、`npm run build`を成功させる。E2E用の時間短縮は本番設定へ混ぜない。

**完了：** 手元で2人が基本の市長選を最後まで遊べる。ここで初回試遊を行い、操作量と支持の納得感を記録する。

## Task 5：秘密援助・調査・ニュース

**対象：** core/funding.ts・evidence.ts・step.ts、content/scenarios.ts、server/matches/view.ts、web/FundingPanel.tsx・ActionPanel.tsx・Timeline.tsx、`packages/game-core/test/funding.test.ts`・`evidence.test.ts`・`news.test.ts`、`tests/e2e/secrets.spec.ts`。

**契約：** 既存のstepへ契約・受領・証拠・公表イベントを統合。内部`Evidence`は対象候補・受領記録ID・対象時刻を持つ。公表命令は証拠IDのみを指定し、証拠の所有と未公表をサーバーで検証する。

- [x] 同じ団体が両候補へ支給できる、各候補一契約、離脱後も過去受領が残る、支給と条件離脱が同時なら停止、をテストして実装する。
- [x] 調査90秒・費用10・同一対象同種の重複禁止を実装する。開始境界の対象範囲、開始後受領の除外、空振り文言、途中中断を検査する。
- [x] 公表の信用−20・後続支給停止・二重罰則禁止を実装。早い締切や成功率80%を導入しない。
- [x] 17分直前の調査開始を許すが、投票までに間に合わない旨を表示する。終了境界で完成した証拠による投票後の再集計を禁止する。
- [x] 世論調査の取得時刻・5ポイント幅表示、信用の粗い区分、原因説明を実装。秘密受領だけでは公開信用表示が変わらないことを検査する。
- [x] 8分の固定ニュースと120秒の重視度移行を実装。乱数種と同じ入力から同じ結果が再現されることを確認する。
- [x] secrets.spec.tsで全受信メッセージを記録し、公表前の相手の契約・証拠がなく、終了後は両者の振り返りに表示されることを検査する。
- [ ] `npm test`と`npm run test:e2e`を通し、援助なし／あり・早い／遅い公表を同条件で比較して試遊記録へ残す。

**完了：** 招待版のゲーム内容が一通り揃う。面白さは自動テストの成功だけで合格にしない。

## Task 6：保存と障害対応

**対象：** server/db/配下、migrations/001_initial.sql、docker-compose.yml、.env.example、`apps/server/test/persistence.test.ts`・`recovery.test.ts`。

**契約：** Task 4のrepository契約をPostgreSQLへ実装。`saveFinishedMatch(matchId, events, result): Promise<void>`は一意制約とトランザクションで重複保存を防ぐ。`invalidatePreviousRuns(runId): Promise<number>`が残った進行中試合を無効化する。

- [x] セッション・試合・席・連番イベント・結果の表と索引、接続プール上限5、移行手順を作る。空DBと既に適用済みのDBの双方で安全に起動することを確認する。
- [x] 一試合の記録と設定複製からcoreを再実行して結果一致を検査する。別バージョンは黙って同じ処理をせず、対象ルール版がないと明示する。
- [x] DB切断時の新規開始停止・既存試合の継続・保存待ち表示・復旧後再試行を実装する。上限2MiB超過の無効化と結果二重保存も検査する。
- [x] サーバー強制終了と再起動で敗北者を作らず無効になること、結果が未保存なら成功表示しないことを確認する。
- [x] 30日保持・7日セッションの期限整理、履歴取得の参加者権限確認を実装する。
- [x] `npm run test:integration`を実DBで通す。DB準備ができない環境では未検証と明記し、通った扱いにしない。

**完了：** 招待テストを保存付きで運用でき、障害時の扱いが確認できる。

## Task 7：公開MVPの画面とシナリオ

**対象：** content/scenarios.ts、server/rooms/配下、web/screens/Lobby.tsx・Preparation.tsx・Results.tsx、`tests/e2e/public-rooms.spec.ts`・`accessibility.spec.ts`、`docs/playtest-log.md`。

- [x] 雇用不安・交通混雑・生活サービス不足の3設定と各ニュース候補を追加。シナリオを準備前に全員へ見せ、開始後は変更しない。
- [x] 空き公開ルーム一覧・満席競合・無人待合室30分の整理を実装する。招待専用ルームは一覧に出さない。
- [x] 説明・コスト・待ち時間・中断時の損失を整え、キーボード操作・文字による情勢表示・1280×720での操作を確認する。
- [ ] 18分の通常速度で試遊し、15〜30分での完走、判断を説明できるか、公約に複数の勝ち筋があるかを記録する。候補側を入れ替えて比べる。
- [ ] 全体設計第14節に沿って、常時支持表示との比較、不正必須化、定時調査の固定化、忙しすぎ／待つだけの問題を記録して調整する。
- [x] 関連E2E、typecheck、buildを通す。調整したルールには該当する回帰検査を追加する。

**完了：** 公開版の機能が揃い、試遊結果と残る問題を説明できる。

## Task 8：公開前の負荷確認と運用手順

**対象：** Dockerfile、`tests/load/matches.ts`、`docs/runbook.md`、server/main.ts・rooms/service.ts。

- [x] メンテナンス時の新規入室・開始停止、進行試合がゼロになるまで待つ操作を作る。停止猶予だけで18分待てると仮定しない。
- [x] 稼働・受付可否・保存失敗を確認できる監視と、秘密値を含まないログを整える。公開設定で検証用の全情報表示を禁止する。
- [x] 同時10試合・20接続、30分の負荷試験を実行。往復100msの条件で指示反映p95が1.5秒以内か、メモリー・処理遅れ・通信量を記録する。
- [ ] 対象リージョンと必要サイズを測定結果から選び、Webサービス＋DB＋追加費用の月額見積りと公開手順を作る。この工程では有料資源を自動作成しない。
- [x] `npm run typecheck`、`npm test`、`npm run test:integration`、`npm run test:e2e`、`npm run build`を最終変更に対して実行し、実施結果を記録する。

**完了：** 公開できるビルド、検証記録、具体的費用、更新・障害手順が揃う。実際の公開はこの成果物を確認してから行う。

## 自己点検記録

2026-10-20：全体設計第1〜16節と照合。世界・政策・住民はTask 1〜2、活動・支持・締切はTask 3、画面・入室・情報はTask 4、援助・調査・ニュースはTask 5、履歴・障害はTask 6、公開ルームと試遊はTask 7、運用はTask 8に対応。5つの重点リスクに検査を割り当てた。仕様の時間・金額と、新たな調整値を区別した。これは文書上の点検であり、製品コード・性能・ゲームバランスの検証ではない。

## 実装状況（2026-10-20）

機能実装と自動検証は実施済み。実DB付き30分・10試合・最小20接続の負荷試験も終了コード0で完了し、指示反映p95は約1.07秒（人工往復100ms込み）、全10試合の開票・保存を確認した。Task4/5の初回の人による試遊、Task7の通常速度の操作感・バランス比較、Task8の実際のクラウド地域における性能選定は未実施であり、計画全体の完了・公開可とは扱わない。詳細は検証報告を参照。契約・課金・公開、git init/commitは行っていない。
