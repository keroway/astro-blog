# 0024 — 予約公開を GitHub Actions に移し、静的成果物だけで配信できるようにする

- **ステータス**: Accepted
- **決定日**: 2026-12-15
- **決定者**: @keroway
- **関連 Issue**: [#1258 ロードマップ](https://github.com/keroway/astro-blog/issues/1258), [#1259](https://github.com/keroway/astro-blog/issues/1259), [#1260](https://github.com/keroway/astro-blog/issues/1260), [#1261](https://github.com/keroway/astro-blog/issues/1261)

---

## コンテキスト

サイトは静的生成だが、予約公開の再ビルドだけが Vercel に固有の仕組みに依存している。

```
vercel.json の Cron (00:00 UTC)
  → src/pages/api/trigger-build.ts (on-demand Function)
  → Deploy Hook → Vercel が本番ビルド
```

公開の可否は `src/lib/content.ts` がビルド時に `draft` と `pubDate <= now` で判定する。`main` への push による自動公開は、これとは別の経路である。この Function があるため `@astrojs/vercel` アダプターが必要で、ビルド成果物を別の配信先へそのまま置けない。

前提となる制約（2026-12-15 に公式ドキュメントで確認）:

- Vercel Cron の Hobby プランは 1 日 1 回、指定した時間帯内の任意の時刻に実行され、失敗は再試行されない（[usage and pricing](https://vercel.com/docs/cron-jobs/usage-and-pricing)、[manage](https://vercel.com/docs/cron-jobs/manage-cron-jobs)）。
- GitHub Actions の `schedule` は高負荷時に遅延・欠落しうる。公開リポジトリでは 60 日間活動がないと自動で無効になる。`timezone` を指定できる（[schedule](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)）。
- Deploy Hook の応答はジョブの受付を示すだけで、ビルドの成否を含まない（[Deploy Hooks](https://vercel.com/docs/deploy-hooks)）。

---

## 決定事項

### 1. 公開の時刻と許容遅延

**毎日 09:17 JST に実行し、12:17 JST に再実行の枠を置く。12:17 の実行後も本番に出ていない記事があれば失敗とする。** 許容する遅延は当日中とする。

- `pubDate` は日付だけを書くため UTC 0:00（JST 9:00）と解釈され、09:17 の実行で公開対象になる。
- 毎時 0 分は混雑するため、分をずらす。
- 12:17 の実行は、本番に対象がそろっていれば再ビルドを要求しない。

### 2. 実行と配信の方式

**GitHub Actions の `schedule` と `workflow_dispatch` から Vercel の Deploy Hook を呼ぶ。** ビルドと配信は引き続き Vercel が行う。

```mermaid
flowchart TD
    S["schedule 09:17 / 12:17 JST"] --> W
    M["workflow_dispatch (手動)"] --> W
    W["公開ワークフロー"] --> H["配信先固有: Deploy Hook を POST"]
    H --> B["Vercel: main の最新コミットをビルドして配信"]
    W --> V{"本番を確認"}
    B --> V
    V -->|対象がそろった| OK["成功"]
    V -->|期限内にそろわない| NG["ジョブ失敗 → GitHub 通知"]
    P["main への push"] --> B
    B -.->|Phase 3 で比較| C["Cloudflare Workers Static Assets"]
```

配信先固有の処理（Deploy Hook の呼び出し）は 1 つのステップに分離し、対象の算出と本番の確認は配信先に依存しない形にする。

### 3. 「ビルドの受付」と「公開の成功」を分ける

**Hook の HTTP 応答は受付の確認にだけ使い、成否は本番を取得して判定する。**

- ビルドは `/build-info.json`（コミット SHA とビルド時刻）を出力する。
- ワークフローは実行開始時刻 T の時点で公開対象（`draft: false` かつ `pubDate <= T`）の一覧を作る。
- 成功の条件は、対象の全記事がサイトマップにあり 200 を返し、下書きと未来の記事がなく、最新の記事が RSS にあり、検索インデックスの件数が足りていること。
- 再ビルドを要求した実行では、加えて本番の `build-info.json` のビルド時刻が T 以降であることを求める。再ビルドを省略した 12:17 の実行は、上の内容の一致だけで成功とする。
- 対象の一覧は実行開始時のコミットから作る。実行中に `main` で記事を非公開にした場合は失敗と判定されることがある。見逃す側ではないため許容し、手動で再実行する。
- 通知は GitHub 標準の Actions の失敗通知を使う。定期実行の通知は、`cron` の記述を最後に変更したユーザーに届く。
- 手動の再実行は `workflow_dispatch` で行う。
- **検知できない場合:** 09:17 と 12:17 の両方が起動しないと、失敗するジョブがなく通知も届かない。その場合も翌日の実行で公開されるため、最大 1 日の遅れを受け入れ、外部の監視は追加しない。

### 4. `main` の更新と重なった場合

- どちらの経路も `main` の最新コミットをビルドするため、後から完了したビルドが同じか新しい内容になることを期待する。
- ワークフローは `concurrency` で直列化し、実行中のものは取り消さない。
- 本番の `build-info.json` のコミットが、実行開始時の `main` より古ければ失敗とする（古い成果物への巻き戻りの検知）。
- Vercel がビルドの完了順にかかわらず新しいコミットを本番に保つかは、#1260 で確認する。

### 5. 権限と秘密情報

- Deploy Hook の URL は GitHub の environment `scheduled-publish` のシークレットに置き、environment の利用を `main` に限定する（Vercel が記録に使う `Production` environment とは分ける）。
- ワークフローは `pull_request` 系のイベントで起動しない。`permissions` は `contents: read` のみとする。
- URL と応答の本文をログに出さない。
- GitHub 用の Hook は現行とは別に発行し、個別に失効できるようにする（Vercel に登録済みの値は読み出せない）。

### 6. 出力の配置と Preview / 本番の分離

| 項目 | 現在 | アダプター撤去後 (#1261) |
|---|---|---|
| 静的成果物 | `dist/client/`（Function は `.vercel/output/`） | `dist/` |
| Pagefind | `dist/client/pagefind/` | `dist/pagefind/` |
| 配信ルール | `vercel.json`（redirects・headers・CSP） | 変更しない |

- 本番は `main` からのみ配信する。PR は Vercel の Preview を使い、定期実行の対象にしない。
- `/admin` は Preview にも配信されるが、CMS の編集は本番ドメインから行う（ADR 0023）。
- Preview が検索に登録されないことは、Phase 3 の比較項目で確認する。

### 7. 移行の順序と旧経路へ戻す条件

1. #1260: ワークフローを追加し、手動実行で確認する。この間は Vercel Cron を残す（両方が再ビルドしても公開内容は同じ）。
2. 定期実行が本番まで反映することを確認してから、`vercel.json` の `crons` を外す。`/api/trigger-build` は残す。
3. #1261: 定期公開が連続 7 日成功したら、API・アダプター・旧シークレットを撤去する。（2026-12-24〜31 の 16 回がすべて成功し、2026-12-31 に API とアダプターを撤去）

**戻す条件:** 切り替え後、ワークフロー側の原因で公開が 2 日続けて失敗したら、`crons` を戻して Vercel Cron に切り替える。#1261 の後は、API とアダプターを削除したコミットを revert し、撤去した環境変数 `CRON_SECRET`・`VERCEL_DEPLOY_HOOK_URL` を Vercel に登録し直してから（手順は [vercel-preview.md](../vercel-preview.md)）、`/api/trigger-build` でビルドが始まることを確認する。

---

## Phase 3（Cloudflare Workers Static Assets）の比較項目と中止条件

本番の設定と DNS は変更せずに、同じコミットの成果物で次を比較する（#1262・#1263）。

- 旧 URL のリダイレクト（正本は ADR 0010 の TSV）、末尾スラッシュ、404
- レスポンスヘッダーと CSP（ADR 0021）、`/admin` のヘッダー、GitHub OAuth
- 検索（ADR 0015）、RSS 3 種、サイトマップ、OG 画像、フォント
- 予約公開と失敗時の再実行、Preview の検索除外
- ビルド時間、費用、切り戻し手順

次のいずれかに当たる場合は移行しない。

- 旧 URL のリダイレクトか CSP を同等に再現できない
- CMS のログインと保存ができない
- 予約公開を上記の許容遅延内で運用できない
- 現行より費用が増える、または切り戻しを DNS の変更だけで行えない

本番の切り替えには管理者の明示の承認が必要（#1264）。

---

## 却下した候補

### Actions でビルドして成果物を配信する

**却下理由:** 成否は直接分かるが、Vercel のトークンが必要になり、`main` の自動デプロイとの二重化を解く変更も要る。配信先を変える判断は Phase 3 の後にする。

### Vercel Cron を続ける

**却下理由:** 予約公開のためだけに Function とアダプターが残り、静的成果物だけでの配信にならない。

### 数時間ごとに実行する

**却下理由:** `pubDate` は日付単位で運用しており、ビルド回数を増やす利点がない。

---

## 先行 ADR との関係

- [ADR 0003](./0003-rendering-strategy.md)・[0005](./0005-keystatic-admin-runtime.md)（置換・廃止済み）: 予約公開を Deploy Hook と cron で行う方針を引き継ぎ、cron の実行元を変える。
- [ADR 0016](./0016-cms-keystatic-to-sveltia.md): CMS は静的 SPA のため、アダプターを外しても影響しない。
- [ADR 0010](./0010-blog-slug-normalization.md)・[0021](./0021-csp-script-src-self.md): リダイレクトと CSP は `vercel.json` を正本のまま維持する。
- [ADR 0015](./0015-pagefind-search-platform.md): インデックスの出力先がアダプター撤去で変わる。

---

## Revisit When

- 時刻単位の予約公開が必要になったとき
- 定期実行の欠落や遅延で、当日中の公開を逃したとき
- 定期実行が非活動で自動無効になったとき
- Phase 3 で配信先の移行を判断するとき
