# PivotBox

PivotBoxは、単一の調査担当者向けの軽量なセルフホスト型セキュリティ調査アプリです。IOC（侵害指標）とその参照元を記録し、URL、ホスト、検体などのつながりを可視化して調査できます。

# UI
![サンプル画像](./sample/sample.png)

## 調査の流れ

1. **Home** にIOCを1行ずつ貼り付けます。**Preview** で各行の判定結果を確認し、必要に応じて **Note / Source** に参照元を、**Tags** にカンマ区切りのタグを入力します。一括登録で新しく作成されるIOCには同じNoteが保存され、タグは入力したすべてのIOCに適用されます。
2. 保存すると、URLのホストがIPv4またはドメインの場合は、別のIOCとして自動登録され、入力したタグも付きます。Noteは入力したIOCに保存されます。登録済みのIOCを再度保存した場合は、既存レコードにタグを追加します。
3. 保存したIOCを開きます。複数件を一括登録した場合は、詳細画面の **Previous IOC** と **Next IOC** で同じ登録分のIOC間を移動できます。
4. **Connections** の外部調査リンクで調べ、見つかった検体ハッシュやドメインを、リンク先専用のカンマ区切りタグと一緒に入力して **Link** を押します。リンク先には元のIOCのタグと入力したタグの両方が付きます。登録結果とタグは同じ画面に表示され、フォーカスは次のIOCを入力できるよう入力欄に戻ります。

## アーキテクチャ

PivotBoxは、1つのFastAPIプロセスでAPIとReactの画面を同じオリジンから配信します。APIは `/api` 配下にあり、画面のルートにはビルド済みのReactアプリを配信します。

- `backend` はFastAPI、SQLAlchemy、SQLiteで構成され、アプリ全体のHTTPサーバーを兼ねます。
- `frontend` はReact、TypeScript、Vite、Tailwindで構成され、ビルド結果は `backend/app/static` に出力されます。
- SQLiteファイルは `backend/data` に保存します。
- VPSやワークステーションで1つのプロセスとして動作します。PM2で管理する場合も1アプリとして起動します。

画面とAPIは同じオリジンを使うため、APIの呼び出しには相対パスを使い、CORS設定も省けます。Node.jsを使うのはフロントエンドのビルド時です。

### 実装の構成

- 相関分析ではタグ紐付けテーブルの自己結合で共起を集計します。共有ホストの集計には、URLから抽出したホストと、ドメインの正規化値を使います。 [analysis_service.py](backend/app/services/analysis_service.py)
- 詳細画面とタグネットワークは同じグラフ描画コンポーネントを使います。ノードの配置は決定的な力学モデルで計算するため、同じグラフは再描画しても同じ初期配置になります。 [NetworkCanvas.tsx](frontend/src/components/NetworkCanvas.tsx) · [forceLayout.ts](frontend/src/lib/forceLayout.ts)
- FastAPIはAPIルートを先に処理し、存在しない `/api/*` にはJSON形式の404を返します。画面のルートには `index.html` を返すため、ブラウザで再読み込みしても同じページを開けます。 [main.py](backend/app/main.py)
- IOCの型判定と外部リンクの生成はそれぞれ独立した処理です。 [classifier.py](backend/app/services/classifier.py) · [link_builder.py](backend/app/services/link_builder.py)
- プレビューは `POST /api/parse` で解析し、保存は `POST /api/indicators` で行います。
- タグは前後の空白を除いて小文字に統一し、重複を除いたうえで必要に応じて作成します。
- IOCは正規化した値と型の組み合わせで照合します。同じIOCを再登録すると、既存レコードにタグを追加します。
- `hxxp`、`[.]`、`[.`、`.]`、`\.` などの無害化表記を判定前に戻します。スキームを省略したURLやポート付きIPv4にも対応します。

## ディレクトリ構成

```text
.
├── backend
│   ├── app
│   │   ├── routers
│   │   ├── services
│   │   ├── static          # フロントエンドのビルド成果物（Gitの除外対象）
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── main.py
│   │   ├── models.py
│   │   └── schemas.py
│   ├── data
│   ├── tests
│   └── pyproject.toml
├── frontend                # UIのソース。ビルド先は backend/app/static
│   ├── src
│   │   ├── components
│   │   ├── lib
│   │   ├── pages
│   │   ├── App.tsx
│   │   └── types.ts
│   ├── package.json
│   └── vite.config.ts
├── ecosystem.config.cjs
├── .env                    # バックエンド・フロントエンド共通の環境設定
└── .env.example
```

