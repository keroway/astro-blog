import { describe, expect, it } from "vitest";
import { replaceDescription } from "./replace-description";

describe("replaceDescription", () => {
  it.each([
    ['description: ""', "二重引用符の空文字"],
    ["description: ''", "単引用符の空文字"],
  ])("%s (%s) を生成結果で更新する", (line) => {
    const content = `---\ntitle: Test\n${line}\n---\n本文\n`;
    expect(replaceDescription(content, "概要です")).toBe(
      '---\ntitle: Test\ndescription: "概要です"\n---\n本文\n'
    );
  });

  it.each([
    ['description: "" # todo', "二重引用符 + 行末コメント"],
    ["description: ''   # todo", "単引用符 + 行末コメント"],
  ])("%s (%s) を生成結果で更新しコメントも除く", (line) => {
    const content = `---\ntitle: Test\n${line}\n---\n本文\n`;
    expect(replaceDescription(content, "概要です")).toBe(
      '---\ntitle: Test\ndescription: "概要です"\n---\n本文\n'
    );
  });

  it("description 内の $ を置換パターンとして解釈しない", () => {
    const content = "---\ndescription: ''\n---\n";
    expect(replaceDescription(content, "価格は$&です")).toBe(
      '---\ndescription: "価格は$&です"\n---\n'
    );
  });

  it("本文中の description 行は書き換えない", () => {
    const content =
      '---\ntitle: Test\ndescription: ""\n---\n```yaml\ndescription: "sample"\n```\n';
    expect(replaceDescription(content, "概要です")).toBe(
      '---\ntitle: Test\ndescription: "概要です"\n---\n```yaml\ndescription: "sample"\n```\n'
    );
  });

  it("空のブロック形式 description は本文に触れずエラーにする", () => {
    const content =
      '---\ntitle: Test\ndescription: |-\n---\n```yaml\ndescription: "sample"\n```\n';
    expect(() => replaceDescription(content, "x")).toThrow();
  });

  it("先頭 BOM 付きでも置換し、BOM を保持して本文の description 行に触れない", () => {
    const content =
      '﻿---\ntitle: Test\ndescription: ""\n---\n```yaml\ndescription: "sample"\n```\n';
    expect(replaceDescription(content, "概要です")).toBe(
      '﻿---\ntitle: Test\ndescription: "概要です"\n---\n```yaml\ndescription: "sample"\n```\n'
    );
  });

  it.each([
    ["---   ", "空白付き終了区切り"],
    ["---\t", "タブ付き終了区切り"],
  ])("%j (%s) でも置換し、区切り行と本文を保持する", (close) => {
    for (const nl of ["\n", "\r\n"]) {
      const content = `---${nl}title: Test${nl}description: ""${nl}${close}${nl}${nl}Body${nl}`;
      expect(replaceDescription(content, "概要です")).toBe(
        `---${nl}title: Test${nl}description: "概要です"${nl}${close}${nl}${nl}Body${nl}`
      );
    }
  });

  it("末尾空白付き終了区切りでも本文中の description 行は書き換えない", () => {
    const content =
      '---\ndescription: ""\n---  \n```yaml\ndescription: "sample"\n```\n';
    expect(replaceDescription(content, "概要です")).toBe(
      '---\ndescription: "概要です"\n---  \n```yaml\ndescription: "sample"\n```\n'
    );
  });

  it("全キーを2文字インデントした frontmatter の空 description を更新し他を保持する", () => {
    const content =
      '---\n  title: Test\n  description: ""\n  tags: [a]\n---\n本文\n';
    expect(replaceDescription(content, "概要です")).toBe(
      '---\n  title: Test\n  description: "概要です"\n  tags: [a]\n---\n本文\n'
    );
  });

  it("ネストした description は書き換えずエラーにする", () => {
    const content = '---\ntitle: Test\nseo:\n  description: ""\n---\n';
    expect(() => replaceDescription(content, "x")).toThrow();
  });

  it("description 行が無ければエラーにする", () => {
    expect(() => replaceDescription("---\ntitle: Test\n---\n", "x")).toThrow();
  });
});
