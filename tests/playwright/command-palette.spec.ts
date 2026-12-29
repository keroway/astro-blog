/**
 * #689 回帰テスト: コマンドパレット (⌘K / Ctrl+K) の全文検索。
 *
 * - 正常系: Pagefind が読み込める環境では既知の記事語で検索結果が出る。
 * - 異常系: Pagefind の読み込み・検索に失敗した場合、結果を無通知で固定ナビ候補に
 *   縮退させず、「検索を利用できません」等の状態を利用者に示す (#689)。
 */

import { expect, test } from "@playwright/test";

test.describe("#689 command palette search", () => {
  test("opens with ⌘K/Ctrl+K and finds a known article via Pagefind", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.keyboard.press("Control+k");
    const palette = page.locator("#command-palette");
    await expect(palette).toBeVisible();

    const input = page.locator("#command-palette-input");
    await expect(input).toBeFocused();
    await input.fill("読書");

    await expect(page.locator("#command-palette-status")).toBeHidden();
    await expect(
      page.locator("#command-palette-results .command-palette__item")
    ).not.toHaveCount(0);
  });

  test("shows an unavailable status when Pagefind fails to load", async ({
    page,
  }) => {
    await page.route("**/pagefind/**", (route) => route.abort());

    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.keyboard.press("Control+k");
    const input = page.locator("#command-palette-input");
    await expect(input).toBeFocused();
    await input.fill("Blog");

    const status = page.locator("#command-palette-status");
    await expect(status).toBeVisible();
    await expect(status).toContainText("検索を利用できません");

    // 固定ナビ候補自体は維持される (全文検索結果ではないことは status 側で区別)。
    await expect(
      page.locator("#command-palette-results .command-palette__item")
    ).not.toHaveCount(0);
  });
});

test.describe("#1375 command palette works entries", () => {
  test("navigates to a work page by its title", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Control+k");
    const input = page.locator("#command-palette-input");
    await expect(input).toBeFocused();
    await input.fill("なぜの先へ");

    const link = page.locator(
      '#command-palette-results a[href="/works/naze-no-saki/"]'
    );
    await expect(link).toContainText("なぜの先へ");
    await link.click();
    await expect(page).toHaveURL(/\/works\/naze-no-saki\/?$/);
    await expect(page.locator("#command-palette")).toBeHidden();
  });
});

test.describe("#1234 command palette Enter key", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Control+k");
    await expect(page.locator("#command-palette-input")).toBeFocused();
  });

  test("opens the first candidate", async ({ page }) => {
    const input = page.locator("#command-palette-input");
    await input.fill("blog");
    await expect(
      page.locator("#command-palette-results a").first()
    ).toHaveAttribute("href", "/blog/");

    await input.press("Enter");
    await expect(page).toHaveURL(/\/blog\/?$/);
    await expect(page.locator("#command-palette")).toBeHidden();
  });

  test("does not navigate on the Enter that confirms IME composition", async ({
    page,
  }) => {
    const input = page.locator("#command-palette-input");
    await input.fill("blog");
    await expect(
      page.locator("#command-palette-results a").first()
    ).toHaveAttribute("href", "/blog/");

    const prevented = await input.evaluate((el) => {
      const event = new KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prevented).toBe(false);
    await expect(page.locator("#command-palette")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("#1078 command palette in a short landscape viewport", () => {
  test("keeps the input visible and lets the last item be reached by scrolling", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 667, height: 320 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.keyboard.press("Control+k");
    await expect(page.locator("#command-palette")).toBeVisible();

    const dialog = page.locator(".command-palette__dialog");
    const box = await dialog.boundingBox();
    expect(
      (box?.y ?? Number.POSITIVE_INFINITY) + (box?.height ?? 0)
    ).toBeLessThanOrEqual(320);

    const input = page.locator("#command-palette-input");
    await expect(input).toBeInViewport();

    const last = page.locator("#command-palette-results a").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await last.focus();
    await expect(last).toBeInViewport();
    await expect(input).toBeInViewport();
  });
});

test.describe("#740 command palette shortcut after client-side navigation", () => {
  test("Ctrl+K opens the palette after multiple client-side navigations", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const palette = page.locator("#command-palette");

    // astro:page-load を複数回発火させ、window の keydown リスナーが
    // 再登録ごとに積み上がらないことを確認する (#740)。
    // networkidle だけでは遷移完了 (swap 後の astro:page-load) を保証できず、
    // Firefox でキー操作が swap と競合する (#891)。リスナーをクリック前に登録し、
    // 期待 URL と page-load の両方を確認してから次の操作へ進む。
    for (const href of ["/works", "/blog", "/about"]) {
      const pageLoaded = page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            document.addEventListener("astro:page-load", () => resolve(), {
              once: true,
            })
          )
      );
      await page.locator(`a.kw-header__link[href="${href}"]`).click();
      await pageLoaded;
      await expect(page).toHaveURL(new RegExp(`${href}/?$`));
      await page.waitForLoadState("networkidle");
    }

    await page.keyboard.press("Control+k");
    await expect(palette).toBeVisible();

    await page.keyboard.press("Control+k");
    await expect(palette).toBeHidden();
  });
});
