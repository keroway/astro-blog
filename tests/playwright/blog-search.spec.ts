/**
 * #341 回帰テスト: /blog の全文検索 UI。
 *
 * - JS 有効時: 検索ボックスが表示され、日本語キーワードでタイトル・本文がヒットする。
 *   検索中は既存のカテゴリ/年フィルタと静的一覧が隠れ、クリアで復帰する (共存)。
 * - JS 無効時: 検索ボックスは隠れたまま、既存の一覧表示が壊れない (プログレッシブエンハンスメント)。
 *
 * 注: Playwright webServer (`astro dev`) でも astro-pagefind が直前 build のインデックスを serve する。
 */

import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.describe("#341 /blog full-text search", () => {
  test("Japanese query hits title/body under the production CSP", async ({
    page,
  }) => {
    const vercelConfig = JSON.parse(
      readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")
    ) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    const csp = vercelConfig.headers
      .find(({ source }) => source === "/(.*)")
      ?.headers.find(({ key }) => key === "Content-Security-Policy")?.value;
    if (!csp) throw new Error("Missing production Content-Security-Policy");

    // The dev server omits Vercel headers. Apply the policy to both the page
    // and the worker, which receives its own CSP from the worker response.
    await page.route(
      /\/(?:blog\/?|pagefind\/pagefind-worker\.js)$/,
      async (route) => {
        const response = await route.fetch();
        await route.fulfill({
          response,
          headers: { ...response.headers(), "content-security-policy": csp },
        });
      }
    );

    await page.goto("/blog");
    await page.waitForLoadState("networkidle");

    const box = page.locator("[data-blog-search]");
    await expect(box).toBeVisible();

    const input = page.locator(".blog-search__input");
    await expect(input).toBeEnabled();
    await input.fill("読書");

    // 結果が描画されるまで待つ (debounce + Pagefind 検索)。
    await expect(page.locator(".blog-search__result").first()).toBeVisible();
    const count = await page.locator(".blog-search__result").count();
    expect(count).toBeGreaterThan(0);

    // 検索モード中は既存フィルタ/一覧が隠れる。
    await expect(page.locator(".filter-bar")).toBeHidden();
    await expect(page.locator("#posts-list")).toBeHidden();
    await expect(page.locator(".pagination")).toBeHidden();

    // ステータスに件数が出る。
    await expect(page.locator(".blog-search__status")).toContainText(
      "検索結果"
    );
  });

  test("clearing search restores the filter view", async ({ page }) => {
    await page.goto("/blog");
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".pagination")).toBeVisible();

    await page.locator(".blog-search__input").fill("設計");
    await expect(page.locator(".blog-search__result").first()).toBeVisible();
    await expect(page.locator(".pagination")).toBeHidden();

    await page.locator(".blog-search__clear").click();

    await expect(page.locator(".filter-bar")).toBeVisible();
    await expect(page.locator("#posts-list")).toBeVisible();
    await expect(page.locator(".pagination")).toBeVisible();
    await expect(page.locator(".blog-search__results")).toBeHidden();
  });

  test("category filter is a real link and coexists with search UI", async ({
    page,
  }) => {
    await page.goto("/blog");
    await page.waitForLoadState("networkidle");

    // #648: フィルタは JS トグルの button ではなく静的リンクへ移行した。
    const categoryLinks = page.locator(
      '.filter-bar a.filter-btn:not([aria-current="page"])'
    );
    // カテゴリ付きの公開記事がある前提。リンクが全件消えたら回帰として落とす (#1087)。
    expect(await categoryLinks.count()).toBeGreaterThan(0);

    const href = await categoryLinks.first().getAttribute("href");
    expect(href).toMatch(/^\/blog\/category\/[^/]+\/$/);

    // 検索 UI 表示中でもフィルタバーの DOM は維持される (JS 非対応環境の互換性)。
    await expect(page.locator(".filter-bar")).toBeVisible();
  });
});

