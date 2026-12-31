import { fileURLToPath } from "node:url";
import markdoc from "@astrojs/markdoc";
import sitemap from "@astrojs/sitemap";
import { defineConfig, fontProviders } from "astro/config";
import { createIndex } from "pagefind";
import sirv from "sirv";
import UnoCSS from "unocss/astro";
import { runPagefindBuild } from "./src/lib/pagefind-build-hook.ts";
import { isSitemapIncluded } from "./src/lib/sitemap-filter.ts";
import { assertNoSlugCollisions } from "./src/lib/slug-collision-check.ts";

const siteUrl = process.env.SITE_URL ?? "https://www.keroway.com";

/** 拡張子違いの同名ファイルがあればビルドを止める (#1333)。 */
function slugCollisionIntegration() {
  return {
    name: "slug-collision-check",
    hooks: {
      "astro:build:start": () => {
        assertNoSlugCollisions(
          fileURLToPath(new URL("./src/content", import.meta.url))
        );
      },
    },
  };
}

// Fontsource の latin サブセットの範囲。欧文は日本語より軽いファイルから読ませる。
const LATIN_RANGE = [
  "U+0000-00FF",
  "U+0131",
  "U+0152-0153",
  "U+02BB-02BC",
  "U+02C6",
  "U+02DA",
  "U+02DC",
  "U+0304",
  "U+0308",
  "U+0329",
  "U+2000-206F",
  "U+20AC",
  "U+2122",
  "U+2191",
  "U+2193",
  "U+2212",
  "U+2215",
  "U+FEFF",
  "U+FFFD",
];

/**
 * @fontsource/* のファイルからフォントを読む (#1406)。
 * fontProviders.fontsource() はビルドのたびに外部 API から定義を取るため、
 * コードを変えなくても配信内容が変わる。依存のバージョンで固定する。
 */
function fontsourceVariants(id, weights, subsets) {
  return subsets.flatMap((subset) =>
    weights.map((weight) => ({
      src: [`@fontsource/${id}/files/${id}-${subset}-${weight}-normal.woff2`],
      weight,
      style: "normal",
      // 日本語は全範囲を受け持つ。後に書いた latin が欧文で優先される。
      ...(subset === "latin" && { unicodeRange: LATIN_RANGE }),
    }))
  );
}

/**
 * Pagefind をインライン統合する。
 *
 * 旧: astro-pagefind (サードパーティラッパー, 単一保守者) を使用。
 * 新: pagefind Node API を直接呼ぶことでラッパー依存を除去。
 *   - astro:build:done — createIndex → addDirectory → writeFiles で dist/pagefind/ を生成。
 *   - astro:server:setup — dev 時は sirv で dist/ 内の pagefind/ を配信。
 * 検索 UI (BlogSearch.astro) は /pagefind/pagefind.js を直接 dynamic import するため変更不要。
 * 参照: ADR 0015 / 0017 (#XXX)
 */
function pagefindIntegration() {
  let distDir;
  return {
    name: "pagefind-inline",
    hooks: {
      "astro:config:setup": ({ config }) => {
        distDir = fileURLToPath(config.outDir);
      },
      "astro:server:setup": ({ server }) => {
        // ビルド済みの dist/pagefind/ を dev サーバで配信する。
        // 初回 build を済ませてから dev を起動した場合にのみ機能する (pagefind 本来の制約)。
        const serve = sirv(distDir, { dev: true, etag: true });
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith("/pagefind/")) {
            serve(req, res, next);
          } else {
            next();
          }
        });
      },
      "astro:build:done": async ({ dir, logger }) => {
        const outDir = fileURLToPath(dir);
        // 失敗時は throw して astro build を非0終了にする (#719)。
        // logger.error() だけでは Vercel の buildCommand (corepack pnpm run build) が
        // 成功扱いのまま検索インデックス欠落の成果物を通過させてしまう。
        await runPagefindBuild({ outDir, logger, createIndex });
      },
    },
  };
}

