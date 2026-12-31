# Cloudflare 比較環境の運用ガイド

- **関連 Issue**: [#1262](https://github.com/keroway/astro-blog/issues/1262)（環境の用意）/ [#1263](https://github.com/keroway/astro-blog/issues/1263)（比較と判定）/ 親 [#1258](https://github.com/keroway/astro-blog/issues/1258)
- **関連 ADR**: [0010](./adr/0010-blog-slug-normalization.md)（旧 URL）、[0024](./adr/0024-scheduled-publish-and-static-delivery.md)（静的配信）、[0025](./adr/0025-delivery-platform-comparison.md)（比較の結果）

> **現在、比較環境はない。** [ADR 0025](./adr/0025-delivery-platform-comparison.md) で Vercel の継続を決め、Worker は削除した。再び比較するときは、この手順で作り直す。

本番は Vercel のままで、ここで扱うのは比較専用の Workers Static Assets（Worker 名 `keroway-compare`）だけ。独自ドメイン・DNS・定期実行・本番の OAuth Worker には触れない。

## 1. 仕組み

ビルドと配信を分けている。

1. `pnpm run build` が、本番と同じ手順で `dist/` を作る
2. `pnpm run cf:prepare` が、`dist/` を `cloudflare/dist/` に複製し、次の変更だけを加える
   - `vercel.json` から生成した `_redirects` と `_headers` を置く
   - 全 URL に `X-Robots-Tag: noindex` を付ける
   - `admin/config.yml` の保存先を、存在しないブランチ `cloudflare-compare-no-write` に変える
3. `cloudflare/` の `cf` が、`cloudflare/dist/` を配信する

`cf` は `cloudflare/` の独立したロックファイルで管理し、サイト本体のインストールには含めない。

配信ルールの正本は `vercel.json` のまま。変換は `src/lib/cloudflare-rules.ts` で行い、扱えない記法があれば失敗する。旧 URL は `src/lib/cloudflare-rules.test.ts` が ADR 0010 の TSV と照合する。

`cf:prepare` は次のときに失敗する。

- `dist/` のコミットが HEAD と違う、または未コミットの変更がある
- 下書きか、公開日が来ていない記事が `dist/` にある

## 2. 作成と更新

```bash
pnpm install --frozen-lockfile
pnpm run build
pnpm run cf:prepare          # commit / builtAt / files / sha256 を表示する

cd cloudflare
pnpm install --frozen-lockfile
pnpm exec cf auth whoami     # 未ログインなら pnpm exec cf auth login
pnpm exec cf deploy dist --dry-run
pnpm exec cf deploy dist --tag "$(git rev-parse --short HEAD)" --message "sha256:<cf:prepare の値>"
```

初回の `cf deploy` が Worker を作り、2 回目以降は更新になる。配信中のコミットは `/build-info.json` で分かる。`sha256` は配信物のパスと内容から求めた値で、どの配信物かを区別するために Worker のバージョンにも残す。同じコミットでも、ビルドし直すと日時などが変わるため値は一致しない。

配信後の確認（リポジトリのルートで実行する）:

```bash
cd ..
pnpm run test:delivery <比較環境の URL>
node --experimental-strip-types scripts/scheduled-publish.ts needed <比較環境の URL>
```

`test:delivery` は旧 URL、HTTP（Hurl）、ブラウザ（Playwright）の順に検査する。ホスト名を `https://www.keroway.com` に替えれば、本番にも同じ検査を実行できる。`hurl` は別途インストールしておく。通常の CI には含めない。

前の版へ戻すときは、版の ID を調べて配信し直す。切り替え後 20 秒ほどは、新旧の応答が混ざることがある。

```bash
cd cloudflare
pnpm exec cf workers versions list --worker keroway-compare
pnpm exec cf workers deployments create --worker keroway-compare --strategy percentage \
  --versions '[{"version_id":"<版の ID>","percentage":100}]'
```

## 3. 削除

```bash
cd cloudflare
pnpm exec cf workers delete keroway-compare --dry-run
pnpm exec cf workers delete keroway-compare
```

非対話の環境では確認で中止され、削除されないまま終了コード 0 になる。`cf workers get keroway-compare` で消えたことを確かめる。

## 4. 本番と分離するための安全策

| 防ぐこと | 方法 |
|---|---|
| 検索結果への登録 | 全 URL に `X-Robots-Tag: noindex` を付ける。`canonical` は本番の URL のまま。`robots.txt` では拒否しない（クロールを止めると `noindex` が読まれないため） |
| 下書き・予約記事の露出 | 本番と同じ公開フィルタでビルドし、`cf:prepare` でも検査する |
| 公開ディレクトリ以外の配信 | `cloudflare/dist/` だけを渡す。`_headers`・`_redirects` 自体は配信されない |
| 本番 CMS への書き込み | 保存先を存在しないブランチにするため、Sveltia CMS は `branch_not_found` で読み込みに失敗する。本番の OAuth Worker も、このドメインを `UNSUPPORTED_DOMAIN` で拒否する。**`cloudflare-compare-no-write` ブランチを作らないこと。`ALLOWED_DOMAINS` にこのドメインを足さないこと** |

URL を知っていれば誰でも閲覧できる。中身は本番で公開済みのものと、上の変更だけである。

## 5. 配信ルールの対応

| `vercel.json` / Vercel の挙動 | Cloudflare での対応 |
|---|---|
| 旧記事 URL 96 件の 308 | `_redirects` に固定の転送として移す |
| `/favicon.ico` → `/favicon.svg` | 同上 |
| `/keystatic/:path*` → `/admin` | `/keystatic` と `/keystatic/*` の 2 行に分ける |
| 全 URL 向けのセキュリティヘッダーと CSP | `_headers` の `/*` |
| `/admin`・`/api` の `noindex, nofollow` | `/admin`・`/admin/*`・`/api`・`/api/*`。値が連結されないよう、共通の値を外してから付ける |
| Vercel が付ける HSTS と `/_astro/*` の長期キャッシュ | `_headers` に明示する |
| 404 ページ | `notFoundHandling: "404-page"` |

### 同じにならない項目

2026-12-31 に、本番と比較環境の 276 URL を比べて確認した。

| 項目 | Vercel | Cloudflare |
|---|---|---|
| 末尾スラッシュのないページ（`/blog`、`/admin` など） | 200 でそのまま表示 | 307 で末尾スラッシュ付きへ転送 |
| `/about/index.html`、`/404.html` | 200 | 307 で正規の URL へ転送 |
| `/404` | 404 | 200 |
| `/keystatic` からの転送 | `/admin` で終わる | `/admin` からさらに `/admin/` へ転送される |
| `/keystatic/`（末尾スラッシュ付き） | 404 | 308 で `/admin` |
| `/rss.xml/` のような末尾スラッシュ付きファイル | 200 | 404 |
| 旧 URL の括弧を `%28` `%29` と書いた場合 | 404 | 307 で括弧に直した後、308 で新 URL へ |
| `/admin/` の `X-Robots-Tag` | 付かない（HTML の meta で指定） | `noindex, nofollow` |
| `/api/` 以下の 404 | プレーンテキスト | サイトの 404 ページ |
| 転送の応答 | セキュリティヘッダーなし | あり |
| `Access-Control-Allow-Origin: *` | 静的ファイルに付く | 付けない（必要とする利用者を確認していない） |
| `Content-Disposition: inline` | 付く | 付かない |
| `Content-Type` の `charset=utf-8` | テキスト全般に付く | 付かない |
| `Range` リクエスト | 206 で一部を返す | 200 で全体を返す |
| Vercel Analytics / Speed Insights | 動く | `/_vercel/` のスクリプトが 404 になり動かない。全ページのコンソールにエラーが出る |

`htmlHandling` で末尾スラッシュの転送を止めると `/blog/` 自体が配信されなくなるため、既定の `auto-trailing-slash` を使う。影響の評価と移行可否の判断は [ADR 0025](./adr/0025-delivery-platform-comparison.md) に記録した。
