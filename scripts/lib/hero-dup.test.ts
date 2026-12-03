import { describe, expect, it } from "vitest";
import { checkHeroDup, parseHeroArticle } from "./hero-dup.ts";

const article =
  '---\ntitle: t\nheroImage: "/hero.jpg"\n---\n\n![a](/a.jpg)\n\n次の段落\n';

describe("parseHeroArticle", () => {
  it.each([
    ["空行なし", article],
    ["先頭に空行", `\n${article}`],
    ["BOM の後に空行", `﻿\n${article}`],
    ["CRLF で先頭に空行", `\n${article}`.replace(/\n/g, "\r\n")],
  ])("%s でも heroImage と本文を分離する", (_name, content) => {
    expect(parseHeroArticle(content)).toEqual({
      heroImage: "/hero.jpg",
      body: "![a](/a.jpg)\n\n次の段落",
    });
  });

  it.each([
    ["二重引用符", '"/hero.jpg" # comment'],
    ["単一引用符", "'/hero.jpg' # comment"],
    ["引用符なし", "/hero.jpg # comment"],
  ])("%s の値の後ろに行末コメントがあっても読める", (_name, value) => {
    const content = `---\nheroImage: ${value}\n---\n本文\n`;
    expect(parseHeroArticle(content).heroImage).toBe("/hero.jpg");
  });

  it("frontmatter が無ければ heroImage は null", () => {
    expect(parseHeroArticle("本文\n")).toEqual({
      heroImage: null,
      body: "本文",
    });
  });
});

describe("checkHeroDup", () => {
  const image = "/src/assets/content/blog/9OnF3a4.jpg";

  it("同じファイルを参照していれば確定重複にする", async () => {
    await expect(
      checkHeroDup("a.mdoc", image, `![a](${image})`)
    ).resolves.toMatchObject({ file: "a.mdoc", confirmed: true });
  });
});
