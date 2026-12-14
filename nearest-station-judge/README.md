# 最寄駅ジャッジ（nearest-station-judge）

住所と「本人が主張する最寄駅（またはバス停）」を入力すると、それが本当に最寄りなのかを判定する Web アプリです。

**▶ すぐ使う：https://bpio-kitabata.github.io/materials/nearest-station-judge/**

ブラウザだけで動く **Web版（GitHub Pages）** と、社内のスプレッドシートやGoogleアカウントで使う **Apps Script版** の2つがあり、画面のコードは共通です。
自宅の近くの駅を5つ集めて**徒歩ルートの距離と時間**で比べ、主張された駅が最短からどれくらい離れているかを、ポップなアニメーションつきの地図で表示します。

| パソコン | スマホ |
|---|---|
| ![パソコンでの表示](docs/screenshot-pc.png) | ![スマホでの表示](docs/screenshot-mobile.png) |

※ スクリーンショットはサンプルデータでの表示です。

## できること

- **駅モード／バス停モード**の切り替え（モードごとに配色も切り替わります）
- 近い駅（バス停）を最大5つ集め、**徒歩ルート**で並べ直して判定
  - 最短の駅そのもの → PERFECT!（★3）
  - 最短との差が基準以内 → GREAT!（★2）／GOOD（★1）
  - それ以上 → MISS…
- 自宅から各駅へ矢印が伸びるアニメーション、距離バッジ、判定カード
- 住所を入力した時点で裏で検索を始める先読み、駅名・バス停名の入力候補
- 結果を1行のテキストでコピー（チャットや報告にそのまま貼れる）
- **Web版のみ**：URLで判定を共有（`?addr=住所&st=駅名&mode=bus` を開くとそのまま判定）、最近入力した住所を候補に表示
- 地図クリックで演出をスキップ、同じ住所の2回目以降は演出を短縮
- パソコン・タブレット・スマホ（縦／横）に対応したレスポンシブ表示
- スプレッドシートのメニューからモーダルで開く使い方にも対応

### 使っている主なブラウザ機能

View Transitions API（モード切り替えの円形ワイプ）、CSS Motion Path（地図を走る電車・バス）、`@property`（背景色のなめらかな変化）、`:has()`（入力が揃うとボタンが光る）、コンテナクエリ（地図の幅に応じた結果カード）、Popover API ＋ `@starting-style`（コピー通知）、`100dvh` と `env(safe-area-inset-*)`（スマホのアドレスバーやノッチ対応）。
対応していないブラウザでは、その演出だけが省かれて普通に動きます。

動きを控える設定（`prefers-reduced-motion`）の端末ではアニメーションを止め、画面が見えていないときも動きを止めます。外部のライブラリは使っていません。

## ファイル構成

```
nearest-station-judge/
├─ index.html              … Web版（GitHub Pages で公開）。tools/build-web.js で自動生成
├─ gas/                    … Apps Script版（clasp の rootDir）。画面のコードは Web版と共通
│  ├─ Code.js              … サーバー側（住所の検索、駅の検索、徒歩ルート、キャッシュ）
│  ├─ index.html           … 画面の骨組み（styles と script を差し込む）
│  ├─ styles.html          … 見た目（CSS）
│  ├─ script.html          … 画面の処理（判定、地図の描画、アニメーション）
│  └─ appsscript.json      … 設定（タイムゾーン、権限、Webアプリの公開設定）
├─ web/
│  ├─ api.js               … Web版のデータ取得（Apps Script の代わりにブラウザから直接取得）
│  └─ extras.js            … Web版だけの機能（URL共有、最近の住所）
├─ tools/build-web.js      … gas/ の画面と web/ を組み合わせて index.html を作る
├─ test/server.test.js     … サーバー側の計算部分のテスト（Node.js）
├─ docs/                   … README 用の画像
├─ .clasp.json.example     … clasp の設定ひな形
└─ package.json
```

画面を直すときは `gas/styles.html`・`gas/script.html` を編集し、`npm run build:web` で Web版の `index.html` を作り直します。

判定の基準などの設定値は、`gas/Code.js` と `gas/script.html` の先頭にある `CONFIG` にまとめています。

| 設定 | 場所 | 初期値 |
|---|---|---|
| 判定の基準（最短との差） | `gas/script.html` の `CONFIG.TH` | 駅：0.3km以内＝ほぼ最寄、1.0km以内＝まぁ許せる／バス停：0.1km・0.3km |
| 徒歩ルートを調べる件数 | `CONFIG.WALK_TOP` | 8件 |
| 検索結果を保存する時間（Apps Script版） | `gas/Code.js` の `CONFIG.CACHE_SEC` | 6時間 |