test.describe("#901 検索語変更中の追加取得", () => {
  test("前の検索の追加取得が新しい結果へ混入しない", async ({ page }) => {
    // Pagefind を差し替え、A は21件 (21件目の data は手動解決)、B は応答を保留できるようにする。
    await page.route(/\/pagefind\/pagefind\.js(\?.*)?$/, (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `
          export async function init() {}
          export async function debouncedSearch(term) {
            if (term === "B") await new Promise((r) => { window.__releaseB = r; });
            const n = term === "A" ? 21 : 1;
            return {
              results: Array.from({ length: n }, (_, i) => ({
                data: async () => {
                  if (term === "A" && i === 20) {
                    await new Promise((r) => { window.__releaseA20 = r; });
                  }
                  return { url: "/" + term + i + "/", meta: { title: term + i }, excerpt: "" };
                },
              })),
            };
          }
        `,
      })
    );

    await page.goto("/blog");
    await page.waitForLoadState("networkidle");

    const input = page.locator(".blog-search__input");
    const results = page.locator(".blog-search__result");
    const more = page.locator(".blog-search__more");
    await expect(input).toBeEnabled();

    await input.fill("A");
    await expect(results).toHaveCount(20);
    await expect(more).toBeVisible();

    // B の応答待ち中は前の結果の「もっと表示」を出さない。
    await input.fill("B");
    await expect(more).toBeHidden();

    // それでも click が届いた場合に備え、追加取得を強制的に開始する。
    await more.evaluate((el) => (el as HTMLButtonElement).click());

    await page.waitForFunction("typeof window.__releaseB === 'function'");
    await page.evaluate("window.__releaseB()");
    await expect(results).toHaveCount(1);

    await page.evaluate("window.__releaseA20?.()");
    // A20 が遅れて解決しても B の結果へ混入しない。
    await expect(results).toHaveCount(1);
    await expect(page.locator(".blog-search__results")).not.toContainText(
      "A20"
    );
  });
});

test.describe("#648 category archive page", () => {
  test("category link navigates to a full, cross-page archive", async ({
    page,
  }) => {
    await page.goto("/blog");
    await page.waitForLoadState("networkidle");

    const categoryLinks = page.locator(
      '.filter-bar a.filter-btn:not([aria-current="page"])'
    );
    // カテゴリ付きの公開記事がある前提。リンクが全件消えたら回帰として落とす (#1087)。
    expect(await categoryLinks.count()).toBeGreaterThan(0);

    const firstLink = categoryLinks.first();
    const href = await firstLink.getAttribute("href");
    expect(href).toBeTruthy();
    await firstLink.click();
    await page.waitForURL(`**${href}`);

    // アーカイブページ自身のフィルタバーで、いま見ているカテゴリが active になっている。
    await expect(
      page.locator('.filter-bar a.filter-btn[aria-current="page"]')
    ).toHaveAttribute("href", href as string);

    const rows = await page.locator(".posts-list .post-row").count();
    expect(rows).toBeGreaterThan(0);

    // URL 単体で共有・再訪しても同じ一覧が出る (#648 の受け入れ条件)。
    await page.goto(href as string);
    const rowsAfterReload = await page.locator(".posts-list .post-row").count();
    expect(rowsAfterReload).toBe(rows);
  });
});

test.describe("#588 astro:page-load 経由の init (ClientRouter swap)", () => {
  test("navigating from another page keeps search working (no double-init)", async ({
    page,
  }) => {
    // トップページ経由でヘッダーのリンクをクリックし ClientRouter の swap を発生させる。
    // #588: astro:after-swap 購読だと即時実行との併発で二重 init していた。
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.locator('.kw-header__nav a[href="/blog"]').click();
    await page.waitForURL("**/blog");

    const input = page.locator(".blog-search__input");
    await expect(input).toBeEnabled();
    await input.fill("読書");
    await expect(page.locator(".blog-search__result").first()).toBeVisible();
    // 二重 init だと検索結果が重複描画されるため、件数で単発 init を確認する。
    const count = await page.locator(".blog-search__result").count();
    await page.locator(".blog-search__clear").click();
    await input.fill("読書");
    await expect(page.locator(".blog-search__result").first()).toBeVisible();
    expect(await page.locator(".blog-search__result").count()).toBe(count);
  });
});

test.describe("#341 progressive enhancement (no-JS)", () => {
  test.use({ javaScriptEnabled: false });

  test("search box hidden and post list intact without JS", async ({
    page,
  }) => {
    await page.goto("/blog");
    await expect(page.locator("[data-blog-search]")).toBeHidden();
    await expect(page.locator("#posts-list")).toBeVisible();
    const rows = await page.locator("#posts-list .post-row").count();
    expect(rows).toBeGreaterThan(0);
  });
});
