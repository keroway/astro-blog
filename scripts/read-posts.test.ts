import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readPosts } from "./read-posts";

const tempDirs: string[] = [];

function postsDir(source: string): string {
  const dir = mkdtempSync(join(tmpdir(), "read-posts-"));
  tempDirs.push(dir);
  writeFileSync(join(dir, "a.md"), source);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("readPosts", () => {
  it("BOM 付きを含む全記事の公開予定を読める", () => {
    const dir = "src/content/blog";
    const files = readdirSync(dir).filter((file) => /\.(md|mdoc)$/.test(file));
    const posts = readPosts(dir);
    expect(posts).toHaveLength(files.length);
    expect(posts.map((post) => post.slug)).toContain("arduino-rgb-led");
  });

  it.each([
    ["通常", "---\npubDate: 2026-01-01\n---\nBody"],
    ["先頭の空行", "\n---\npubDate: 2026-01-01\n---\nBody"],
    ["開始区切り末尾の空白", "---  \npubDate: 2026-01-01\n---\nBody"],
    ["BOM", "\uFEFF---\npubDate: 2026-01-01\n---\nBody"],
  ])("%s でも同じ公開日を読める", (_name, source) => {
    expect(readPosts(postsDir(source))).toEqual([
      { slug: "a", draft: false, pubDate: new Date("2026-01-01") },
    ]);
  });

  it("不正な公開日はエラーにする", () => {
    const dir = postsDir("---\npubDate: invalid\n---\nBody");
    expect(() => readPosts(dir)).toThrow("a.md: pubDate を読めない");
  });
});
