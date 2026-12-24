# Vercel Preview Deployment 運用ガイド

- **関連 ADR**: [0016 — CMS: Sveltia CMS 移行](./adr/0016-cms-keystatic-to-sveltia.md)、[0003 — レンダリング戦略: SSG 継続](./adr/0003-rendering-strategy.md)
- **関連 Issue**: [#34 プレビュー機能とデプロイフローの設計](https://github.com/keroway/astro-blog/issues/34) / [#100 Vercel Preview Deployment と CMS の連携を検証する](https://github.com/keroway/astro-blog/issues/100)
- **作成日**: 2026-05-23（ADR 0016 の Sveltia 移行後に全面改訂）

---

## 1. このドキュメントの位置付け

`docs/cms-flow.md` は「編集 → プレビュー → 本番反映」の全体フローを扱う。本ドキュメントは **Vercel Preview Deployment 側だけ** にスコープを絞り、運用時に参照する設定・挙動・検証手順をまとめる。CMS 編集フローや本番有効化手順は [cms-flow.md](./cms-flow.md) を参照。

---

## 2. Preview Deployment の挙動

GitHub に PR を作ると Vercel が自動でビルドし、PR ブランチ専用の Preview URL を発行する。URL のフォーマットは次の通り:

```
https://astro-blog-git-<sanitized-branch>-keroway.vercel.app/
```

- ブランチ名の `/` は `-` に正規化され、長さ制限を超える場合はハッシュサフィックスが付く。
- Vercel が GitHub PR にコメント形式で URL を自動投稿する。
- PR を main にマージするまで本番 (`keroway.com`) には反映されない。

### Preview の `/admin` (Sveltia CMS) の扱い

Sveltia CMS は `src/pages/admin.astro` + `public/admin/config.yml` による**完全に静的な SPA** で、Astro 統合や Vercel Function を持たない (ADR 0016)。そのため Keystatic 時代のような「Preview では CMS を mount しない」という環境分岐は存在せず、Preview URL でも `/admin` 自体は配信される。

- 本番編集は `https://www.keroway.com/admin` の OAuth (Cloudflare Workers の `sveltia-cms-auth`) 経由でのみ行う。Preview URL の `/admin` から編集を始めない (OAuth のリダイレクト先は本番ドメイン前提)。
- 旧 `/keystatic` パスは `vercel.json` の redirects で `/admin` へ永続リダイレクトされる。
- `/admin` と `/api` には `X-Robots-Tag: noindex, nofollow` が付与される (`vercel.json` の headers)。

---

## 3. 環境変数

Sveltia CMS は静的 SPA のため、CMS 用のサーバーサイド env は Production / Preview とも**不要**。Vercel に登録するのは `/api/trigger-build` 用の 2 つだけ。毎日の予約公開は GitHub Actions が行い、この 2 つは旧経路に戻すときのために残している (§6)。

| 変数名 | Vercel Production | Vercel Preview | 補足 |
|--------|------------------|----------------|------|
| `VERCEL_DEPLOY_HOOK_URL` | 必須 (旧経路用) | 不要 | `/api/trigger-build` が POST する Deploy Hook URL |
| `CRON_SECRET` | 必須 (Encrypted, 旧経路用) | 不要 | `/api/trigger-build` の呼び出しを認証する Bearer トークン |

サンプルは [.env.example](../.env.example) を参照。OAuth プロキシ (Cloudflare Workers `sveltia-cms-auth`) 側の設定は [cms-flow.md](./cms-flow.md) を参照。

> Vercel ダッシュボードで env を登録するときは、対象環境のチェックを **Production のみ** にしておけば Preview に余計な値が漏れない。

### ローカル開発での扱い（`.env` を常駐させない）

このリポジトリは **public** なので、ローカルに平文の `.env` を置きっぱなしにしない運用とする (#599)。

- 通常の `pnpm run dev` / `ASTRO_DEV_BACKGROUND=0 pnpm run test:e2e` は env ファイルなしで動く。
  `CRON_SECRET` が未設定のとき `/api/trigger-build` は dev では認証をスキップし (`src/pages/api/trigger-build.ts`)、
  E2E は `pnpm run test:e2e` 自体が `CRON_SECRET=ci-test-secret` を渡す (`package.json`)。
- `/api/trigger-build` を実値で動作確認したいときだけ、Vercel の Development 環境に
  必要な変数を登録したうえで都度取得する:
  ```bash
  pnpm dlx vercel@latest env pull .env.local --environment=development
  ```
- **確認が終わったら `rm .env.local` で削除する。** 平文の常駐をゼロに保つのが目的なので、
  取得しっぱなしにしない。
- `.env.local` は `.gitignore` の `.env.*` パターンでカバー済み (#597)。

---

## 4. draft / 公開予約フィルタの実装

本番ビルドで draft 記事と未来日記事が確実に除外されることを保証しているのは、`src/lib/content.ts` の `getPublishedPosts()` (`!data.draft && data.pubDate <= now`) である。トップ・blog 一覧・RSS (`rss.xml` / `feed.xml` / `works/rss.xml`)・`llms.txt`・OG 画像生成など、公開記事を列挙する箇所はすべてこの関数を経由する。

- `draft: true` の記事はビルド時点で一覧・トップ・RSS から除外され、個別ページ (`/blog/<slug>/`) も生成されないため 404 になる。
- `pubDate` が未来日の記事も同様に除外される。これにより公開予約フローでは「`draft: false` + 未来 `pubDate`」のまま PR をマージしても本番には出ない。

Preview ビルドでは **同じフィルタが走る**。Preview で draft 記事を確認したい場合は、後述する「draft フラグを一時的に外すブランチを切る」フローに従う。

---

## 5. ドラフトを Preview で確認する手順

### パターン A: Sveltia CMS で書く (推奨)

1. ローカル (`pnpm run dev:astro` → `http://localhost:4321/admin`、File System Access API 対応の Chromium 必須) または本番 Admin UI (`https://www.keroway.com/admin`) で記事を作成する。
2. Sveltia は main ブランチへ直接 commit する運用のため、Preview で確認したい記事は**先に検証用ブランチを切ってから** commit するか、後述のパターン B に従う (Sveltia は Editorial Workflow 未対応、[cms-flow.md](./cms-flow.md) 参照)。
3. そのブランチで PR を作成すると Vercel が Preview URL を発行する。URL の `/blog/<slug>/` でドラフトを確認する。
   - **記事に `draft: true` が付いている場合は 404 になる**。Preview でも production と同じフィルタが効くため。
   - Preview で見たいときは `draft: false` に切り替えて再 commit する。

### パターン B: 手動ブランチで検証する

実機検証や draft フィルタの動作確認に使う、本ドキュメントが推奨する手順。

```bash
# 1. 検証用ブランチを切る
git checkout -b chore/preview-verify

# 2. src/content/blog/preview-check.md を作って draft: true で書く
#    (ファイル名は命名規則 [a-z0-9-] に合わせる。違反すると Unit tests が落ちる)
# 3. ローカルで本番除外を確認 (記事ページが生成されていないこと)
#    ビルドが成功したときだけ判定する
pnpm exec astro build && test ! -e dist/client/blog/preview-check && echo OK    # 末尾に OK と出れば除外されている

# 4. PR を投げる (draft PR 推奨)
git add . && git commit -m "test: preview verification"
git push -u origin chore/preview-verify
gh pr create --draft --title "test: preview verification" --body "draft check"

# 5. Vercel が発行した Preview URL でアクセス
#    https://astro-blog-git-chore-preview-verify-keroway.vercel.app/blog/preview-check/
#    → 404 になることを確認 (draft フィルタが Preview にも効いているため)

# 6. frontmatter を draft: false に変更して push
#    → 同じ Preview URL で記事が表示されることを確認

# 7. 検証が終わったら PR を close + ブランチ削除 (main にマージしない)
gh pr close --delete-branch
```

> **重要:** 検証用ブランチは **絶対に main にマージしない**。マージすると検証用記事が本番に出る。検証が終わったら必ず close + delete-branch する。

---

## 6. 予約公開と Deploy Hook

予約公開の定期実行は GitHub Actions の `.github/workflows/scheduled-publish.yml` だけが行う (ADR 0024)。

### フロー

```
GitHub Actions schedule (09:17 JST、開始は遅れることがある)
  → VERCEL_DEPLOY_HOOK_URL を POST
  → Vercel が main の最新コミットを本番ビルド
  → astro build (pubDate <= now の記事のみ含む)
  → ワークフローが本番を取得し、反映を確認
```

- 12:17 JST は、本番が未反映のときだけ再実行する。
- 反映を確認できなければジョブが失敗し、GitHub から通知が届く。通知は `cron` の記述を最後に変更したユーザーに届く。
- 両方の枠が起動しなかった日は通知も届かない。その場合は翌日の実行で公開される。

手動実行・再実行: Actions の `scheduled-publish` で **Run workflow**、または `gh workflow run scheduled-publish`。

### 設定

1. GitHub の environment `scheduled-publish` は、デプロイ可能なブランチを `main` に限定する。
2. Vercel で GitHub Actions 用の Deploy Hook (Branch: `main`) を発行し、environment `scheduled-publish` のシークレット `VERCEL_DEPLOY_HOOK_URL` に登録する。`/api/trigger-build` 用の Hook とは分ける。

### 旧経路 (Vercel Cron) に戻す

ワークフロー側の原因で公開が 2 日続けて失敗したときに戻す (ADR 0024)。

1. `vercel.json` の `crons` を削除したコミットを revert し、`main` にマージする。
2. 次の JST 9 時台から、Vercel Cron が `/api/trigger-build` を呼び、Deploy Hook 経由で本番をビルドする。

- `/api/trigger-build` と、以下の Deploy Hook・環境変数は、#1261 で撤去するまで消さない。
- Vercel の画面の **Disable Cron Jobs** は使わない。無効の設定はプロジェクトに残り、`crons` を戻しても Cron が動かない。

以下は `/api/trigger-build` 用の設定。

### Deploy Hook URL の発行方法 (`/api/trigger-build` 用)

1. Vercel Dashboard → Project → Settings → Git → **Deploy Hooks**
2. Hook Name: `Scheduled Publish` / Branch: `main` で作成
3. 発行された URL を Vercel の環境変数 `VERCEL_DEPLOY_HOOK_URL` に Production 環境向けに登録 (Encrypted 推奨)

### CRON_SECRET の生成と登録

```bash
openssl rand -hex 32
```

生成した値を Vercel の Production 環境変数 `CRON_SECRET` に Encrypted で登録する。`/api/trigger-build` は `Authorization: Bearer $CRON_SECRET` を検証する (`src/pages/api/trigger-build.ts:9`)。未設定の場合は認証スキップ (ローカル開発向け fallback)。

### テスト発火

```bash
# Production を実際に再ビルドする (要 CRON_SECRET)
curl -H "Authorization: Bearer $CRON_SECRET" https://www.keroway.com/api/trigger-build

# ローカルで動作確認 (CRON_SECRET 未設定なら認証スキップ)
pnpm run dev:astro
curl http://localhost:4321/api/trigger-build
```

---

## 7. 実機検証ログ

draft フィルタ関連は Keystatic 時代 (2026-05-23) の検証記録。フィルタ実装は `src/lib/content.ts` へ集約されたが挙動は同一。Keystatic 固有の 2 項目 (`/keystatic` 404、fail-fast ガード) は ADR 0016 の移行に伴い**現行構成には存在しない**。

| 検証項目 | 結果 | 確認方法 |
|---------|------|---------|
| Preview URL でドラフト記事が **404 になる** (draft フィルタが効く) | ✅ | パターン B で `draft: true` の記事を作成 → Preview URL でアクセス |
| `draft: false` に切り替えると同じ Preview URL で記事が表示される | ✅ | 同 PR の追加 commit で frontmatter 書き換え |
| 本番 (`keroway.com`) には検証用記事が出ない | ✅ | PR を main にマージしないまま close + delete-branch |
| ローカル build (`pnpm exec astro build`) で draft 記事が `dist/` に含まれない | ✅ | `grep -r "<slug>" dist/` でヒット 0 |

詳細な検証ログ (Preview URL / スクリーンショット / build 出力) は本ガイドを追加した PR の description に記載する。

---

## 8. 関連ドキュメント

- [docs/cms-flow.md](./cms-flow.md) — 編集 → プレビュー → 本番反映の全体フロー
- [docs/adr/0016-cms-keystatic-to-sveltia.md](./adr/0016-cms-keystatic-to-sveltia.md) — CMS 選定 (Sveltia CMS 移行)
- [docs/adr/0003-rendering-strategy.md](./adr/0003-rendering-strategy.md) — レンダリング戦略 (SSG 継続)
- [Vercel — Preview Deployments](https://vercel.com/docs/deployments/preview-deployments)
- [Vercel — Deploy Hooks](https://vercel.com/docs/deployments/deploy-hooks)
- [Vercel — Cron Jobs](https://vercel.com/docs/cron-jobs)