// CMS は Sveltia CMS (src/pages/admin.astro) — npm パッケージからバンドルする静的 SPA で、Astro integration に依存しない (ADR 0016)。
export default defineConfig({
  site: siteUrl,
  output: "static",
  // ClientRouter 利用時のデフォルト挙動を明示する (#465)。
  // saveData などのユーザー設定は Astro の prefetch ランタイム側で尊重される。
  prefetch: {
    prefetchAll: true,
    defaultStrategy: "hover",
  },
  integrations: [
    slugCollisionIntegration(),
    UnoCSS(),
    markdoc(),
    sitemap({ filter: isSitemapIncluded }),
    pagefindIntegration(),
  ],
  fonts: [
    {
      name: "Shippori Mincho",
      cssVariable: "--font-display",
      provider: fontProviders.local(),
      options: {
        variants: fontsourceVariants(
          "shippori-mincho",
          [500],
          ["japanese", "latin"]
        ),
      },
      // 実使用は見出し・ロゴ系の medium のみ (#476)。本文の bold は --font-body が担う。
      fallbacks: [
        "YuMincho",
        "游明朝",
        "Hiragino Mincho ProN",
        "Noto Serif JP",
        "serif",
      ],
    },
    {
      name: "BIZ UDPGothic",
      cssVariable: "--font-body",
      provider: fontProviders.local(),
      options: {
        variants: fontsourceVariants(
          "biz-udpgothic",
          [400, 700],
          ["japanese", "latin"]
        ),
      },
      // 本文 regular と strong/bold 用。600 指定は近い 700 にフォールバックさせる (#476)。
      fallbacks: [
        "Hiragino Sans",
        "Yu Gothic",
        "YuGothic",
        "Noto Sans JP",
        "sans-serif",
      ],
    },
    {
      name: "JetBrains Mono",
      cssVariable: "--font-mono",
      provider: fontProviders.local(),
      options: {
        variants: fontsourceVariants("jetbrains-mono", [400, 500], ["latin"]),
      },
      // regular と mono UI の medium のみ使用。700 は未使用のため削除 (#476)。
      fallbacks: [
        "ui-monospace",
        "SFMono-Regular",
        "Menlo",
        "Consolas",
        "monospace",
      ],
    },
  ],
  vite: {
    build: {
      rollupOptions: {
        // Pagefind の検索 API (/pagefind/pagefind.js) はビルド後に astro-pagefind が
        // 生成するため、ビルド時点では存在しない。Rollup の静的解決対象から外す (#341)。
        external: ["/pagefind/pagefind.js"],
      },
      // @sveltia/cms (src/pages/admin.astro) は単一の事前バンドル済み .mjs
      // (node_modules/@sveltia/cms/dist/sveltia-cms.mjs, 未圧縮で約1.9MB) として
      // 配布されており、Rollup が分割できるモジュール境界を持たない。/admin は
      // noindex かつサイトマップ・robots.txt からも除外された管理画面専用ページで、
      // 一般訪問者には配信されず Lighthouse 計測対象にも含まれないため、この1チャンクの
      // みデフォルトの 500kB 警告閾値を超えることを許容する (#454)。
      // 他ページのチャンクが肥大化した場合は引き続きこの閾値内で警告されるよう、
      // 上限は現状のバンドルサイズ+余裕分に留める。
      chunkSizeWarningLimit: 2200,
      // CSP の script-src から 'unsafe-inline' を外すため (#819)、Astro が小さい <script> を
      // HTML へインライン展開しないようにする。JS だけを対象にし、CSS・画像は既定の判定
      // (undefined = 4KB 未満をインライン) のまま。0 にすると CSS まで外部化されて
      // リクエストが増える。
      assetsInlineLimit: (file) => (file.endsWith(".js") ? false : undefined),
    },
  },
});
