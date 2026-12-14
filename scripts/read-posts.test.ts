import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readPosts } from "./read-posts";

describe("readPosts", () => {
  it("BOM 付きを含む全記事の公開予定を読める", () => {
    const dir = "src/content/blog";
    const files = readdirSync(dir).filter((file) => /\.(md|mdoc)$/.test(file));
    const posts = readPosts(dir);
    expect(posts).toHaveLength(files.length);
    expect(posts.map((post) => post.slug)).toContain("arduino-rgb-led");
  });
});
