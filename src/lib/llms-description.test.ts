import Markdoc from "@markdoc/markdoc";
import { type MdastNode, markdownToMdast } from "satteri";
import { describe, expect, it } from "vitest";
import {
  escapeLlmsLinkLabel,
  formatLlmsEntry,
  normalizeLlmsDescription,
} from "./llms-description";

describe("escapeLlmsLinkLabel", () => {
  it("片側だけの角括弧とバックスラッシュをエスケープする", () => {
    expect(escapeLlmsLinkLabel("配列 [ の使い方")).toBe("配列 \\[ の使い方");
    expect(escapeLlmsLinkLabel("配列 ] の可視化")).toBe("配列 \\] の可視化");
    expect(escapeLlmsLinkLabel("型 [T]")).toBe("型 \\[T\\]");
    expect(escapeLlmsLinkLabel("a\\b")).toBe("a\\\\b");
  });

  it("括弧を含まないタイトルはそのまま", () => {
    expect(escapeLlmsLinkLabel("通常のタイトル")).toBe("通常のタイトル");
  });
});

describe("formatLlmsEntry", () => {
  const url = "https://www.keroway.com/blog/x/";

  it("エスケープ済みラベルと概要で 1 行を作る", () => {
    expect(formatLlmsEntry("配列 [ の使い方", url, "説明")).toBe(
      `- [配列 \\[ の使い方](${url}): 説明`
    );
  });

  it("空行を含むタイトルを 1 行に畳む", () => {
    expect(formatLlmsEntry("はじめ\r\n\r\nおわり\n", url, undefined)).toBe(
      `- [はじめ おわり](${url})`
    );
  });

  it.each([
    ["タイトルと概要にまたがる", "` の説明", "例として ` を使う"],
    ["タイトル内で閉じない", "` の説明 `", undefined],
    ["バックスラッシュが直前にある", "\\` の説明", "例として \\` を使う"],
  ])("バッククォートがあってもリンクが残る: %s", (_, title, description) => {
    const ast = Markdoc.parse(formatLlmsEntry(title, url, description));
    const hrefs = [...ast.walk()]
      .filter((node) => node.type === "link")
      .map((node) => node.attributes.href);
    expect(hrefs).toEqual([url]);
    expect([...ast.walk()].some((node) => node.type === "code")).toBe(false);
  });

  it.each([
    ["URL", "URL の例 <https://example.test/>"],
    ["メール", "連絡先 <name@example.test>"],
  ])("山括弧付き %s を含んでもリンクが入れ子にならない", (_, title) => {
    const entry = formatLlmsEntry(title, url, "説明");

    const ast = Markdoc.parse(entry);
    const hrefs = [...ast.walk()]
      .filter((node) => node.type === "link")
      .map((node) => node.attributes.href);
    expect(hrefs).toEqual([url]);

    const links: { url: string; label: string }[] = [];
    const textOf = (node: MdastNode): string =>
      "children" in node
        ? node.children.map(textOf).join("")
        : "value" in node
          ? String(node.value)
          : "";
    const visit = (node: MdastNode) => {
      if (node.type === "link") {
        links.push({ url: node.url, label: textOf(node) });
      }
      if ("children" in node) node.children.forEach(visit);
    };
    visit(markdownToMdast(entry));
    expect(links).toEqual([{ url, label: title }]);
  });

  it("概要が無ければリンクのみ", () => {
    expect(formatLlmsEntry("配列 ] の可視化", url, undefined)).toBe(
      `- [配列 \\] の可視化](${url})`
    );
  });
});

describe("normalizeLlmsDescription", () => {
  it("空行を含む概要を 1 行に畳む", () => {
    expect(normalizeLlmsDescription("1行目\n\n2行目")).toBe("1行目 2行目");
  });

  it("CRLF と前後の空白を正規化する", () => {
    expect(normalizeLlmsDescription("  a\r\nb  ")).toBe("a b");
  });

  it("空・空白のみ・未定義は undefined", () => {
    expect(normalizeLlmsDescription(undefined)).toBeUndefined();
    expect(normalizeLlmsDescription(" \n\n ")).toBeUndefined();
  });
});
