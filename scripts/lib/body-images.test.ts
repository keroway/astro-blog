import { describe, expect, it } from "vitest";
import { applyReplacements, matchBodyImages } from "./body-images.ts";

const PATTERN = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;
const IMAGE = "![](/icon-192.png)";

function rewrite(content: string, filePath = "a.mdoc"): string {
  return applyReplacements(
    content,
    matchBodyImages(content, PATTERN, filePath).map((m) => ({
      start: m.index ?? 0,
      end: (m.index ?? 0) + m[0].length,
      text: "![説明](/icon-192.png)",
    }))
  );
}

describe("matchBodyImages / applyReplacements", () => {
  it.each([
    ["バッククォートフェンス", `\`\`\`markdown\n${IMAGE}\n\`\`\``],
    ["チルダフェンス", `~~~markdown\n${IMAGE}\n~~~`],
    ["引用内のフェンス", `> ~~~\n> ${IMAGE}\n> ~~~`],
    ["インラインコード", `例: \`${IMAGE}\``],
    ["frontmatter", `---\ndescription: "${IMAGE}"\n---`],
  ])("%s 内の例は残し、本文の画像だけ置き換える", (_name, code) => {
    expect(rewrite(`${code}\n\n${IMAGE}\n`)).toBe(
      `${code}\n\n![説明](/icon-192.png)\n`
    );
  });

  it("BOM と CRLF があっても位置がずれない", () => {
    const head = `﻿---\r\ntitle: a\r\n---\r\n~~~\r\n${IMAGE}\r\n~~~\r\n`;
    expect(rewrite(`${head}${IMAGE}\r\n`)).toBe(
      `${head}![説明](/icon-192.png)\r\n`
    );
  });

  it.each([
    ["LF", "\n"],
    ["CRLF", "\r\n"],
  ])(
    "BOM と %s の記事は frontmatter の画像例を残し、本文だけ置き換える",
    (_name, eol) => {
      const head = `\uFEFF---${eol}description: "${IMAGE}"${eol}---${eol}`;
      for (const filePath of ["a.md", "a.mdoc"]) {
        expect(rewrite(`${head}${IMAGE}${eol}`, filePath)).toBe(
          `${head}![説明](/icon-192.png)${eol}`
        );
      }
    }
  );

  it(".md のインデントコードは対象にしない", () => {
    const content = `本文\n\n    ${IMAGE}\n`;
    expect(matchBodyImages(content, PATTERN, "a.md")).toHaveLength(0);
  });

  it.each([1, 3])("`!` の前のバックスラッシュが %i 個なら残す", (count) => {
    const example = `${"\\".repeat(count)}${IMAGE}`;
    expect(rewrite(`${example}\n`)).toBe(`${example}\n`);
  });

  it.each([0, 2])(
    "`!` の前のバックスラッシュが %i 個なら置き換える",
    (count) => {
      const head = "\\".repeat(count);
      expect(rewrite(`${head}${IMAGE}\n`)).toBe(
        `${head}![説明](/icon-192.png)\n`
      );
    }
  );

  it("エスケープした記法の内側から始まる画像は置き換える", () => {
    expect(rewrite(`\\![例 ${IMAGE}`)).toBe("\\![例 ![説明](/icon-192.png)");
  });

  it("同じ行の複数の画像をすべて置き換える", () => {
    expect(rewrite(`${IMAGE} ${IMAGE}`)).toBe(
      "![説明](/icon-192.png) ![説明](/icon-192.png)"
    );
  });
});
