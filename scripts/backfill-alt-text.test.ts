import { describe, expect, it } from "vitest";
import { collectImageRefs } from "./backfill-alt-text.ts";
import { applyReplacements } from "./lib/body-images.ts";

const ARTICLE = "/virtual/post.mdoc";

describe("collectImageRefs", () => {
  it("対応の取れた丸括弧を含む URL を最後まで拾い、範囲は記法全体にする", () => {
    const content = `前\n![](/images/figure(1).png "題")\n後\n`;
    const [ref] = collectImageRefs(content, ARTICLE);
    expect(ref.src).toBe("/images/figure(1).png");
    expect(ref.title).toBe("題");
    expect(content.slice(ref.start, ref.end)).toBe(
      `![](/images/figure(1).png "題")`
    );
  });

  it("置換しても URL の残りが本文に漏れない", () => {
    const content = `前\n![](/images/figure(1).png)\n後\n`;
    const [ref] = collectImageRefs(content, ARTICLE);
    const out = applyReplacements(content, [
      {
        start: ref.start,
        end: ref.end,
        text: `![説明文のテキスト](${ref.src})`,
      },
    ]);
    expect(out).toBe(`前\n![説明文のテキスト](/images/figure(1).png)\n後\n`);
  });

  it("丸括弧のない URL は従来どおり拾う", () => {
    const [ref] = collectImageRefs(`![](/a.png)`, ARTICLE);
    expect(ref.src).toBe("/a.png");
  });
});
