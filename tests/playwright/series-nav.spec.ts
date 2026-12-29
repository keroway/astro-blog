/**
 * #1280 回帰テスト: 連載ナビ (PostSeriesNav) の現在位置と前後リンクを固定する。
 *
 * nerodia は第 1・2 回の公開日が同じなので、同日は ID 昇順という並び順も検査できる。
 * pagefind-index.spec.ts と同じく、ビルド成果物 (`dist/client/`) を直接検査する。
 * 本文中のリンクや通常の前後記事リンクで合格しないよう、`nav.series-nav` 内に限定する。
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { Window } from "happy-dom";

const EXPECTED = [
  { slug: "nerodia-1", count: "1 / 3", links: ["/blog/nerodia-2/"] },
  {
    slug: "nerodia-2",
    count: "2 / 3",
    links: ["/blog/nerodia-1/", "/blog/nerodia-3/"],
  },
  { slug: "nerodia-3", count: "3 / 3", links: ["/blog/nerodia-2/"] },
];

test.describe("#1280 series navigation", () => {
  for (const { slug, count, links } of EXPECTED) {
    test(`${slug} shows ${count} and links only to adjacent parts`, () => {
      const html = readFileSync(
        join(process.cwd(), "dist", "client", "blog", slug, "index.html"),
        "utf8"
      );
      const document = new new Window().DOMParser().parseFromString(
        html,
        "text/html"
      );
      const navs = document.querySelectorAll("nav.series-nav");
      expect(navs.length).toBe(1);
      const nav = navs[0];

      expect(
        nav?.querySelector(".series-nav__count")?.textContent?.trim()
      ).toBe(count);

      const anchors = Array.from(nav?.querySelectorAll("a") ?? []);
      expect(anchors.map((a) => a.getAttribute("href"))).toEqual(links);
      for (const anchor of anchors) {
        // 前後の向きが入れ替わっていないことをラベルで確認する。
        const target = anchor.getAttribute("href") ?? "";
        const label = target < `/blog/${slug}/` ? "前の回:" : "次の回:";
        expect(anchor.textContent).toContain(label);
      }
    });
  }
});
