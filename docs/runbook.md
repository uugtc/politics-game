# 運用手順

この手順はMVPの現行実装に合わせています。機能実装、ローカルDockerの起動確認、実DB付き30分負荷試験は実施済みです。公開ホスティング、TLSプロキシ、DNS、地域、費用はまだ決定・設定されておらず、人によるプレイテストと実クラウド検証は未実施です。詳細は[実装・検証報告](verification/implementation-report.md)を参照してください。

## 起動条件とデータ

本番起動にはNode.js 24、PostgreSQL、`DATABASE_URL`、`PUBLIC_ORIGIN`、`ADMIN_TOKEN` が必要です。アプリは `HOST=0.0.0.0`、`PORT=3001` で待受けします。`PUBLIC_ORIGIN` は `https://host[:port]` のようにスキーム・ホスト・ポートだけを設定します。パスや末尾の `/` は付けません。WebSocketと書き込みAPIも同じOriginを確認します。

本番では32バイトのランダム値を持つHttpOnly・SameSite Strict・Secure Cookieを使用し、Cookieの有効期間は7日です。DBにはCookie値そのものではなくSHA-256ハッシュを保存します。管理トークンもコードやログに出さず、秘密情報ストアから環境変数として渡してください。ゲーム記録は更新から30日後に削除されます。PostgreSQLのボリュームはコンテナの再作成を越えて残りますが、バックアップの代わりではありません。定期バックアップを別の安全な場所に保管し、復元手順も事前に試してください。

開発時の既定はメモリー保存です。PostgreSQLを使わない開発サーバーの記録は再起動で失われます。どちらの保存方式でも、プロセス再起動後に進行中の試合を再開しません。新しい起動では前回の未完了試合を無効扱いにします。完了した試合の履歴APIは参加者本人の画面情報だけを返し、生の記録、seed、セッション識別子は公開しません。

## ローカル開発

```sh
npm ci
npm run dev
```

フロントエンドは `http://localhost:5213`、開発サーバーは `127.0.0.1:3001` です。画面のポートは 5213 に固定してあり、埋まっている場合は別ポートへ移らず起動に失敗します。E2E は専用の 3211/5211 のままです。PostgreSQLを使う統合テストには接続文字列を指定します。

```sh
cp .env.example .env
# .env の POSTGRES_PASSWORD を設定
docker compose up -d db
DATABASE_URL='postgres://politics_game:<password>@127.0.0.1:5432/politics_game' npm run test:integration
```

PlaywrightのE2Eテストは専用のテストサーバーとVite設定を使います。テスト用ルートは通常の本番アプリには登録されません。

```sh
npx playwright install chromium
npm run test:e2e
```

## コンテナ起動

`.env.example` を `.env` にコピーし、`POSTGRES_PASSWORD` と `ADMIN_TOKEN` を別々の安全なランダム値に置き換えます。`PUBLIC_ORIGIN` は公開URLのHTTPS Originに設定します。アプリはホストの `127.0.0.1` にだけポート公開するため、同じホスト上のTLSリバースプロキシから接続させてください。Secure Cookieを使うため、TLSなしのHTTPアクセスではセッションCookieがブラウザーから送信されません。

```sh
docker compose up -d db
docker compose --profile app up --build -d
```

TLSプロキシ経由で `/health` を確認します。コンテナ内のヘルスチェックはHTTPでループバックする内部確認です。

```sh
curl --fail https://your-host.example/health
```

期待する応答は `db: "healthy"` と `accepting: true` です。`connections` は現在の接続数、`active` は進行中のキャンペーン数、`pending` は未保存または保存中の部屋数です。`metrics` は拒否されたコマンド、保存失敗、時計停止の集計値で、利用者や部屋のIDは含みません。`active: 0` だけでは準備中や待機中の部屋がないとは限りません。

## メンテナンスと更新

SIGTERMは新しい試合を止め、保存を試みてサーバーを閉じますが、18分の試合が終わるまで自動で待機しません。デプロイ前にメンテナンスを有効にし、進行中の試合が自然に終わるのを待ってください。メンテナンスを有効にすると、待機・準備中の部屋は理由を通知して無効にし、勝敗を付けません。開始済みの選挙だけが最後まで継続します。PostgreSQLで状態を確認する場合は、権限を限定した管理接続から次を実行します。

```sql
SELECT status, count(*)
FROM matches
WHERE status IN ('waiting', 'preparation', 'campaign')
GROUP BY status;
```

`PUBLIC_ORIGIN` と `ADMIN_TOKEN` を設定した管理者端末からメンテナンスを有効にします。トークンを共有端末のシェル履歴に残さない方法で実行してください。

```sh
curl --fail-with-body -X POST "$PUBLIC_ORIGIN/api/admin/maintenance" \
  -H "Origin: $PUBLIC_ORIGIN" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"enabled":true}'
```

その後、未完了状態の部屋がなく、`/health` が `active: 0`、`pending: 0`、`db: "healthy"` になるまで待ちます。DBへ保存された未完了状態も前述のSQLで再確認します。確認後にイメージを更新して起動し、ヘルスチェックを通したうえで、同じOriginからメンテナンスを解除します。

```sh
curl --fail-with-body -X POST "$PUBLIC_ORIGIN/api/admin/maintenance" \
  -H "Origin: $PUBLIC_ORIGIN" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"enabled":false}'
```

