import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { mdocFromFile, mdocToFile, splitFrontmatter } from "./mdoc-format";

// @astrojs/internal-helpers/frontmatter (Markdoc 統合が使う) の extractFrontmatter と同じ正規表現。
// 直接依存ではないので import できず、解釈を揃えるためここに写している
const astroFrontmatterRE =
  /(?:^﻿?|^\s*\n)(?:---|\+\+\+)([\s\S]*?\n)(?:---|\+\+\+)/;
const parseFrontmatter = (code: string) => ({
  frontmatter: parse(astroFrontmatterRE.exec(code)?.[1] ?? "") as Record<
    string,
    string
  >,
});

const lf =
  "---\ntitle: Example\ndescription: Description\npubDate: 2026-01-01\n---\n\nBody\n";
const crlf = lf.replace(/\n/g, "\r\n");
const expected = {
  title: "Example",
  description: "Description",
  pubDate: "2026-01-01",
};

describe("mdocFromFile", () => {
  it.each([
    ["LF", lf],
    ["CRLF", crlf],
    ["BOM + LF", `﻿${lf}`],
    ["BOM + CRLF", `﻿${crlf}`],
  ])("%s の frontmatter と本文を分離する", (_name, input) => {
    const result = mdocFromFile(input);

    expect(result).toMatchObject(expected);
    expect(result.body.trim()).toBe("Body");
  });

  it.each([
    ["LF の空行", `\n${lf}`],
    ["CRLF の空行", `\r\n${crlf}`],
    ["空白だけの行と空行", `  \n\n${lf}`],
    ["BOM + 空行", `﻿\n${lf}`],
  ])("開始区切りの前の %s を許し、往復でも保つ", (_name, input) => {
    const result = mdocFromFile(input);
    const once = mdocToFile(result);

    expect(result).toMatchObject(expected);
    expect(result.body.trim()).toBe("Body");
    expect(parseFrontmatter(once).frontmatter).toMatchObject(expected);
    expect(mdocFromFile(once)).toMatchObject(expected);
    expect(mdocFromFile(once).body).toBe(result.body);
  });

  it.each([
    ["半角スペース + LF", lf.replace("---\n", "--- \n")],
    ["タブ + LF", lf.replace("---\n", "---\t\n")],
    ["半角スペース + CRLF", crlf.replace("---\r\n", "--- \r\n")],
    ["空行の後の半角スペースとタブ", `\n${lf.replace("---\n", "--- \t\n")}`],
  ])("開始区切りの末尾の %s を許し、往復でも保つ", (_name, input) => {
    const result = mdocFromFile(input);
    const once = mdocToFile(result);

    expect(parseFrontmatter(input).frontmatter).toMatchObject(expected);
    expect(result).toMatchObject(expected);
    expect(result.body.trim()).toBe("Body");
    expect(parseFrontmatter(once).frontmatter).toMatchObject(expected);
    expect(mdocFromFile(once)).toMatchObject(expected);
    expect(mdocFromFile(once).body).toBe(result.body);
  });

  it("frontmatter が無ければ全体を本文にする", () => {
    expect(splitFrontmatter("Body\r\n")).toEqual({
      frontmatter: {},
      body: "Body\r\n",
    });
  });

  it("終了区切りが無ければ全体を本文にする", () => {
    const input = "---\r\ntitle: x\r\n";

    expect(splitFrontmatter(input)).toEqual({ frontmatter: {}, body: input });
  });

  it("空の frontmatter を扱う", () => {
    expect(splitFrontmatter("---\n---\nBody")).toEqual({
      frontmatter: {},
      body: "Body",
    });
  });
});

describe("mdocToFile", () => {
  it("CRLF 入力の round trip で frontmatter が重複しない", () => {
    const out = mdocToFile(mdocFromFile(crlf));

    expect(out.match(/^---$/gm)).toHaveLength(2);
    expect(mdocFromFile(out)).toMatchObject(expected);
  });

  it.each([
    ["LF", lf],
    ["CRLF", crlf],
    ["BOM + LF", `﻿${lf}`],
    ["BOM + CRLF", `﻿${crlf}`],
  ])("%s の無編集往復で本文と出力が安定する", (_name, input) => {
    const once = mdocToFile(mdocFromFile(input));
    const twice = mdocToFile(mdocFromFile(once));
    const thrice = mdocToFile(mdocFromFile(twice));

    expect(twice).toBe(once);
    expect(thrice).toBe(once);
    expect(mdocFromFile(once).body).toBe(mdocFromFile(input).body);
  });

  it.each([1, 2, 3])(
    "frontmatter 末尾の複数行フィールドの末尾改行 %i 個を往復で保つ",
    (count) => {
      const description = `one\ntwo${"\n".repeat(count)}`;
      const data = { title: "x", description, body: "Body\n" };
      const once = mdocToFile(data);

      expect(mdocFromFile(once)).toEqual(data);
      expect(mdocToFile(mdocFromFile(once))).toBe(once);
    }
  );

  it.each([1, 2, 3])(
    "末尾改行 %i 個の複数行概要を Astro と同じ文字数で読む (上限ちょうど)",
    (count) => {
      const description = `${"あ".repeat(120 - 2 - count)}\nい${"\n".repeat(count)}`;
      const file = mdocToFile({ title: "t", description, body: "B" });

      expect(description).toHaveLength(120);
      expect(splitFrontmatter(file).frontmatter.description).toHaveLength(120);
      expect(parseFrontmatter(file).frontmatter.description).toHaveLength(120);
    }
  );

  it("本文先頭の意図した空行とインデントを保持する", () => {
    const input = "---\ntitle: x\n---\n\n\n    code\n";
    const once = mdocToFile(mdocFromFile(input));

    expect(mdocFromFile(input).body).toBe("\n    code\n");
    expect(mdocToFile(mdocFromFile(once))).toBe(once);
  });
});
