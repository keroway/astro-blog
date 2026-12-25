# CMS 編集 → プレビュー → 本番反映フロー

- **関連 ADR**: [0016 — CMS: Sveltia CMS 移行](./adr/0016-cms-keystatic-to-sveltia.md)
- **関連ドキュメント**: [CMS 執筆ガイド](./cms-authoring.md)
- **更新日**: 2026-12-25 (ファイル名の規則違反を追記 #1327)

---

## 概要

keroway.com は **Sveltia CMS（Git ベース CMS）+ Vercel SSG** の構成を採用しています。  
Sveltia は npm パッケージ（`@sveltia/cms`）からバンドルする静的 SPA（`src/pages/admin.astro` + `public/admin/config.yml`）で、**Astro バージョンに依存しません**。  
コンテンツの正本は `src/content/{blog,works}/*.mdoc` に Git で管理され、CMS はそのファイルを UI 上で読み書きするレイヤーです。

---

## 通常フロー（本番 /admin で書いて公開する）

本番 `/admin` の保存は **`main` へ直接コミット**されます（[ADR 0023](./adr/0023-cms-direct-commit-to-main.md)）。PR レビューと CI は通りません。

```mermaid
flowchart TD
    A([編集者]) -->|下書きのまま作成・保存| B[main へ直接コミット]
    B -->|Vercel が main を自動検知| C[本番ビルド\n下書きは公開されない]
    A -->|「下書きにする」をオフにして保存| D[main へ直接コミット]
    D -->|Vercel が main を自動検知| E([www.keroway.com で公開])
```

### ポイント

- 新規のブログ記事は「下書きにする」がオンで始まる。公開するときにオフにして保存する
- Works には下書き機能がないため、保存すると公開される
- スキーマ違反があると Vercel のビルドが失敗し、本番は直前のデプロイのまま残る。保存後はデプロイの結果を確認する
- ファイル名の規則違反でもビルドが失敗し、直すまで以後の本番反映（予約公開を含む）が止まる。対象は works の全ファイルと下書きでない blog の記事。規則と直し方は [CMS 執筆ガイド](./cms-authoring.md#url-slug-ファイル名-について) を参照
- レビューや CI を通したいときは、下のローカル編集フローで PR を作る
- SSG のため、公開はビルド完了後（通常 1〜3 分）

---

## ローカル編集フロー（開発者向け）

Sveltia はローカル開発で **File System Access API** を使い、OAuth サーバー不要で動作します。

```mermaid
flowchart LR
    A([開発者]) -->|pnpm run dev:astro| B[Astro dev サーバー\nlocalhost:4321]
    B -->|/admin にアクセス| C[Sveltia CMS ログイン画面]
    C -->|「ローカルリポジトリを使う」を選択| D[ブラウザの File System Access API\nリポジトリ root ディレクトリを選択]
    D -->|記事を編集・保存| E[ファイルへ直接書き込み\nsrc/content/blog/my-post.mdoc]
    E -->|git commit + push| F[GitHub: feature branch]
    F -->|PR 作成 → レビュー → マージ| G([本番反映])
```

**手順:**

1. `pnpm run dev:astro` で Astro dev サーバーを起動
2. `http://localhost:4321/admin` にアクセス
3. ログイン画面で **「ローカルリポジトリを使う」** を選択
4. ブラウザのファイル選択ダイアログでリポジトリのルートディレクトリを指定
5. 「読み取りと書き込みを許可」の確認ダイアログで許可

> **注意**: File System Access API は Chromium ベースのブラウザ（Chrome / Edge）が必要です。Safari / Firefox は非対応です。

---

## 本番認証セットアップ（OAuth プロキシ）

ここは **リポジトリオーナーの GitHub / Cloudflare 権限と secret 扱いが必要**なため、通常はサイト管理者が実施します。コード側の Sveltia CMS 本体・コレクション定義・`/admin` ルーティングはすでにリポジトリに入っています。

本番環境で非技術者を含む編集者が使う場合は、Sveltia 公式の推奨どおり **OAuth Authorization Code フロー**を用意します。GitHub OAuth App の Client Secret をブラウザへ置かないため、Cloudflare Workers の `sveltia-cms-auth` を OAuth プロキシとして使います。

> **補足**: Sveltia には GitHub access token でのログイン導線もありますが、複数人運用・非技術者運用では OAuth プロキシの方が UX / secret 管理の面で安全です。このサイトの本番運用手順は OAuth プロキシを標準とします。

### 作業分担

| 作業 | 実施者 | 理由 |
|------|--------|------|
| `src/pages/admin.astro` / `public/admin/config.yml` の Sveltia CMS 配置 | agent / 開発者 | コード変更のみ |
| `config.yml` の collection 定義 | agent / 開発者 | コード変更のみ |
| Cloudflare Workers の作成 / デプロイ | サイト管理者 | Cloudflare アカウント権限が必要 |
| GitHub OAuth App の作成 | サイト管理者 | GitHub アカウント / organization 権限が必要 |
| `GITHUB_CLIENT_SECRET` 登録 | サイト管理者 | secret を扱うため agent に渡さない |
| `base_url` の実 URL 反映 | agent でも可 | Workers URL が分かれば通常のコード変更 |

### 1. Cloudflare Workers に sveltia-cms-auth をデプロイ

Cloudflare ダッシュボードの **Deploy to Cloudflare Workers** ボタンを使うか、ローカルの `wrangler` でデプロイします。

```bash
git clone https://github.com/sveltia/sveltia-cms-auth.git
cd sveltia-cms-auth
pnpm install
pnpm exec wrangler login
pnpm exec wrangler deploy
```

デプロイ後、Workers URL（例: `https://sveltia-cms-auth.<subdomain>.workers.dev`）を控えます。

### 2. GitHub OAuth App を登録

GitHub → Settings → Developer settings → OAuth Apps → New OAuth App で以下を設定します。

| 項目 | 値 |
|------|----|
| Application name | `keroway CMS` |
| Homepage URL | `https://keroway.com` |
| Authorization callback URL | `<Workers URL>/callback` |

登録後に **Client ID** と **Client Secret** を控えます。

### 3. Worker に環境変数 / secret を設定

Cloudflare ダッシュボード（Workers → Settings → Variables）または `wrangler secret put` で設定します。

```bash
pnpm exec wrangler secret put GITHUB_CLIENT_ID
pnpm exec wrangler secret put GITHUB_CLIENT_SECRET
pnpm exec wrangler secret put ALLOWED_DOMAINS
```

`ALLOWED_DOMAINS` には `keroway.com` を設定します。Preview 環境でも CMS を使う場合のみ、必要な preview hostname を追加します。

### 4. config.yml に base_url を設定

Workers URL が確定したら `public/admin/config.yml` の `backend` セクションを更新して PR 化します。

```yaml
backend:
  name: github
  repo: keroway/astro-blog
  branch: main
  base_url: https://sveltia-cms-auth.kurokawa-y.workers.dev
```

この `base_url` 反映は secret を含まないため、URL を共有してもらえれば agent が実施できます。

---

## URL

| 環境 | URL |
|------|-----|
| 本番 CMS | <https://www.keroway.com/admin> |
| ローカル CMS | <http://localhost:4321/admin> |
| 旧 Keystatic URL → リダイレクト | <https://www.keroway.com/keystatic> → /admin |

---

## ファイルフォーマット

- 拡張子: `.mdoc`（Markdoc）
- Sveltia 実行時設定: `format: mdoc`（`src/pages/admin.astro` で登録する custom format。`config.yml` 上は schema-valid な `yaml-frontmatter` として記述し、起動時に差し替える）
- Sveltia が書き込むファイルは Astro Content Collections の Zod スキーマで型検証される

```mdoc
---
title: "記事タイトル"
description: "概要"
pubDate: 2026-06-25
category: dev
tags:
  - Astro
draft: false
---

本文をここに書く。
```
