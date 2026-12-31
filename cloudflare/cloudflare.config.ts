// 比較用 Workers Static Assets の設定 (#1262)。本番は Vercel のまま。
// 配信ディレクトリは cf の引数で指定する。手順は docs/cloudflare-compare.md。
import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "keroway-compare",
    compatibilityDate: "2026-12-01",
    // 独自ドメインを付けない。公開先は workers.dev だけ。
    workersDev: true,
    previewUrls: false,
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
    },
  },
});
