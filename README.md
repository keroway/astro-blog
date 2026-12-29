# keroway.com

![Astro](https://img.shields.io/badge/Astro-7-BC52EE?logo=astro&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![UnoCSS](https://img.shields.io/badge/UnoCSS-66x-333333?logo=unocss&logoColor=white)
![SveltiaCMS](https://img.shields.io/badge/Sveltia-Git%20CMS-4B3FCA?logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-E2E-2EAD33?logo=playwright&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)
![Node](https://img.shields.io/badge/Node-%E2%89%A522.12-339933?logo=nodedotjs&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-deploy-000000?logo=vercel&logoColor=white)

エンジニア keroway のポートフォリオ・技術ブログです。Astro 7 をベースに、制作物紹介（Works）とブログ記事を一元管理するポートフォリオサイトを構築しています。コンテンツの編集は Git ベースの CMS（Sveltia CMS）から行え、main への PR マージで Vercel に自動デプロイされます。

## 主な特徴

- Works（制作物紹介）と Blog（技術記事）を統合したポートフォリオ構成
- 記事のファイル名をそのまま URL にし、公開する記事は命名規則（[ADR 0010](./docs/adr/0010-blog-slug-normalization.md)、英小文字・数字・ハイフンのみ）をビルドで検査
- Works は 16:9 のサムネイル付きカードグリッド、ブログ一覧は画像なしの行表示（いずれもレスポンシブ対応）
- Astro Content Collections による Markdown/Markdoc 記事管理と型チェック
- [Sveltia CMS](https://sveltiacms.app/) による Git ベースの管理（CMS）UI（`@sveltia/cms` npm パッケージからバンドルしたクライアントサイド SPA）
- RSS フィードとサイトマップを自動生成
- `SiteLayout` レイアウトでページ共通のメタデータ・ナビゲーションを一元管理し、アクセシビリティと reduced motion を考慮した UI
- UnoCSS + コンポーネントスコープの純 CSS で構成（CSS-in-JS 不使用）

## 技術スタック

| 領域 | 採用技術 |
|------|---------|
| フレームワーク | [Astro 7](https://astro.build/) + TypeScript（strict モード有効） |
| コンテンツ | Astro Content Collections（Markdown/Markdoc）、[@astrojs/markdoc](https://docs.astro.build/en/guides/integrations-guide/markdoc/) |
| CMS | [Sveltia CMS](https://sveltiacms.app/)（`src/pages/admin.astro` + `public/admin/config.yml` 。`@sveltia/cms` を npm からバンドルしたクライアントサイド SPA / ADR 0016） |
| スタイル | [UnoCSS](https://unocss.dev/) + コンポーネントスコープの純 CSS |
| 配信補助 | [@astrojs/rss](https://docs.astro.build/en/guides/rss/)（RSS）、[@astrojs/sitemap](https://docs.astro.build/en/guides/integrations-guide/sitemap/)（XML サイトマップ） |
| 画像最適化 | [astro:assets](https://docs.astro.build/en/guides/images/)（自動フォーマット変換・リサイズ） |
| ページ遷移 | [View Transitions](https://docs.astro.build/en/guides/view-transitions/) |
| テスト / Lint | [Playwright](https://playwright.dev/)（E2E）、[vitest](https://vitest.dev/)（unit）、[Biome](https://biomejs.dev/)（lint / format）、Lighthouse CI・[lychee](https://lychee.cli.rs/)（CI のみ） |
| 全文検索 | [Pagefind](https://pagefind.app/)（`astro.config.mjs` の自前インライン統合で build 後にインデックス生成 / ADR 0015） |
| パッケージ管理 | pnpm 12（版は `package.json` の `packageManager` 参照、サプライチェーン保護有効化） |
| ランタイム | Node.js >= 22.12.0（Astro 7 の要件、偶数 LTS） |
| デプロイ | [Vercel](https://vercel.com/)（`@astrojs/vercel` adapter、静的生成 + `/api/trigger-build` のみ on-demand） |

バージョンは常に `package.json` を一次ソースとします。

## セットアップ

```bash
pnpm install
pnpm run dev
```

- 開発サーバー: <https://keroway.localhost>（`pnpm run dev` は portless 経由。初回のみ HTTPS proxy 用に sudo 昇格）。素の `astro dev`（<http://localhost:4321>）は `pnpm run dev:astro`
- 本番ビルド: `pnpm run build`（`astro check && astro build`）
- ビルドのローカル確認: `pnpm run build` の後に `pnpm run preview`（<http://localhost:4173>）。`@astrojs/vercel` が `astro preview` に対応していないため、静的ページ（`dist/client`）だけを Python 3 で配信します。`vercel.json` のリダイレクトとヘッダー、404 ページ、`/api/trigger-build` は再現しません。API は `pnpm run test:e2e` で、リダイレクトとヘッダーは Vercel の Preview で確認します
- 全 E2E: `pnpm run build` の後に `pnpm run test:e2e`。サイトマップや検索インデックスの検査がビルド成果物（`dist/client`）を読むためです。CI では Build ジョブの成果物を取得して実行します

> リポジトリに `.npmrc` は同梱しない (以前は npmmirror を指す `.npmrc` があり、CI / Vercel / Dependabot まで第三者ミラー経由になっていたため #695 で撤去)。npm レジストリへのアクセス制限がある環境では、`npm_config_registry` / `COREPACK_NPM_REGISTRY` を環境変数で与えるか、gitignore 済みの `.npmrc` をローカルに置いてください。

## アーキテクチャ

### コンテンツパイプライン

Markdown/Markdoc を正本とし、Content Collections のスキーマで型検証したうえで静的出力します。RSS・サイトマップはビルド時に併せて生成されます。

```mermaid
flowchart LR
    A["Markdown / Markdoc<br/>src/content/{blog,works}"] --> B["Content Collections<br/>Zod スキーマで型チェック"]
    B --> C["astro build"]
    C --> D["静的 HTML（SSG）"]
    C --> E["RSS feed<br/>/rss.xml"]
    C --> F["sitemap-index.xml"]
    D --> G["Vercel 配信"]
    E --> G
    F --> G
```

### ディレクトリ / 構成図

```mermaid
flowchart TD
    Root["keroway.com"] --> Src["src/"]
    Root --> Public["public/<br/>静的アセット"]
    Root --> Docs["docs/<br/>ADR・設計メモ"]
    Root --> Scripts["scripts/<br/>運用 CLI"]
    Root --> Cfg["astro.config.mjs"]
    Root --> Admin["src/pages/admin.astro<br/>Sveltia CMS"]
    Src --> Comp["components/<br/>再利用 UI"]
    Src --> Content["content/<br/>blog・works"]
    Src --> Layouts["layouts/<br/>SiteLayout・BlogPost"]
    Src --> Pages["pages/<br/>ルーティング"]
    Src --> Schema["content.config.ts<br/>Collections スキーマ"]
```

実ファイルツリーは以下のとおりです。

```
├── public/               # 静的アセット（画像・フォントなど）
├── src/
│   ├── components/       # Header や日付フォーマッタなどの再利用コンポーネント（aria 属性や rel=... を付与済み）
│   ├── content/
│   │   ├── blog/         # Markdown/Markdoc の記事本体
│   │   └── works/        # 制作物紹介の Markdown/Markdoc
│   ├── content.config.ts # Content Collections スキーマ（blog / works）
│   ├── layouts/          # ページレイアウト（SiteLayout, BlogPost など）
│   └── pages/            # ルーティングエントリ（一覧・個別ページなど）
├── scripts/              # 運用 CLI（frontmatter 補助・alt lint・監査・OG 生成など）
├── docs/                 # ADR・CMS フロー・デザインシステムなどの設計ドキュメント
├── astro.config.mjs      # Astro 設定（UnoCSS・Markdoc・sitemap・Vercel adapter を統合）
├── public/admin/         # Sveltia CMS config.yml
├── src/pages/admin.astro # Sveltia CMS 静的 admin ルート
├── pnpm-lock.yaml        # 依存関係ロック
└── tsconfig.json
```

- 記事は `src/content/blog/` に配置し、frontmatter で `title`, `pubDate`, `description`, `category`（任意）, `heroImage`（任意）, `draft`（任意）などを指定します。
- 公開するファイル名（= URL）は英小文字・数字・ハイフンのみで、先頭と末尾にハイフンは使えません。blog は `tags` と数字だけの名前も使えません。下書き（`draft: true`）の blog はこの検査の対象外ですが、works には下書きの例外がありません。詳細は [CMS 執筆ガイド](./docs/cms-authoring.md) を参照してください。
- 制作物紹介は `src/content/works/` に配置し、`title`, `description`, `status`（`active` / `archived` / `wip`）, `repoUrl`, `lpUrl`, `demoUrl`, `tags`, `createdAt`, `featured` などを frontmatter で管理します。
- ブログの `heroImage`（16:9 推奨）が画面に表示されるのは、トップページの最新記事（先頭の 1 件）と記事詳細です。ブログ一覧・タグ別・カテゴリ別は画像なしの行表示です。Works のカードは Works 側の `heroImage` を使います。ブログの SNS シェア用の画像は `heroImage` ではなく `ogImage` で指定します（省略時は自動生成）。Works には `ogImage` がなく、SVG 以外の `heroImage` が SNS 画像にも使われます（SVG の場合と未指定の場合は既定画像）。
- トップページは `getCollection('blog')` で最新記事を自動取得して表示するため、新規記事を追加するとホームも自動で更新されます。
- 各ページは `SiteLayout` を経由して `<Head>` メタ情報とヘッダー／フッターを共有し、OGP `og:locale` を自動付与します。
- 新しいコンテンツを追加した際は `pnpm run build` で型エラーを確認し、必要に応じて Vercel プレビューでクリック確認を行ってください。

## 管理（CMS）: Sveltia CMS

コンテンツは [Sveltia CMS](https://sveltiacms.app/)（Git ベース CMS）で編集できます。`@sveltia/cms` npm パッケージから Astro によってバンドルされるクライアントサイド SPA（`src/pages/admin.astro` + `public/admin/config.yml`）です（ADR 0016）。

### 対象コレクション

| コレクション | パス | 主なフィールド |
|--------------|------|---------------|
| ブログ記事 | `src/content/blog/*.mdoc` | `title`, `description`, `pubDate`, `category`, `tags`, `draft` ほか |
| Works | `src/content/works/*.mdoc` | `title`, `description`, `status`, `repoUrl`, `lpUrl`, `tags`, `createdAt` ほか |

### アクセス方法

- **ローカル**: `pnpm run dev:astro` で起動後、<http://localhost:4321/admin> を開く。「ローカルリポジトリを使う」を選択し File System Access API でローカル編集（Chromium 必須）。GitHub 認証不要。
- **本番**: <https://www.keroway.com/admin> から OAuth 認証して編集。OAuth プロキシ（Cloudflare Workers `sveltia-cms-auth`）設定済み。
- **旧 `/keystatic`**: `/admin` へ永続リダイレクト。

詳細は [docs/cms-flow.md](./docs/cms-flow.md) を参照してください。

### 編集 → 本番反映フロー

```mermaid
flowchart LR
    A["編集者"] -->|本番 /admin で保存| B["main へ直接 commit"]
    B --> G["Vercel 本番ビルド（SSG）"]
    A -->|レビューしたい変更はブランチで| C["PR 作成"]
    C --> D["CI / Vercel Preview"]
    D --> F["main へマージ"]
    F --> G
```

本番 `/admin` の保存は PR と CI を通らず `main` に入ります（[ADR 0023](./docs/adr/0023-cms-direct-commit-to-main.md)）。新規のブログ記事は下書きで始まり、「下書きにする」をオフにして保存すると公開されます。

## 運用スクリプト

`scripts/` 配下に記事運用を補助する CLI を用意しています。`suggest-frontmatter` は Claude Agent SDK を利用するため、ログイン済みの Claude Code 認証が必要です（API キー不要、詳細は [ADR 0008](./docs/adr/0008-agent-sdk-authoring-assist.md)）。

| スクリプト | 実行コマンド | 役割 |
|------------|-------------|------|
| frontmatter 補完提案 | `pnpm run suggest-frontmatter src/content/blog/<file>.mdoc` | `description` / `tags` / `category` の候補を提示（ファイルは書き換えない） |
| description 一括 backfill | `pnpm run backfill-descriptions` (提案のみ) / `pnpm run backfill-descriptions -- --write` (書き込み) | `description: ""` の記事を一括検出し、120文字以内の description を提案・反映（`--write` は上書きのため必ず差分を確認） |
| alt テキスト lint | `pnpm run lint:alt` | `src/content/{blog,works}` の markdown 画像で alt が空/短すぎる/プレースホルダ/数値のみ、または `imgur` / `googleusercontent` の外部画像参照、本番で表示できない `/src/` 参照を検出（CI の lint ジョブでも実行） |
| 外部画像移設 | `pnpm run migrate-remote-images -- --write` | `imgur` / `googleusercontent` の本文画像を `public/` 配下へダウンロードし、Markdown の参照先を書き換える（デフォルトはドライラン） |
| alt テキスト一括補完 | `pnpm run backfill-alt-text -- --write` | ローカル画像のプレースホルダ alt を Claude Agent SDK で一括補完する（デフォルトは提案のみ） |
| ブログ監査 | `node --experimental-strip-types scripts/audit-blog.ts` | 記事の frontmatter を集計し `docs/content-audit.md` を生成 |
| デフォルト OG 画像生成 | `pnpm run gen:og-default` | satori + resvg で 1200×630 のデフォルト OG 画像を生成 |

## 設計判断（ADR）

設計・技術選定の判断は [docs/adr/](./docs/adr/README.md) に MADR 形式で記録しています。主要なものは以下のとおりです。

- [0002 — CMS: Keystatic 採用](./docs/adr/0002-cms.md)（Deprecated / Superseded by 0016）
- [0004 — メディア管理](./docs/adr/0004-media-storage.md)（Accepted）
- [0005 — Keystatic admin ランタイム](./docs/adr/0005-keystatic-admin-runtime.md)（Deprecated / Superseded by 0016）
- [0016 — CMS: Sveltia CMS 移行](./docs/adr/0016-cms-keystatic-to-sveltia.md)（Accepted）
- [0006 — CMS リポジトリ構成](./docs/adr/0006-repo-structure.md)（Accepted）
- [0007 — モチーフ語彙の拡張](./docs/adr/0007-motif-vocabulary-expansion.md)（Accepted）
- [0008 — 記事作成補助の自動化（Agent SDK）](./docs/adr/0008-agent-sdk-authoring-assist.md)（Accepted）
- [0009 — コンテンツ著作フォーマット](./docs/adr/0009-content-authoring-format.md)（Accepted）
- [0010 — ブログ slug 正規化](./docs/adr/0010-blog-slug-normalization.md)（Accepted）
- [0011 — モチーフ語彙に道筋を追加](./docs/adr/0011-motif-road-path.md)（Accepted）
- [0012 — Tokaido Field Notes 刷新](./docs/adr/0012-tokaido-field-notes-refresh.md)（Accepted）
- [0013 — Web フォント自己ホスト化](./docs/adr/0013-web-fonts-self-hosting.md)（Accepted）
- [0014 — Keystatic 管理 UI の Google Fonts 参照除去](./docs/adr/0014-keystatic-google-fonts-removal.md)（Accepted）
- [0015 — 全文検索基盤（Pagefind）](./docs/adr/0015-pagefind-search-platform.md)（Accepted）
- [0017 — Astro 7 へのメジャーアップグレード](./docs/adr/0017-astro-7-upgrade.md)（Accepted）
- [0018 — コンテンツ画像の astro:assets パイプライン移行](./docs/adr/0018-astro-assets-media-pipeline.md)（Accepted）
- [0019 — 記事フィードバックチャネル](./docs/adr/0019-feedback-channel.md)（Accepted）

CMS 運用フローの詳細は [docs/cms-flow.md](./docs/cms-flow.md)、デザイントークンは [docs/design-system.md](./docs/design-system.md) を参照してください。

## works 運用メモ

- LP は機能訴求と導入導線を担い、本サイトの `works` エントリでは制作経緯・設計判断・学びを掘り下げる。
- `repoUrl` は実装の一次情報、`lpUrl` は外部ランディングページへの導線として使い分ける。

## CI / デプロイ

push / PR をトリガーに GitHub Actions（[`.github/workflows/ci.yml`](./.github/workflows/ci.yml)）で 7 ジョブを実行します。ローカルの `pnpm run build`（= `astro check && astro build`）に相当する処理を、CI では `typecheck` ジョブの `astro check` と `build` ジョブの `astro build` 直叩きに分割し、PR 上で失敗を早く surface する設計です。Build ジョブが生成した `dist/` を artifact として E2E / Lighthouse / Link check の 3 ジョブが再利用します。

```mermaid
flowchart TD
    P["push / PR"] --> CI["GitHub Actions CI"]
    CI --> L["Lint<br/>Biome + lint:alt"]
    CI --> U["Unit tests<br/>vitest"]
    CI --> T["Typecheck<br/>astro check"]
    CI --> B["Build<br/>astro build"]
    B --> E["E2E<br/>Playwright（chromium / firefox / mobile）"]
    B --> LH["Lighthouse CI"]
    B --> LC["Link check<br/>lychee"]
    L --> M["main へマージ"]
    U --> M
    T --> M
    E --> M
    LH --> M
    LC --> M
    M --> V["Vercel 本番デプロイ（SSG）"]
```

ローカルでは `pnpm run test:unit` のほか、build 済み `dist/` がある状態で `pnpm run test:e2e` を実行できます。同じく `pnpm run test:lighthouse` / `pnpm run test:links` で CI 専用ジョブも再現できます。

Lighthouse CI の閾値（`lighthouserc.cjs`）は accessibility / best-practices / seo は `error`（品質ゲート）ですが、performance は `warn`（監視値）です。共有 runner の負荷変動で performance スコアだけノイズが大きく、error にすると実装に問題がなくてもジョブが赤くなる意図的な運用判断です。回帰の検知は `lhci-reports` artifact を確認して行います。

- CI の pnpm は `pnpm/action-setup@v6`（pnpm 公式推奨経路）、Vercel は `vercel.json` で corepack 経路を使用します。両者は `package.json` の `packageManager`（`pnpm@<version>`）で同じバージョンを取得するため、経路が違っても挙動は揃います。
- Vercel は Astro の静的生成結果（`dist/`）を自動デプロイします。過去の日本語を含む旧 URL は、`vercel.json` のリダイレクトで現行の URL へ転送します（対応表は [docs/adr/0010-slug-mapping.tsv](./docs/adr/0010-slug-mapping.tsv)）。

## 依存関係の管理

### 自動更新

バージョン追従は **Renovate**（[`renovate.json`](./renovate.json)）が担当します。
`schedule:weekly` + `timezone: Asia/Tokyo` で週次実行し、更新は以下のグループにまとめます。

- `astrojs`（`astro` + `@astrojs/*`）— lockstep 依存のため 1 PR
- `dev-tooling`（`@playwright/*` + `typescript`）
- `npm-minor-patch` — 上記以外の minor / patch をまとめてノイズを抑える
- `github-actions` — アクションの minor / patch
- `astro` と `typescript` の **major は `enabled: false`** で自動更新しない（手動で上げる）

更新 PR には `dependencies` ラベルが自動付与されるため、PR 一覧でフィルタできます。
更新の状況は [Dependency Dashboard (issue 726)](https://github.com/keroway/astro-blog/issues/726)
で一覧できます。

**脆弱性由来の更新は Renovate ではなく Dependabot security updates が出します。**
これはリポジトリ設定側の機能で、`.github/dependabot.yml` は不要です
（Renovate 移行時に削除済み）。

### 脆弱性監査

個人環境のミラー設定 (`.npmrc` の `registry`) は `audit` エンドポイント非対応のため、監査時のみ公式レジストリへ向ける必要があります。

```bash
pnpm audit --registry=https://registry.npmjs.org/
```

#### 現在の監査ステータス

最新の結果は [`osv-scan` ワークフロー](https://github.com/keroway/astro-blog/actions/workflows/osv-scan.yml)の実行履歴を参照してください（`main` への push 時と週次で実行します）。

transitive 依存の脆弱性は、`pnpm-workspace.yaml` の `overrides` でパッチ済みバージョンへ強制解決しています（pnpm 11 で `package.json#pnpm` から移設）。対象と理由は同ファイルのコメントに記録しています。upstream で対応版がリリースされたら overrides を順次削除してください。

## テンプレートについて

このサイトは [Astro Starter Kit: Blog](https://github.com/withastro/astro/tree/latest/examples/blog) をベースに構築しています。テンプレート元の README やドキュメントも参照しつつ、独自のスタイルと運用フローを追加しています。

テーマのスタイリングは [Bear Blog](https://github.com/HermanMartinus/bearblog/) を参考にしています。

## ライセンス

- **ソースコード**（`src/`・設定ファイル・スクリプト）: [MIT License](./LICENSE)
- **コンテンツ**（`src/content/blog/`・`src/content/works/` 以下のブログ記事・works 本文）: All Rights Reserved. Copyright (c) 2024 keroway — 著作権者の許可なく転載・再利用を禁じます。

## サイト URL

<https://www.keroway.com>
