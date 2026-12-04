# 複数回議会選挙・都市政治運営 Implementation Plan

> **For agentic workers:** 実行は本セッションで継続する。superpowers:executing-plans の継続実行・記録・最終レビューの原則に従い、境界を固定した通信実装と画面実装だけを superpowers:dispatching-parallel-agents で分担する。ユーザーの実装指示を受領済みのため、計画承認の往復は追加しない。

**Goal:** 既存市長選を維持し、4政党・選挙2回・政治運営2期・ソロ／オンラインの新モードを遊べるようにする。

**Architecture:** 新モードのコンテンツ、純粋な状態遷移、通信型を専用ファイルに分ける。既存のゲストセッションとSocket.IOサーバーを使い、新しい名前空間とHTTP経路で接続する。状態・受領結果は新モード専用の保存領域へ保存し、市長選の状態型へ混在させない。

**Tech Stack:** 既存TypeScript・React・Fastify・Socket.IO・PostgreSQL・Vitest・Playwright。新しい実行時依存を増やさない。

**Spec:** ../specs/2026-11-04-governance-design.md

## Global Constraints

- ブランチ codex/multi-election-governance。git init・commit・pushを行わない。
- 4政党40議席、準備120秒／選挙360秒×2／組閣60秒×2／運営720秒×2。
- 1期4年度、各年度180秒。社会の進行は運営中のみ。ソロ以外は停止不可。
- 秘密得点目標なし。党の公開理念を固定割当。配点・得点・財政予測の前提を公開。
- 人間とNPCの情報制約をそろえる。私的交渉、投票前の他党の賛否、活動資金を漏らさない。
- 計算仕様と評価方法を同時更新。旧結果を上書きしない。未評価範囲を明記する。

## Review Focus

- 他人のセッション・党ID・非公開の投票や交渉へのアクセスは拒否し、エラー経由でも漏らさない。
- 審議終了と同時の入力・修正後の古い版の賛否は成立条件に混入させない。
- 最終期の借入・将来費用・借り換え・未完成工事を、終了時刻の外へ逃がして加点できない。
- 組閣不成立・予算否決・切断で4党40議席が消えず、既存サービスを直ちに無意味な全停止にしない。
- サーバー復旧・再送・同一ブラウザーの複数接続で二重支出・二重投票・権限の巻き戻りを起こさない。

## ファイルとインターフェース

- packages/protocol/src/governance.ts：公開型・指示・受領結果・構造化交渉。既存indexから再export。
- packages/content/src/governance.ts：4地区、理念4、政策12、タイミングと初期値。既存3争点型を変更しない。
- packages/game-core/src/governance/{types,finance,simulation,legislature,campaign,npc,view,index}.ts：新モード専用。公開入口は @politics/game-core/governance。
- apps/server/src/governance/{runtime,routes,storage}.ts：権限・接続世代・再送・保存・復旧。
- apps/server/migrations/002_governance.sql：既存市長選と別のスナップショット保存。
- apps/web/src/governance/{GovernanceApp,GovernanceBoard,CampaignBoard,NegotiationPanel,PolicyComposer,Results}.tsx と専用CSS：モード選択、待合、準備、選挙、議会、結果。
- docs/implementation/governance-progress.md：実行記録・決定と未検証事項。

コアの安定インターフェース：

```ts
createGovernanceMatch(options: { id: string; seed: number; humanPartyIds: string[]; config?: Partial<GovernanceConfig> }): GovernanceState;
advanceGovernance(state: GovernanceState, seconds?: number): void;
applyGovernanceCommand(state: GovernanceState, partyId: string, command: GovernanceCommand): GovernanceReceipt;
governanceView(state: GovernanceState, partyId: string): GovernanceView;
setGovernanceConnection(state: GovernanceState, partyId: string, connected: boolean): void;
forecastFinance(state: GovernanceState): FinanceForecast;
```

状態はJSON保存可能。サーバーは所有する状態を更新し、クライアントへはallowlistで生成したGovernanceViewだけを返す。送信入力は実行時検証し、partyIdはセッションの席から解決する。

HTTP：GET /api/governance/lobby、POST /api/governance/rooms（name、humanSeats 1..4、visibility）、POST /api/governance/rooms/:id/join（inviteCode）、POST /api/governance/rooms/:id/start。開始前に人間枠を埋め、ホストが開始。プライベート招待は既存参加者の再入室権限と分ける。

Socket.IO名前空間 /governance、auth {matchId}。イベントview、command、receipts、receipt。command {commandId,connectionEpoch,command}、自党はサーバー側で決める。再接続で新しい世代を発行し旧接続を無効化。UI経路は ?mode=governance&match=...&invite=... とする。

### Task 1: 通信契約・コンテンツ・財政の計算

