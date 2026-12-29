import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { collectFiles, readDescriptionLength } from "./lint-description-length";

describe("collectFiles", () => {
  it("ドットで始まるファイルとディレクトリは列挙しない", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lint-desc-collect-"));
    fs.mkdirSync(path.join(dir, ".hidden"));
    fs.writeFileSync(path.join(dir, "post.md"), "");
    fs.writeFileSync(path.join(dir, ".draft.md"), "");
    fs.writeFileSync(path.join(dir, ".hidden", "inner.mdoc"), "");
    expect(collectFiles(dir)).toEqual([path.join(dir, "post.md")]);
  });
});

function writeTempFile(content: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lint-description-"));
  const filePath = path.join(dir, "sample.mdoc");
  fs.writeFileSync(filePath, content);
  return filePath;
}

describe("readDescriptionLength", () => {
  it("120文字以内の description は長さを返す", () => {
    const filePath = writeTempFile(
      '---\ntitle: "sample"\ndescription: "短い説明文"\n---\n本文'
    );
    expect(readDescriptionLength(filePath)).toBe(5);
  });

  it("120文字を超える description の長さを検出する", () => {
    const longDescription = "あ".repeat(125);
    const filePath = writeTempFile(
      `---\ntitle: "sample"\ndescription: "${longDescription}"\n---\n本文`
    );
    expect(readDescriptionLength(filePath)).toBe(125);
  });

  it.each([
    ["空行1行", "\n"],
    ["空行2行", "\n\n"],
    ["CRLF の空行", "\r\n"],
    ["BOM と空行", "﻿\n"],
  ])("開始区切りの前に%sがあっても上限超過を検出する", (_name, prefix) => {
    const filePath = writeTempFile(
      `${prefix}---\ntitle: "sample"\ndescription: "${"a".repeat(121)}"\n---\n本文`
    );
    expect(readDescriptionLength(filePath)).toBe(121);
  });

  it("開始区切りの後ろに空白があっても上限超過を検出する", () => {
    const filePath = writeTempFile(
      `\n--- \t\ntitle: "sample"\ndescription: "${"a".repeat(121)}"\n---\n本文`
    );
    expect(readDescriptionLength(filePath)).toBe(121);
  });

  it("空の frontmatter の後ろの本文を YAML として読まず null を返す", () => {
    const filePath = writeTempFile(
      `---\n---\ndescription: ${"a".repeat(121)}\n---\n`
    );
    expect(readDescriptionLength(filePath)).toBeNull();
  });

  it("frontmatter が無いファイルは null を返す", () => {
    const filePath = writeTempFile("本文のみ");
    expect(readDescriptionLength(filePath)).toBeNull();
  });

  it.each([120, 121])(
    "YAML マージで継承した%i文字の description を数える",
    (length) => {
      const filePath = writeTempFile(
        `---\nbase: &base\n  description: "${"あ".repeat(length)}"\n<<: *base\n---\n本文`
      );
      expect(readDescriptionLength(filePath)).toBe(length);
    }
  );

  it("YAML マージより直下の description を優先する", () => {
    const filePath = writeTempFile(
      `---\nbase: &base\n  description: "${"あ".repeat(121)}"\n<<: *base\ndescription: "短い説明文"\n---\n本文`
    );
    expect(readDescriptionLength(filePath)).toBe(5);
  });

  it("description フィールドが無い場合は null を返す", () => {
    const filePath = writeTempFile('---\ntitle: "sample"\n---\n本文');
    expect(readDescriptionLength(filePath)).toBeNull();
  });
});
