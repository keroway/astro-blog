import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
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
    const files = readdirSync(dir, {
      recursive: true,
      encoding: "utf8",
    }).filter((file) => /\.(md|mdoc)$/.test(file) && !/(^|[\\/])\./.test(file));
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

  it("サブディレクトリの記事を読み、ドット始まりのディレクトリは除く", () => {
    const source = "---\npubDate: 2026-01-01\n---\nBody";
    const dir = postsDir(source);
    for (const sub of ["series", ".hidden"]) {
      mkdirSync(join(dir, sub));
      writeFileSync(join(dir, sub, "foo.md"), source);
    }
    expect(readPosts(dir).map((post) => post.slug)).toEqual([
      "a",
      "series/foo",
    ]);
  });

  it("不正な公開日はエラーにする", () => {
    const dir = postsDir("---\npubDate: invalid\n---\nBody");
    expect(() => readPosts(dir)).toThrow("a.md: pubDate を読めない");
  });

  it.each([
    [
      "継承した値を読む",
      "base: &base\n  draft: true\n  pubDate: 2026-01-01\n<<: *base",
      true,
      "2026-01-01",
    ],
    [
      "直下の明示値を優先する",
      "base: &base\n  draft: true\n  pubDate: 2026-01-01\n<<: *base\ndraft: false\npubDate: 2026-02-01",
      false,
      "2026-02-01",
    ],
  ])("YAML マージで%s", (_name, yaml, draft, pubDate) => {
    const dir = postsDir(`---\n${yaml}\n---\nBody`);
    expect(readPosts(dir)).toEqual([
      { slug: "a", draft, pubDate: new Date(pubDate) },
    ]);
  });

  it("YAML マージで継承した不正な公開日はエラーにする", () => {
    const dir = postsDir(
      "---\nbase: &base\n  pubDate: invalid\n<<: *base\n---\nBody"
    );
    expect(() => readPosts(dir)).toThrow("a.md: pubDate を読めない");
  });
});