- [x] 公開型と上記コア署名を固定し、4党・12政策・4理念を設定する。
- [x] 先に packages/game-core/test/governance-finance.test.ts を作り、現金と借入の区別、有用な借入、継続不能な支出、全残債満期の予測、未成立財源の除外を失敗で確認する。
- [x] finance.ts で税収・元利返済・維持費・残工事費を試算する。単年度赤字は現金で補える。残債額の一律減点なし。
- [x] 予測は満期・確定支出の最終時点まで進め、残債返済後の定常収支も確認する。追加借入を財源にしない。現在実現している成果を、財源で維持可能な規模に補正する。
- [x] 根拠となる算式・例を docs/game-balance-calculation.md に追加する。

### Task 2: 2期の進行・選挙・議会・NPC

- [x] 先に governance.test.ts で2回の選挙と2期採点、議席合計、組閣不成立、未投票と固定期限、版違い投票、上程枠、約束が投票を強制しないことを失敗で確認する。
- [x] types.ts／simulation.ts／campaign.ts／legislature.ts を実装する。状態はモード専用に保ち、市長選のMatchStateを置換しない。
- [x] 採決の処理順は、その秒までの継続処理→完成・会計・締切→その秒に到達した新規入力。修正後は投票をリセットし、締切の新規投票は不可。
- [x] 公開理念の目標から、NPCは配分・公約・組閣支持・法案・修正要求・賛否を決める。自分宛て以外の交渉や相手の非公開賛否を使わない。
- [x] private-view.test.ts と npc.test.ts で非公開情報と無操作の全行程を確認する。

### Task 3: ソロ／オンライン・保存・復旧（担当を分離可能）

- [x] 専用runtime・routes・storageと型付き保存領域を作る。既存Repositoryには新モード保存の任意拡張を設け、MemoryRepositoryとPostgresRepositoryで実装する。
- [x] createAppへ新モードを登録し、既存時計・flush・停止・maintenanceに組み込む。CreatedAppへgovernanceを追加する。
- [x] 先に apps/server/test/governance.test.ts で1〜4人入室、招待権限、ホスト開始、切断復帰、接続世代、再送、投票秘匿、再起動後の復元を確認する。
- [x] 保存が使えない場合に成功を偽装しない。定期保存と終了時保存を直列化し、古いスナップショットが新しいものを上書きしない。
- [x] 入力サイズ・頻度・名前／短文長・数値・対象ID・フェーズを検証する。外部入力による設定上書き・試合時間の短縮は本番APIに置かない。

### Task 4: 操作画面・説明・対戦確認（担当を分離可能）

- [x] 新モード入口とロビー、招待、待合、準備、選挙配分・党首活動、組閣、政策作成、審議／投票、交渉、財政予測、2期の結果を実装する。
- [x] 画面の説明は専門用語を抑え、現在の操作・費用・効果・締切・制約を示す。短文がNPCの条件判断に使われないことを明示する。
- [x] 先に画面またはE2Eで、主な操作と対戦画面の表示を確認する。テスト専用の時間送り経路を既存tests/e2e/server.tsに追加し、本番APIへ混入させない。
- [x] tests/e2e/governance.spec.ts でソロ全行程、3〜4人同期、更新後の復帰、私的交渉と採決結果、スマートフォン幅を確認する。

### Task 5: 評価・文書・統合確認

- [x] 新モード専用の評価スクリプト・manifest・検証を docs/verification/governance-evaluation/ に作る。
- [x] 理念の席替え、協力／放置／裏切り、借入・未完成・終盤支出、投票同時刻、NPC制約を比較する。全合法公約・全戦略の網羅評価と称しない。
- [x] docs/game-balance-calculation.md、docs/verification/balance-evaluation/README.md、docs/game-balance-evaluation.md、README.md を実装と同期する。
- [x] npm test、npm run typecheck、npm run build、関連Playwrightと必要な既存対戦の回帰確認を実行する。
- [x] 変更全体を別の読み手でレビューし、重大な問題は回帰テスト付きで直す。ユーザーの指示がない限りコミット・pushしない。

## 自己点検

設計の各節を上記タスクへ対応付けた。財政と採点の式はTask 1、議席と審議はTask 2、セッション・保存・情報選別はTask 3、全操作はTask 4、旧版保全と評価条件はTask 5。未知の係数は仮値として公開し、試遊で検証する。操作と通信の境界は同じprotocol型で固定し、担当ファイルは重複させない。

## 実行結果の補足

実装と限定評価を完了。UIは専用フォルダーのGovernanceAppにまとめ、私的情報／NPC／進行のテストはgovernance.test.ts等に集約した。検証範囲と共有ツリーの並行変更の影響はdocs/implementation/governance-progress.mdとdocs/verification/governance-implementation-2026-11-04/README.mdを参照。チェック済みは今回の新モードの実装範囲を示し、人間の試遊や全戦略の最適性は含めない。
