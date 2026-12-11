/**
 * #1239 回帰テスト: LinkCard の説明文がアクセシブルネームに含まれる。
 * aria-label はリンク内テキストを置き換えるため、説明文だけに書いた注意が
 * スクリーンリーダー利用者に伝わらなくなる。
 */

import { expect, test } from "@playwright/test";

const CASES = [
  {
    post: "/blog/tech-ebooks-domestic",
    description:
      "元のサイトは閉鎖されているため、保存ページへリンクしています。",
  },
  {
    post: "/blog/laser-distance-module-vl53l0x",
    description:
      "現在は到達できないため、2018年1月時点の保存ページへリンクしています。",
  },
];

test.describe("#1239 link card accessible name", () => {
  for (const { post, description } of CASES) {
    test(`${post} includes description and external hint`, async ({ page }) => {
      await page.goto(post);
      const card = page
        .locator("a.kw-link-card")
        .filter({ hasText: description });
      await expect(card).toHaveAccessibleName(/^外部リンク:/);
      await expect(card).toHaveAccessibleName(new RegExp(description));
    });
  }
});
