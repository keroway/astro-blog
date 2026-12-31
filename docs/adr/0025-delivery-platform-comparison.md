# 0025 — 配信先は Vercel を続け、Cloudflare への移行は見送る

- **ステータス**: Accepted
- **決定日**: 2026-12-31
- **決定者**: @keroway
- **関連 Issue**: [#1258 ロードマップ](https://github.com/keroway/astro-blog/issues/1258), [#1262](https://github.com/keroway/astro-blog/issues/1262), [#1263](https://github.com/keroway/astro-blog/issues/1263), [#1264](https://github.com/keroway/astro-blog/issues/1264)

---

## コンテキスト

[ADR 0024](./0024-scheduled-publish-and-static-delivery.md) の Phase 3 として、本番の Vercel と、比較用の Cloudflare Workers Static Assets（[手順](../cloudflare-compare.md)）を比べた。比較は 2026-12-31 に、同じコミット（66575e2）を配信した状態で行った。DNS と本番の設定は変えていない。

### 中止条件との照合

| ADR 0024 の中止条件 | 結果 |
|---|---|
| 旧 URL のリダイレクトか CSP を同等に再現できない | **該当しない。** 旧 URL 96 件の 308・転送先・最終 200 が一致し、実際の CSP の下で検索・画像・フォント・管理画面が動いた |
| CMS のログインと保存ができない | **未確認。** ログイン画面、OAuth へ渡すホスト名、CSP が GitHub API を許可することまでは両環境で同じ。サインインと保存は、管理者の操作と書き込み先の用意が要るため試していない |
| 予約公開を許容遅延内で運用できない | **未確認。** 手元の PC からの試験では、開始から約 1 分で公開を確認できた。GitHub Actions の定期実行と再実行による運用は試していない |
| 現行より費用が増える | **該当しない見込み。** どちらも無料枠。Vercel の実利用量は権限がなく取得できていない |
| 切り戻しを DNS の変更だけで行えない | **行える見込み（未確認）。** Vercel 側の設定を残せば、DNS レコードを戻す操作で済む。実際の切り替えは試していない |

### 更新・予約公開・復元の試験（Cloudflare）

ダミー記事を使い、比較環境だけで行った。記事は `main` に入れず、終了後に元の版へ戻した。ビルドと配信は手元の PC から実行した。

| 試験 | 結果 |
|---|---|
| 予約時刻より前のビルド | 記事は 404 |
| 予約時刻の後に再ビルドして配信 | ビルド約 15 秒、変換と配信約 7 秒。既存の `scheduled-publish.ts wait` が公開を確認 |
| 認証エラーで配信に失敗 | 終了コード 1。直前の版が配信され続ける |
| 前の版への復元 | 約 6 秒で切り替わり始め、その後 15〜20 秒は新旧の応答が混ざった |

### 運用の比較

| 項目 | Vercel（現行、Hobby） | Cloudflare（Workers Free） |
|---|---|---|
| 配信の上限 | 転送 100 GB、100 万リクエスト（[Hobby](https://vercel.com/docs/plans/hobby)）。超えると 30 日経つまで使えないことがある | 静的ファイルのリクエストは無料・無制限（[Billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)） |
| 復元できる版 | 直前の 1 件（[Instant Rollback](https://vercel.com/docs/instant-rollback)）。それより前は revert して再ビルドする | 直近 100 件（[Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)） |
| 復元した後 | `main` への push が本番に出なくなり、解除の操作が要る | 次の配信で上書きされる |
| 通常更新と PR の Preview | 設定済み | 配信の仕組みと Preview を新しく作る。GitHub Actions なら API トークンの管理も増える |
| 予約公開 | 切り替え後の 8 日間、定期実行 16 回がすべて成功 | 配信の手順を差し替えて、実績を作り直す |
| 表示速度の計測 | Speed Insights | 動かない。Web Analytics などに置き換え、CSP も変える |
| 応答時間（中央値、手元から 20 回） | 59〜60 ms | 53〜54 ms |
| 障害の集中 | DNS と CMS の OAuth は Cloudflare、配信は Vercel | DNS・OAuth・配信がすべて Cloudflare |

応答時間は 1 地点の計測で、差は誤差の範囲とみなす。

### 残る差

全項目は [cloudflare-compare.md](../cloudflare-compare.md) の「同じにならない項目」にある。読者に関わるのは次の 2 つで、どちらも公開ページの閲覧は妨げない。

- 末尾スラッシュのない URL が 307 で転送される（Vercel は 200 で表示する）
- `/rss.xml/` のように末尾スラッシュを付けたファイルが 404 になる

---

## 決定事項

**本番の配信は Vercel を続ける。Cloudflare への移行（#1264）は見送る。**

*Rationale:* 技術的には移行できる見込みだが、いまの Vercel で困っている点がない。移行すると、配信の仕組み・Preview・計測を作り直し、API トークンを管理し、障害の影響が Cloudflare に集中する。得られるのは、復元できる版の多さと無制限のリクエストで、いまの個人サイトには差し迫って要らない。

次のものは残し、必要になったときに比較をやり直せるようにする。比較用の Worker `keroway-compare` は削除する。

- 静的成果物だけで配信できる構成（ADR 0024、#1261）
- 配信ルールの変換と比較環境の手順（#1262）
- ホスト名だけを替えて実行できる検査 `pnpm run test:delivery <URL>`

---

## 却下した候補

### Cloudflare へ移行する

**却下理由:** 上の Rationale のとおり、作業とリスクに見合う利点がいまはない。CMS のサインインと保存、GitHub Actions からの予約公開も未確認で、中止条件に当たらないとは言い切れない。

### 判断を保留し、比較環境を更新し続ける

**却下理由:** 更新の手間と、公開された複製が残る。検査と手順があるため、再開するときに作り直せる。

---

## Revisit When

- Vercel から利用上限の警告が届いたとき、または 1 か月の利用量が上限の 50% を超えたとき
- Vercel Hobby の料金・上限・利用条件が変わり、このサイトを無料で続けられなくなったとき
- Vercel 側の原因で、本番の停止か公開の失敗が 30 日以内に 2 回起きたとき
- 直前より前の版への即時復元が必要になる障害が起きたとき

再開する場合は、移行の前に、管理者による CMS のサインインと保存、GitHub Actions からの配信、DNS の切り戻しを確認する。
