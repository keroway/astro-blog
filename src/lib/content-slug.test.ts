import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { extractFrontmatterYaml } from "../../scripts/lib/extract-body";
import { listContentFiles } from "../../scripts/lib/list-content-files";
import {
  type ContentCollection,
  findPublishedSlugViolations,
  findSlugCollisions,
  findSlugViolations,
  publishedSlugId,
} from "./content-slug";

describe("findSlugViolations", () => {
  it.each([
    "My-Article.mdoc",
    "技術メモ.md",
    "hello world.mdoc",
    "code.org.mdoc",
    "snake_case.mdoc",
    "-leading.mdoc",
    "trailing-.mdoc",
    "nested/post.mdoc",
  ])("%s は blog / works とも違反", (file) => {
    expect(findSlugViolations([file], "blog")).toEqual([file]);
    expect(findSlugViolations([file], "works")).toEqual([file]);
  });

  it.each(["tags.mdoc", "2.md", "2026.mdoc"])(
    "予約 slug の %s は blog だけ違反",
    (file) => {
      expect(findSlugViolations([file], "blog")).toEqual([file]);
      expect(findSlugViolations([file], "works")).toEqual([]);
    }
  );

  it("規則に合うファイル名は違反にしない", () => {
    expect(
      findSlugViolations(["a.md", "tags-2.mdoc", "2026-review.mdoc"], "blog")
    ).toEqual([]);
  });
});

describe("publishedSlugId", () => {
  it.each<[string, ContentCollection]>([
    ["技術メモ.md", "blog"],
    ["tags.mdoc", "blog"],
    ["My-App.mdoc", "works"],
  ])("公開対象の %s (%s) は拒否する", (file, collection) => {
    expect(() => publishedSlugId(file, collection, {})).toThrow(file);
  });

  it("blog の下書きは規則違反でも通す", () => {
    expect(publishedSlugId("技術メモ.md", "blog", { draft: true })).toBe(
      "技術メモ"
    );
  });

  it("works には下書きがないので draft を指定しても拒否する", () => {
    expect(() =>
      publishedSlugId("My-App.mdoc", "works", { draft: true })
    ).toThrow("My-App.mdoc");
  });

  it("規則に合うファイル名は拡張子を除いた ID を返す", () => {
    expect(publishedSlugId("my-post.mdoc", "blog", { draft: false })).toBe(
      "my-post"
    );
  });
});

describe("findPublishedSlugViolations", () => {
  const entries = [
    { file: "技術メモ.md", data: { draft: true } },
    { file: "tags.mdoc", data: { draft: true } },
    { file: "公開.md", data: { draft: false } },
    // 予約記事は draft ではないので公開対象
    { file: "予約.md", data: { pubDate: "2999-01-01" } },
    { file: "My-Post.mdoc", data: { draft: "true" } },
    { file: "my-post.mdoc", data: {} },
  ];

  it("blog は draft が true の記事だけ規則違反を許す", () => {
    expect(findPublishedSlugViolations(entries, "blog")).toEqual([
      "公開.md",
      "予約.md",
      "My-Post.mdoc",
    ]);
  });

  it("works は draft を指定しても違反", () => {
    expect(
      findPublishedSlugViolations(
        [{ file: "My-App.mdoc", data: { draft: true } }],
        "works"
      )
    ).toEqual(["My-App.mdoc"]);
  });
});

describe("findSlugCollisions", () => {
  it("拡張子違いの同名ファイルを両方のパスで返す", () => {
    expect(
      findSlugCollisions(["example.md", "other.mdoc", "example.mdoc"])
    ).toEqual([["example.md", "example.mdoc"]]);
  });

  it("別の slug は衝突にしない", () => {
    expect(findSlugCollisions(["a.md", "b.mdoc", "nested/a.md"])).toEqual([]);
  });
});

describe("src/content のファイル名", () => {
  it.each<ContentCollection>(["blog", "works"])(
    "%s は ADR 0010 の命名規則に合う",
    (collection) => {
      const dir = `src/content/${collection}`;
      const entries = listContentFiles(dir).map((file) => {
        const source = readFileSync(`${dir}/${file}`, "utf8");
        // Astro の YAML 解釈に合わせてマージキー (<<) を展開する
        const yaml = extractFrontmatterYaml(source) ?? "";
        const data = parse(yaml, { merge: true }) ?? {};
        return { file, data };
      });
      expect(entries.length).toBeGreaterThan(0);
      expect(findPublishedSlugViolations(entries, collection)).toEqual([]);
    }
  );

  // コレクションごとに読むので、blog と works の間の同名は許可される。
  it.each<ContentCollection>(["blog", "works"])(
    "%s に同じ記事 ID になるファイルがない",
    (collection) => {
      const files = listContentFiles(`src/content/${collection}`);
      expect(findSlugCollisions(files)).toEqual([]);
    }
  );
});
