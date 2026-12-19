import { describe, expect, it } from "vitest";
import {
  checkBareUrls,
  checkHeroDup,
  firstBodyImage,
  parseHeroArticle,
} from "./hero-dup.ts";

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

  it.each([
    ["後に画像がある", "\n\n![real](/real.png)\n", "/real.png"],
    ["コードのみ", "\n", null],
  ])(
    "本文先頭のインデント付きコードは画像にしない (%s)",
    (_name, rest, expected) => {
      const content = `---\ntitle: Test\n---\n\n    ![code](/code.png)${rest}`;
      expect(firstBodyImage(parseHeroArticle(content).body, "md")).toBe(
        expected
      );
    }
  );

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

  it("コードフェンス内の画像記法を飛ばし、フェンス後の最初の画像で判定する", async () => {
    const body = `\`\`\`md\n![例](/not-a-file.png)\n\`\`\`\n\n![a](${image})`;
    await expect(checkHeroDup("a.mdoc", image, body)).resolves.toMatchObject({
      bodyImagePath: image,
      confirmed: true,
    });
  });
});

describe(".md のインデント付きコード", () => {
  const image = "/src/assets/content/blog/9OnF3a4.jpg";
  const indented = "    ![sample](/example.png)\n    https://example.test/code";
  const body = `説明\n\n${indented}\n\n![a](${image})\nhttps://example.test/article`;

  it("画像の候補にせず、コードの後の画像で確定重複を検出する", async () => {
    await expect(checkHeroDup("a.md", image, body)).resolves.toMatchObject({
      bodyImagePath: image,
      confirmed: true,
    });
  });

  it("裸 URL の候補にせず、本文の URL だけ報告する", () => {
    expect(checkBareUrls("a.md", body)).toEqual([
      { file: "a.md", blockIndex: 3, url: "https://example.test/article" },
    ]);
  });

  it("本文の先頭がインデント付きコードでも URL を拾わない", () => {
    expect(
      checkBareUrls("a.md", `${indented}\n\nhttps://example.test/p`)
    ).toEqual([{ file: "a.md", blockIndex: 2, url: "https://example.test/p" }]);
  });

  it("段落の継続行の字下げはコードにしない", () => {
    expect(firstBodyImage("説明\n    ![a](/a.jpg)", "md")).toBe("/a.jpg");
  });

  it(".mdoc では同じ字下げでも画像として扱う", () => {
    expect(firstBodyImage(`説明\n\n${indented}`, "mdoc")).toBe("/example.png");
  });
});

describe("checkBareUrls", () => {
  const code = "https://example.test/in-code";
  const prose = "https://example.test/in-prose";

  it.each([
    ["チルダのフェンス", `~~~text\n${code}\n~~~`],
    ["バッククォートのフェンス", `\`\`\`\n${code}\n\`\`\``],
    ["リスト内のフェンス", `- 例\n  \`\`\`\n  ${code}\n  \`\`\``],
  ])("%s 内の URL を除き、本文の URL だけ報告する", (_name, fence) => {
    expect(checkBareUrls("a.mdoc", `${fence}\n\n${prose}`)).toEqual([
      { file: "a.mdoc", blockIndex: 2, url: prose },
    ]);
  });

  it("フェンス内の空行は従来どおりブロックの区切りに数える", () => {
    const body = `~~~\n${code}\n\n${code}\n~~~\n\n${prose}`;
    expect(checkBareUrls("a.mdoc", body)).toEqual([
      { file: "a.mdoc", blockIndex: 3, url: prose },
    ]);
  });

  it.each([
    ["半角スペース", " "],
    ["タブ", "\t"],
  ])("%sだけの行も区切りとし、4ブロック目は対象外にする", (_name, blank) => {
    const sep = `\n${blank}\n`;
    const third = ["one", "two", prose].join(sep);
    expect(checkBareUrls("a.mdoc", third)).toEqual([
      { file: "a.mdoc", blockIndex: 3, url: prose },
    ]);
    const fourth = ["one", "two", "three", prose].join(sep);
    expect(checkBareUrls("a.mdoc", fourth)).toEqual([]);
  });

  it("フェンス内の空白だけの行も空行と同じく区切りに数える", () => {
    const body = `~~~\n${code}\n \t\n${code}\n~~~\n\n${prose}`;
    expect(checkBareUrls("a.mdoc", body)).toEqual([
      { file: "a.mdoc", blockIndex: 3, url: prose },
    ]);
  });

  it("フェンス直後の行の URL は報告する", () => {
    expect(checkBareUrls("a.mdoc", `\`\`\`\nx\n\`\`\`\n${prose}`)).toEqual([
      { file: "a.mdoc", blockIndex: 1, url: prose },
    ]);
  });
});

describe("firstBodyImage", () => {
  it.each([
    ["チルダのフェンス", "~~~\n![x](/x.png)\n~~~\n\n![a](/a.jpg)"],
    ["引用内のフェンス", "> ```\n> ![x](/x.png)\n> ```\n\n![a](/a.jpg)"],
    ["インラインコード", "`![x](/x.png)` の説明\n\n![a](/a.jpg)"],
    ["タイトル付き画像", '![a](/a.jpg "title")'],
    ["冒頭の水平線", "---\n\n![a](/a.jpg)\n\n---\n\n![x](/x.png)"],
  ])("%s があっても表示される1枚目を返す", (_name, body) => {
    expect(firstBodyImage(body)).toBe("/a.jpg");
  });

  it("日本語のファイル名はエンコードせずに返す", () => {
    expect(firstBodyImage("![a](/写真.jpg)")).toBe("/写真.jpg");
  });

  it("画像がフェンス内にしか無ければ null", () => {
    expect(firstBodyImage("```\n![x](/x.png)\n```")).toBeNull();
  });
});
