import { expect, test } from "@playwright/test";

test("コードブロックの Copy ボタンは上端から 8px に置かれる", async ({
  page,
}) => {
  await page.goto("/blog/python-docx/");

  const block = page.locator(".code-block").first();
  await expect(block.locator(".code-block__copy")).toBeAttached();

  // 本文の隣接要素向け余白がボタンに当たると、この値が 8px より大きくなる (#1385)
  const offset = await block.evaluate((el) => {
    const button = el.querySelector(".code-block__copy") as HTMLElement;
    return button.getBoundingClientRect().top - el.getBoundingClientRect().top;
  });
  expect(offset).toBeCloseTo(8, 0);
});
