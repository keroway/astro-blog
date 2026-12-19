import { describe, expect, it } from "vitest";
import { extractBody } from "./extract-body.ts";
import { parseTitleDescription } from "./parse-title-description.ts";
import { replaceDescription } from "./replace-description.ts";

const doc = '---\ntitle: Test\ndescription: ""\n---\n\n本文です\n';

describe("先頭に空行のある frontmatter の概要補完", () => {
  it.each([
    ["\n", "空行 1 行"],
    ["\n\n", "空行 2 行"],
    ["  \r\n", "空白だけの CRLF 行"],
    ["﻿\n", "BOM と空行"],
  ])("%j (%s) でも対象選定・本文抽出・置換が揃う", (prefix) => {
    const content = `${prefix}${doc}`;
    expect(parseTitleDescription(content)).toEqual({
      title: "Test",
      description: "",
    });
    expect(extractBody(content)).toBe("本文です");
    expect(replaceDescription(content, "概要です")).toBe(
      content.replace('description: ""', 'description: "概要です"')
    );
  });

  it.each(["\n", "\r\n"])(
    "空の frontmatter に続く本文は更新対象にしない (改行 %j)",
    (nl) => {
      const content = ["---", "---", 'description: ""', "---", "Body"].join(nl);
      expect.soft(parseTitleDescription(content)).toEqual({});
      expect
        .soft(extractBody(content))
        .toBe(['description: ""', "---", "Body"].join(nl));
      expect.soft(() => replaceDescription(content, "changed")).toThrow();
    }
  );

  it("本文の後ろにある区切りは frontmatter とみなさない", () => {
    const content = '\n本文\n\n---\ndescription: ""\n---\n';
    expect(parseTitleDescription(content)).toEqual({});
    expect(extractBody(content)).toBe(content.trim());
    expect(() => replaceDescription(content, "x")).toThrow();
  });
});
