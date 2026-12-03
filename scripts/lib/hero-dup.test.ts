import { describe, expect, it } from "vitest";
import { parseHeroArticle } from "./hero-dup.ts";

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

  it("frontmatter が無ければ heroImage は null", () => {
    expect(parseHeroArticle("本文\n")).toEqual({
      heroImage: null,
      body: "本文",
    });
  });
});
