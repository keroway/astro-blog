import { describe, expect, it } from "vitest";
import { assess, parseFrontmatter } from "./audit-blog";

const doc = (fm: string) => `---\n${fm}\n---\n本文\n`;

describe("parseFrontmatter", () => {
  it("行末コメント付きの draft: true を下書きと読み、アーカイブに分類する", () => {
    const fm = parseFrontmatter(
      doc("title: Example\npubDate: 2026-12-01\ndraft: true # WIP")
    );
    expect(fm.draft).toBe(true);
    expect(assess(fm)).toBe("アーカイブ（draft）");
  });

  it("クォート付きの値と行末コメントを正しく読む", () => {
    const fm = parseFrontmatter(
      doc('title: "Example" # note\ncategory: tech\npubDate: 2026-12-01')
    );
    expect(fm.title).toBe("Example");
    expect(fm.category).toBe("tech");
    expect(fm.pubDate).toBe("2026-12-01");
  });

  it("draft が無ければ公開維持", () => {
    const fm = parseFrontmatter(doc("title: x\npubDate: 2026-12-01"));
    expect(fm.draft).toBe(false);
    expect(assess(fm)).toBe("公開維持");
  });

  it("frontmatter が無ければ空を返す", () => {
    expect(parseFrontmatter("本文のみ")).toEqual({});
  });
});
