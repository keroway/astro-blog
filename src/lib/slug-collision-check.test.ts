import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertNoSlugCollisions } from "./slug-collision-check";

describe("assertNoSlugCollisions", () => {
  let contentDir: string;

  const add = (file: string) => {
    fs.writeFileSync(path.join(contentDir, file), "");
  };

  beforeEach(() => {
    contentDir = fs.mkdtempSync(path.join(os.tmpdir(), "slug-collision-"));
    fs.mkdirSync(path.join(contentDir, "blog"));
    fs.mkdirSync(path.join(contentDir, "works"));
  });

  afterEach(() => {
    fs.rmSync(contentDir, { recursive: true, force: true });
  });

  it.each(["blog", "works"])(
    "%s の拡張子違いの同名を両方のパス付きで拒否する",
    (collection) => {
      add(`${collection}/example.md`);
      add(`${collection}/example.mdoc`);

      expect(() => assertNoSlugCollisions(contentDir)).toThrow(
        `${path.join(contentDir, collection, "example.md")} と ${path.join(contentDir, collection, "example.mdoc")}`
      );
    }
  );

  it("コレクションのディレクトリが無くても失敗しない", () => {
    fs.rmdirSync(path.join(contentDir, "works"));

    expect(() => assertNoSlugCollisions(contentDir)).not.toThrow();
  });

  it("コレクション間の同名は許可する", () => {
    add("blog/example.md");
    add("works/example.mdoc");

    expect(() => assertNoSlugCollisions(contentDir)).not.toThrow();
  });
});
