import { expect, type Page, test } from "@playwright/test";

const POST = "/blog/beautifulsoup4-2/";

const edges = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return { top, bottom };
  });

// project の既定幅に加え、ヘッダーの padding が切り替わる幅も検査する。
const WIDTHS = [1280, 768, 600, 375];

for (const width of WIDTHS) {
  test.describe(`sticky header at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("#1351 reading progress stays below the header", async ({ page }) => {
      await page.goto(POST);
      await page.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight / 2)
      );
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThan(200);

      const header = await edges(page, ".kw-header");
      const bar = await edges(page, ".reading-progress");
      expect(header.top).toBe(0);
      expect(bar.top).toBeGreaterThanOrEqual(header.bottom);
      // 離れすぎず、ヘッダーの直下に付くこと。
      expect(bar.top - header.bottom).toBeLessThanOrEqual(1);
    });

    test("#1352 TOC jump leaves the heading below the header", async ({
      page,
    }) => {
      await page.goto(POST);
      // 本文上部 (狭い幅) とサイドバー (広い幅) のうち、表示中の目次を使う。
      const mobileSummary = page.locator(".toc-mobile summary");
      if (await mobileSummary.isVisible()) {
        const open = await page
          .locator(".toc-mobile details")
          .evaluate((el) => (el as HTMLDetailsElement).open);
        if (!open) await mobileSummary.click();
      }
      const link = page.locator(".toc__link:visible").nth(1);
      const id = decodeURIComponent(
        ((await link.getAttribute("href")) ?? "").slice(1)
      );
      await link.click();
      const heading = page.locator(`[id="${id}"]`);
      await expect(heading).toBeInViewport();

      const headingTop = await heading.evaluate(
        (el) => el.getBoundingClientRect().top
      );
      const bar = await edges(page, ".reading-progress");
      const header = await edges(page, ".kw-header");
      expect(headingTop).toBeGreaterThanOrEqual(header.bottom);
      expect(headingTop).toBeGreaterThanOrEqual(bar.bottom);
    });
  });
}
