import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { MAX_DESCRIPTION_LENGTH } from "./lint-description-length";
import {
  formatSuggestionYaml,
  isValidSuggestedDescription,
  parseFrontmatter,
  SCHEMA,
  suggestionError,
} from "./suggest-frontmatter";

describe("suggest-frontmatter parseFrontmatter tags", () => {
  it("ブロック形式のタグを読む", () => {
    const fm = parseFrontmatter(
      "---\ntitle: T\ntags:\n  - Rust\n  - Web\n---\n本文"
    );
    expect(fm.tags).toEqual(["Rust", "Web"]);
  });

  it("角括弧形式のタグを読む", () => {
    const fm = parseFrontmatter(
      '---\ntitle: T\ntags: ["読書", プログラミング]\n---\n'
    );
    expect(fm.tags).toEqual(["読書", "プログラミング"]);
  });

  it.each(["\n", "\r\n", "﻿\n", "  \n\n"])(
    "開始区切りの前に %j があっても既存値が変わらない",
    (prefix) => {
      const source =
        "---\ntitle: T\ndescription: D\ncategory: dev\ntags: [Astro]\npubDate: 2024-01-01\n---\n本文";
      const expected = parseFrontmatter(source);
      expect(expected.description).toBe("D");
      expect(parseFrontmatter(prefix + source)).toEqual(expected);
    }
  );

  it("タグ未設定なら tags は undefined", () => {
    const fm = parseFrontmatter("---\ntitle: T\ncategory: dev\n---\n");
    expect(fm.tags).toBeUndefined();
    expect(fm.category).toBe("dev");
  });
});

describe("suggest-frontmatter description 制約", () => {
  it("スキーマの maxLength が記事スキーマの上限と一致する", () => {
    expect(SCHEMA.properties.description.maxLength).toBe(
      MAX_DESCRIPTION_LENGTH
    );
  });

  it("120文字を受理し121文字を拒否する", () => {
    expect(isValidSuggestedDescription("あ".repeat(120))).toBe(true);
    expect(isValidSuggestedDescription("あ".repeat(121))).toBe(false);
  });

  it("50文字を受理し49文字を拒否する", () => {
    expect(isValidSuggestedDescription("あ".repeat(50))).toBe(true);
    expect(isValidSuggestedDescription("あ".repeat(49))).toBe(false);
  });
});

describe("suggest-frontmatter タグ制約", () => {
  const description = "あ".repeat(60);

  it.each(["CI/CD", "..", " "])("タグ %j を値と理由つきで拒否する", (tag) => {
    const error = suggestionError({
      description,
      tags: ["Astro", "Web", tag],
    });
    expect(error).toContain(JSON.stringify(tag));
    expect(error).toContain("タグ別一覧の URL にならない");
  });

  it("有効なタグだけなら受理する", () => {
    expect(
      suggestionError({ description, tags: ["Astro", "CI・CD"] })
    ).toBeUndefined();
  });
});

describe("suggest-frontmatter formatSuggestionYaml", () => {
  it("引用符・バックスラッシュ・改行を含む値を再パースして元の値に戻せる", () => {
    const input = {
      description: '設定名 "strict" とパス C:\\tools の扱い\n次の行',
      tags: ["C:\\tools", '設定"名', "plain"],
      category: "dev",
    };
    expect(parse(formatSuggestionYaml(input))).toEqual(input);
  });
});

describe("suggest-frontmatter CLI 起動経路", () => {
  const run = (...args: string[]) =>
    spawnSync(
      process.execPath,
      ["--experimental-strip-types", "scripts/suggest-frontmatter.ts", ...args],
      { encoding: "utf8" }
    );

  it("引数なしで module 解決に失敗せず Usage を表示する", () => {
    const r = run();
    expect(r.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
    expect(r.stderr).toContain("Usage:");
    expect(r.status).toBe(1);
  });

  it("存在しない記事ではファイル未検出を報告する", () => {
    const r = run("src/content/blog/__no-such-article__.mdoc");
    expect(r.stderr).toContain("ファイルが見つかりません");
    expect(r.status).toBe(1);
  });
});
