import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listContentFiles } from "./list-content-files";

describe("listContentFiles", () => {
  let dir: string;

  const write = (file: string) => {
    const full = path.join(dir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, "");
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "list-content-"));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("サブディレクトリの記事を相対パスで返し、同名の記事を区別する", () => {
    write("post.mdoc");
    write("series/post.mdoc");
    write("series/deep/nested.md");

    expect(listContentFiles(dir)).toEqual([
      "post.mdoc",
      "series/deep/nested.md",
      "series/post.mdoc",
    ]);
  });

  it("記事以外とドットで始まるパスは除く", () => {
    write("image.png");
    write(".hidden.md");
    write(".drafts/post.md");
    write("series/.hidden.mdoc");

    expect(listContentFiles(dir)).toEqual([]);
  });
});