## Web版（GitHub Pages）

`index.html` をそのまま公開するだけで動きます（サーバー不要・APIキー不要）。このリポジトリでは GitHub Pages で公開しています。

## Apps Script版のセットアップ

### A. clasp を使う（おすすめ）

[clasp](https://github.com/google/clasp) は Google 公式のコマンドラインツールで、手元のファイルと Apps Script を同期できます。

```bash
npm install
npx clasp login
# 新しく作る場合（スプレッドシートに紐づける場合は --type sheets）
npx clasp create --type standalone --title "最寄駅ジャッジ" --rootDir gas
# 既存のプロジェクトに入れる場合は .clasp.json.example を .clasp.json にコピーして scriptId を書き換える
npx clasp push
```

> `clasp push` は、Apps Script 側のファイルを `gas/` の内容で置き換えます。既存のプロジェクトに入れるときは、残したいファイルがないか先に確認してください。

### B. 手作業でコピーする

Apps Script のエディタで次の5つのファイルを作り、`gas/` の中身をそれぞれ貼り付けます。

- スクリプト `Code`（← `Code.js`）
- HTML `index`／`styles`／`script`（← 各 `.html`）
- `appsscript.json`（プロジェクトの設定で「appsscript.json をエディタで表示する」をオンにすると編集できます）

### デプロイ（Web アプリとして公開）

1. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」
2. 次のユーザーとして実行：**自分**
3. アクセスできるユーザー：使う範囲に合わせて選ぶ（`appsscript.json` の初期値は組織内＝`DOMAIN`）
4. 発行された `/exec` の URL を開く

コードを直したあとは「デプロイを管理」→ 鉛筆アイコン → バージョン「新バージョン」で更新すると、URL を変えずに反映できます。

> 実行ユーザーを「アクセスしているユーザー」にすると、スプレッドシートに紐づけたスクリプトでは、使う人ごとにスプレッドシートへのアクセス権が必要になります（権限がないと「ライブラリへのアクセス権がない」というエラーになります）。

### スプレッドシートから開く

スプレッドシートに紐づけたスクリプトにすると、メニュー「最寄駅ジャッジ → 開く」からモーダルで開けます。

## 仕組みと使っているデータ

| 用途 | Web版 | Apps Script版 |
|---|---|---|
| 住所 → 座標 | [国土地理院 住所検索](https://msearch.gsi.go.jp/) | Maps サービス（Geocoder） |
| 近くの駅 | [HeartRails Express API](https://express.heartrails.com/) | 同じ（サーバー側から検索） |
| 近くのバス停 | [Photon](https://photon.komoot.io/)（[OpenStreetMap](https://www.openstreetmap.org/copyright)） | 同じ（ブラウザから検索） |
| 徒歩ルート | [OSRM](https://routing.openstreetmap.de/)（OpenStreetMap の徒歩ルート、8件を1回で取得） | Maps サービス（DirectionFinder） |

どれもAPIキーは不要です。徒歩ルートが取れないときは、直線距離×1.25で推定して「約」と表示します。地図はイメージで、方角は実際どおり、距離は見やすいように圧縮して配置しています。

## データの出典とライセンス

- 住所検索（Web版）：国土地理院
- 駅データ：[HeartRails Express](https://express.heartrails.com/)。利用条件は提供元のサイトで確認してください。
- バス停・徒歩ルート（Web版）：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）。画面の下に出典を表示しています。
- 徒歩ルート・住所検索（Apps Script版）：Google マップ（Apps Script の Maps サービス）。地図を表示せずにルートの結果だけを使う形になるため、社外に公開して使う場合は Google Maps Platform の利用規約を確認してください。
- このリポジトリのコード：MIT License（[LICENSE](LICENSE)）

## 制限・注意点

- Web版が使う国土地理院・HeartRails・Photon・OSRM は無料の公開サービスです。混雑時は取得に失敗することがあります（少し待って再試行してください）。大量に連続して使う用途には向きません。
- Apps Script版の住所検索と徒歩ルートは、デプロイした人の Google アカウントの1日の利用上限を使います。
- バス停の登録状況は地域によって差があります（OpenStreetMap に未登録のバス停は候補に出ません）。

## テスト

```bash
npm test
```

サーバー側の計算部分（直線距離、名前のそろえ方、徒歩時間の推定、駅のまとめ方）を Node.js の標準テスト機能で確かめます。