## 主な機能

- **Home** での行単位のプレビューと一括登録。URLの直接入力や、1行に1つのMarkdownリンクを貼り付ける形式に対応
- 次のIOC型を自動判定
  - `ipv4`
  - `ipv6`
  - `domain`
  - `url`
  - `hash_md5`
  - `hash_sha1`
  - `hash_sha256`
  - `email`
  - `x_account`
  - `package_candidate`
  - `unknown`
- 判定前に一般的なIOCの無害化表記を元に戻す処理（refang）
- URLからホスト、パス、クエリなどを抽出
- 入力テキストに含まれるIOCの抽出。URLのホストから関連をたどることも可能
- `example[.]com/login` や `t[.]me/+invite` のようなスキームなしのURLを判定
- 詳細画面でNote、タグ、抽出属性、外部調査リンクを表示し、**Connections** から関連IOCとタグを登録
- ネットワークグラフでノードのドラッグ、クリックでの選択、ダブルクリックでの登録済みIOCの表示
- 詳細画面の **Add all** から未登録の抽出IOCをまとめて保存
- **History** で型・タグ・Noteによる絞り込み、キーワード検索、ページ切り替え
- IOCやタグを起点に最大3ステップ先まで関連を表示。共通タグを経由する設定にも対応
- **Tag Network** で選択したタグを持つIOC同士のつながりを可視化
- **Analysis** で型別の登録推移、タグの増減、タグ共起とリフト値、ホストを共有するIOC群を表示
- **Stats** で7日・30日・90日の登録推移、型別件数、上位タグ、合計件数を表示
- **Edit** でNote、タグ、スコアを編集

## Windowsでローカル起動

Python 3.12、`uv`、Node.js、npmを使用します。プロジェクトのルートディレクトリでPowerShellを開き、以下を実行してください。

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

Push-Location frontend
npm ci
npm run build
Pop-Location

Set-Location backend
$env:UV_PROJECT_ENVIRONMENT = '.venv-windows'
uv sync --locked --no-install-project
.\.venv-windows\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