解除後に `accepting: true` を確認し、2つの独立したブラウザーセッションで部屋作成・参加・接続を手動確認します。未完了試合が残っている状態で更新・再起動すると、その試合は再開されず無効になります。DBのバックアップを取ってからスキーマ変更を適用し、復元できることを確認してください。

## 試験の読み方と限界

`npm test` はユニットテスト、`npm run test:integration` は実PostgreSQLを使う統合テスト、`npm run test:e2e` はPlaywrightによるブラウザーテストです。`npm run test:load` は既定で30分・10試合を動かすローカル負荷ハーネスです。ハーネスは送受信それぞれ50ms（合計約100ms）の遅延を加えますが、特定クラウド地域や本番ネットワークの応答時間を測るものではなく、PostgreSQLの性能試験でもありません。短縮実行では `LOAD_SECONDS`、`LOAD_MATCHES` を設定できます。

既定の負荷試験はメモリー保存です。実DB付きで再現する場合は、専用テストDBと空いているポートを指定します。起動時に前回の未完了試合を無効化するため、稼働中サービスのDBを指定しないでください。`LOAD_REPORT`で結果ファイルを分けられます。

```sh
DATABASE_URL='postgres://user:password@127.0.0.1:55432/test_db' \
LOAD_PORT=3103 LOAD_REPORT=docs/verification/load-local.json \
npm run test:load
```

長時間測定中はテスト用ホストをスリープ・休止させません。Macでは同じ環境変数指定の後を`/usr/bin/caffeinate -i npm run test:load`にすると、そのコマンドの実行中だけアイドルスリープを抑制できます。手動スリープ・蓋を閉じる操作は避けてください。実行停止を検出した試験は、指示のp95が目標内でも成功扱いにしません。

この手順の更新時に `docker compose --env-file .env.example --profile app config` と `docker build --tag politics-game:mvp-test .` が成功しました。ビルドしたイメージを使い、使い捨てのPostgreSQL 16コンテナと一時ネットワークで本番モードを起動し、DBマイグレーション、`/health` の `db: "healthy"`・`accepting: true`、静的トップページの配信を確認しました。テスト用コンテナとネットワークは削除し、ローカルの `politics-game:mvp-test` イメージは残しています。この確認は短い起動スモークテストであり、Compose全体の起動、本番DBの復元試験、本番地域での通信・負荷測定、人によるプレイテストは別途実施して結果を記録してください。

## 公開先の候補と月額試算（2026-10-20確認）

公式料金表を実際のブラウザー表示でも確認した。Hobby workspaceは月額$0、Webの`0.5c-512mb`は$7、Postgresの`0.1c-256mb`は$6。DBのSSD1GBが含まれ、追加容量は$0.30/GB。Hobbyの通信は月5GB込み、超過$0.15/GB、標準ビルドは月500分込み、超過$5/1,000分。税・為替・独自ドメイン取得費は別途。[Render公式料金](https://render.com/pricing#compute)

小規模の試用候補はWeb1台＋DB1台で固定部分$13/月。例えば月20GB送信、追加DB4GB、追加ビルド1,000分なら、$13＋$2.25＋$1.20＋$5＝約$21.45/月。料金を保証する見積りではなく、申込画面でプラン名と上限を再確認する。追加のRedis、別Webサーバー、固定IP、アプリ用永続ディスクは今回の構成では不要。

日本向けの初期候補はSingaporeで、WebとDBを同じリージョンに置く。これは距離と公式提供地域からの候補であり、日本からの実測で採用を確定したものではない。既存サービスの地域変更はできず、変更には新規作成と移行が必要なため、契約前に実経路の往復時間を確認する。[Renderの地域](https://render.com/docs/regions)

ローカル負荷試験のCPU/RAMはRenderの最小プランと同じ性能条件ではない。Web512MBの候補は、測定したRSSに余裕があるかと、実環境でp95が目標内かを両方確認して決める。余裕が足りなければ`1c-2g`の$25/月に変更し、DBと合わせ固定部分$31/月から見直す。[計算資源の仕様](https://render.com/docs/compute-plans)

公開手順：同一リージョンに管理DBを作る→内部接続URLを設定→DockerfileでWebを作る→PUBLIC_ORIGINとADMIN_TOKENを秘密設定する→自動デプロイを無効にする→HTTPS、Cookie、2ブラウザー対戦、保存、障害時無効化を確認→受付を開く。本実装作業では、有料資源の作成・契約・実際の公開を行っていない。

最終アプリの実DB付き30分確認は終了コード0。10試合・最小20接続を維持し、全10試合の開票・保存を確認した。拒否・予期しない切断・接続エラー・時計停止は0件。人工往復100ms込みの指示反映p95は約1.07秒、最大タイマー遅れ63.23ms、同じプロセス内のサーバーと20クライアントを合わせた最大RSSは256.52MiB、最終114.34MiBだった。DBプロセスのメモリーは含まない。これはローカル測定であり、クラウドのCPUや長期メモリー増加を保証しない。結果：[load-current-awake-30min.json](verification/load-current-awake-30min.json)。

この試験では10試合で合計約209MBのJSONを受信した。18分の選挙後も接続を保持する同じ利用手順を1,000試合/月へ換算すると約20.90GB/月で、Hobbyの5GBを超える部分は約$2.38。初期ファイル・通信ヘッダー・履歴取得等は別で、利用手順により通信量は変わる。実運用では実際の請求画面を監視し、必要なら配信頻度や履歴の分割取得を測定して改善する。
