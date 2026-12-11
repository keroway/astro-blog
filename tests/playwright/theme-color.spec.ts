import { expect, type Page, test } from "@playwright/test";

// #1240: theme-color は OS 設定ではなく、選ばれたテーマの色になること。
const COLORS = { light: "#F3F1EC", dark: "#0B1B33" } as const;

// media 条件に合う (= ブラウザが適用する) meta の content を返す。
const appliedThemeColor = (page: Page) =>
  page.evaluate(
    () =>
      Array.from(
        document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      ).find((meta) => window.matchMedia(meta.media).matches)?.content
  );

for (const [os, chosen] of [
  ["light", "dark"],
  ["dark", "light"],
] as const) {
  test(`#1240 OS ${os} でも手動で選んだ ${chosen} の theme-color になる`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: os });
    await page.goto("/");
    await expect.poll(() => appliedThemeColor(page)).toBe(COLORS[os]);

    await page.locator("#theme-toggle").click();
    await expect.poll(() => appliedThemeColor(page)).toBe(COLORS[chosen]);

    // クライアント遷移後
    await page.locator('.kw-header__nav a[href="/blog"]').click();
    await expect(page).toHaveURL(/\/blog\/?$/);
    await expect.poll(() => appliedThemeColor(page)).toBe(COLORS[chosen]);

    // 再読み込み後
    await page.reload();
    await expect.poll(() => appliedThemeColor(page)).toBe(COLORS[chosen]);
  });
}
