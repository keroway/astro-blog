import { describe, expect, it } from "vitest";
import { listContentFiles } from "../../scripts/lib/list-content-files";
import {
  type ContentCollection,
  findSlugCollisions,
  findSlugViolations,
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
      const files = listContentFiles(`src/content/${collection}`);
      expect(files.length).toBeGreaterThan(0);
      expect(findSlugViolations(files, collection)).toEqual([]);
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
