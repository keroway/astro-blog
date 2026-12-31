# Cloudflare 比較環境の運用ガイド

- **関連 Issue**: [#1262](https://github.com/keroway/astro-blog/issues/1262)（環境の用意）/ [#1263](https://github.com/keroway/astro-blog/issues/1263)（比較と判定）/ 親 [#1258](https://github.com/keroway/astro-blog/issues/1258)
- **関連 ADR**: [0010](./adr/0010-blog-slug-normalization.md)（旧 URL）、[0024](./adr/0024-scheduled-publish-and-static-delivery.md)（静的配信）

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

配信後の確認:

```bash
pnpm run check:redirects <比較環境の URL>
node --experimental-strip-types scripts/scheduled-publish.ts needed <比較環境の URL>
```

## 3. 削除

```bash
cd cloudflare
pnpm exec cf workers delete keroway-compare --dry-run
pnpm exec cf workers delete keroway-compare
```

非対話の環境では確認で中止され、削除されないまま終了コード 0 になる。`cf workers get keroway-compare` で消えたことを確かめる。