起動後はブラウザからアクセスできます。既定の設定でSQLiteファイルが `backend/data/pivotbox.db` になるよう、Uvicornは `backend` ディレクトリで起動してください。 [PivotBox](http://localhost:8000/) · [稼働確認](http://localhost:8000/health)

## LinuxでPM2を使って起動

付属のPM2設定は、プロジェクトを `/var/www/pivotbox` に配置し、ポート8000で配信する構成です。リバースプロキシの転送先は `127.0.0.1:8000` に設定します。

```sh
cd /var/www/pivotbox
test -e .env || cp .env.example .env
(cd backend && uv sync --locked)
(cd frontend && npm ci && npm run build)
pm2 start ecosystem.config.cjs
pm2 save
```

## 開発

バックエンドとViteの開発サーバーを別々のターミナルで起動すると、ファイル変更時に自動再読み込みできます。Viteが `/api`、`/rss`、`/health` をバックエンドへ転送するため、本番と同じ相対パスを使えます。

```sh
# backend ディレクトリで実行
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# 別のターミナルで frontend ディレクトリから実行
npm run dev
```

Windowsでは、ローカル起動時と同じように `UV_PROJECT_ENVIRONMENT` を `.venv-windows` に設定してください。

## 環境変数

- `DATABASE_URL` はSQLAlchemyのデータベース接続URLです。
- `VITE_DEV_API_TARGET` はVite開発サーバーの転送先です。省略時は `http://127.0.0.1:8000` になります。

## API一覧

- `POST /api/parse`
- `GET /api/indicators`
- `POST /api/indicators`
- `GET /api/indicators/{id}`
- `GET /api/indicators/{id}/edit`
- `PUT /api/indicators/{id}`
- `DELETE /api/indicators/{id}`
- `GET /api/indicators/{id}/network`
- `POST /api/indicators/{id}/relations`
- `DELETE /api/indicators/{id}/relations/{related_indicator_id}`
- `POST /api/indicators/{id}/relations/by-tag`
- `GET /api/stats`
- `GET /api/analysis/correlation`
- `GET /api/analysis/trends`
- `GET /api/tags`
- `GET /api/tags/network`
- `POST /api/tags`
- `DELETE /api/tags/unused`
- `GET /rss`
- `GET /health`

## 実装とAPIの補足

- 起動時にSQLiteのスキーマを作成します。新しいデータベースは空の状態で始まります。
- アプリの基本機能はローカルで動作し、APIキーの設定は不要です。
- UIは相対パス `/api` でAPIを呼び出します。環境ごとのAPI接続先をビルド時に埋め込む必要はありません。
- `npm run build` は `backend/app/static` に成果物を出力します。このディレクトリはGitの除外対象です。ビルド前に画面を開くと、バックエンドはビルド手順を含むHTTP 503を返します。
- PM2は `uv run uvicorn` で1つのプロセスを管理します。
- `GET /api/indicators` は `limit` と `offset` を受け付けます。**History** のページ切り替えで使用しています。
- `POST /api/indicators` に `register_url_host: true` を指定すると、URLとそのIPv4・ドメインのホストを同じトランザクションで保存します。**Home** からの登録ではこのオプションが有効です。
- `POST /api/indicators/{id}/relations` には任意で `tags` を指定できます。元のIOCから引き継ぐタグと合わせて、リンク先のIOCに追加します。
- URLの外部リンクは抽出したホストをもとに生成します。VirusTotalは該当するIP・ドメインのページ、urlscanは対象ホストの検索先を開きます。
- `GET /api/tags/network` は指定したタグのグラフ用 `nodes` と `edges` を返します。`depth` に0〜3を指定でき、タグの外側にある関連IOCまでたどれます。
- `GET /api/indicators/{id}/network` は1件のIOCを起点に同じ形式のグラフを返します。`depth` は1〜3です。どちらのネットワークAPIも `via_tags=true` を指定すると、2〜30件のIOCで使われている共通タグを経由できます。経由したタグは `bridge_tags` に含まれます。展開時の400ノード上限で追加が打ち切られた場合は `truncated` が設定され、起点のノードはすべて保持されます。
- `hello` のような単独の単語は `unknown` になります。パッケージ候補として判定するには、スコープ、`left-pad` のような区切り文字、または `npm:`、`pypi:`、`gem:`、`cargo:`、`nuget:` のいずれかの接頭辞を使います。
- `example.com:8080` は正規化値 `example.com` のドメインとして保存し、ポート番号はポート付きIPv4と同様に `extracted` に記録します。URLはホスト部分を小文字に統一し、パスの大文字・小文字は保持します。
- `http://example.com:abc/path` や `http://example.com:65536/path` は `unknown` として判定します。
- `GET /api/stats` は合計件数、型別件数、上位タグ、直近7日間の登録件数を返します。
- `GET /api/analysis/correlation` はリフト値付きのタグの組み合わせと、複数のIOCが共有するホストを返します。リフト値は `pair_count * total / (count_a * count_b)` で求めます。1.0が独立した場合の基準で、値が大きいほど2つのタグが一緒に付く傾向が強いことを表します。
- `GET /api/analysis/trends` は型別の日次登録件数と、直近N日間をその前のN日間と比較したタグの増減を返します。
- UIはシステムフォントを使用するため、オフラインでも同じ見た目で表示できます。

## 今後の拡張案

- Shodan、VirusTotal、urlscan、OpenSearch、独自サービスから補足情報を取得するアダプターを `backend/app/services/` に追加する。
- 調査担当者が調整したグラフのレイアウトやネットワークビューを保存する。
- 既存のIOCモデルに、案件管理、添付ファイル、スクリーンショット、調査用ワークスペースを追加する。
- 既存のデータモデルを使いつつ、ルーター層に認証を追加する。
- 現行のAPIを使ってフロントエンドを多言語化し、日本語UIを追加する。

## 動作確認

- `backend` で `uv run python -m unittest discover -s tests -v` を実行すると、IOCの型判定、登録、グラフの展開をテストできます。
- `frontend` で `npm run build` を実行すると、型チェックとUIのビルドが行われます。
- 起動中のサーバーの稼働状況とAPI仕様はブラウザで確認できます。 [`/health`](http://localhost:8000/health) · [`/docs`](http://localhost:8000/docs)

## 現時点で未対応の機能

- 外部APIからの補足情報の取得
- 短縮URLの展開
- アプリ内でのDNS・Whois情報の取得
- グラフのレイアウトの永続化
- ファイルのアップロードとスクリーンショットの保存
- 認証
