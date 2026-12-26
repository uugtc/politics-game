# 市長選拡充 Implementation Plan

> 実行方式：このセッションで順次実装。ユーザー承認済みのため追加の承認待ちは行わない。コミットしない。

**Goal:** 中傷・情報窃取を除く市長選2.0を、旧版対戦記録と別モードの作業を保ちながら実装する。
**Architecture:** 既存の試合・通信・保存境界を共有し、2.0の状態を追加のmayor領域で管理する。1.xの計算と記録再現は既存経路に維持する。新規試合は2.0設定を使う。
**Tech Stack:** 既存TypeScript、React、Fastify、Socket.IO、Zod、Vitest、Playwright。新依存なし。
**Spec:** ../specs/2026-11-04-mayor-expansion-design.md

## Global Constraints

- 20分、準備3分、9争点27施策、政策予算12、通常100人、追加最大40人、7組織、資金/地域活動の2調査。
- 公約集合は上限件数なし、排他と予算を検証。支持・寄付・人員・証拠の二重計上を防止する。
- 中傷・情報窃取・失格・当選後運営を含めない。
- 他の未コミット変更を戻さない。git init/commitしない。現ブランチでファイル単位に変更する。
- 毎タスクで失敗する挙動テストを先に実行し、実装後に関連テストを通す。

## Review Focus

- 同秒の双方の寄付回収、人員再配置、違法人員の期限と処分で順序依存や人数増殖が起きないこと。
- 公約変更に伴う財源と契約条件の変更を一括適用すること。
- 相手の内部属性評価・配置・契約・証拠を公開ビューへ混ぜないこと。
- 無資金・債務でも無料の調達/説明行動ができること。
- 旧リプレイと既存モードを2.0の状態として解釈しないこと。

## Task 1: コンテンツと計算境界

Files: packages/content/src/mayor/*, types.ts, index.ts; packages/content/test/mayor.test.ts。
Produces: MayorConfig、MayorIssue、MayorPolicy、MayorResident、MayorOrganization、mayorScenarios、validateMayorPledges、mayorPolicyRating。
- [x] 人口保存、分野内複数選択、排他、財源、生活属性による評価差のREDテスト。
- [x] コンテンツと有界な政策集合評価を実装しGREEN。

## Task 2: 人員・寄付・支持のシミュレーション

Files: packages/game-core/src/mayor/*, create-match.ts, step.ts, types.ts; packages/protocol/src/mayor.ts, commands.ts, views.ts; game-core/test/mayor*.test.ts。
Consumes: Task 1のコンテンツ。Produces: MatchState.mayor、mayorコマンド、決定的なstepと投票結果。
- [x] 人数超過拒否、分割同値、移動、調査進捗、双方の寄付余力、支持保存、無料復帰のRED。
- [x] 新版分岐と人員/候補者/支持/寄付/公約変更を実装しGREEN。

## Task 3: 組織・不正・調査・処分

Files: game-core/src/mayor/{organizations,investigation}.ts; game-core/test/mayor-secrets.test.ts。
Consumes: MayorStateの人員・資金・支持。Produces: 契約・事件・証拠・債務・追加人員の履歴。
- [x] 複数契約、受給後解約、調査期間、種類分離、重複告発、期限/摘発時の人員保存、終盤制約のRED。
- [x] 契約/買収/動員/調査/処分/返済を実装しGREEN。

## Task 4: サーバー・保存・秘密情報

Files: server/src/{app,views,replay}.ts, protocol/src/{views,mayor}.ts; server/test/mayor.test.ts。
Produces: PlayerView.mayorと新規試合の2.0設定、保存記録の再現。
- [x] 相手の秘密の非送信、再接続、適用指示によるリプレイ一致、旧版維持のRED。
- [x] 既存ルーム/Socket経路へ統合しGREEN。

## Task 5: 操作画面とE2E

Files: web/src/mayor/*, App.tsx, styles.css, network/client.ts; tests/e2e/mayor.spec.ts。
- [x] 準備の複数公約、配分、調査、複数契約、告発、結果動線のE2Eを先に追加。
- [x] 再接続と既存の待機/結果を維持して新画面を統合。人数・費用・期間・確定情報を表示。
- [x] デスクトップ/狭幅で実画面を確認し、主要操作E2EをGREEN。

## Task 6: 計算仕様・限定評価・全体検証

Files: docs/game-balance-calculation.md, docs/game-balance-evaluation.md, docs/verification/balance-evaluation/{README.md,mayor-run.mjs}; docs/verification/mayor-expansion-2026-11-04/*。
- [x] 旧結果/manifest/対応ソースを保存。旧前提の評価器を新版へ誤適用しない版判定を追加。
- [x] 公約件数の列挙と有限サンプリングを分け、人員/寄付/不正の比較を短時間実測して実行。
- [x] 実測結果・版・条件・未評価範囲と全計算式/係数を文書化。
- [x] 型検査、全単体テスト、ビルド、関連E2E。最後に独立レビューを受け、重要指摘を修正する。

## 完了記録（2026-11-05）

全6タスクを実行。詳細・証拠・レビュー修正は `docs/implementation/mayor-expansion-progress.md` と `docs/verification/mayor-expansion-2026-11-04/README.md`。不正調査の実装ファイル名は計画時のinvestigation.tsからresearch.tsへ統合。型検査・ビルド・187単体テスト・旧27/新1E2E、147試合の有限比較と検算が成功。全戦略の公平性と人間の試遊は未評価。
