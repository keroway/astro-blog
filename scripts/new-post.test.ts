import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return { ...actual, execFileSync: vi.fn() };
});

describe("generateSlug / getTodayIso / parseArgs", () => {
  it("ASCII タイトルから kebab-case slug を生成する", async () => {
    const { generateSlug } = await import("./new-post");
    expect(generateSlug("My Article")).toBe("my-article");
  });

  it("--suggest フラグを検出する", async () => {
    const { parseArgs } = await import("./new-post");
    expect(parseArgs(["node", "new-post.ts", "Title", "--suggest"])).toEqual({
      title: "Title",
      slug: null,
      suggest: true,
    });
  });

  it("--slug の値を読み取る", async () => {
    const { parseArgs } = await import("./new-post");
    expect(
      parseArgs(["node", "new-post.ts", "Title", "--slug", "my-slug"])
    ).toEqual({ title: "Title", slug: "my-slug", suggest: false });
  });

  it.each([
    ["値が欠けた末尾の --slug", ["Title", "--slug"]],
    ["後続オプションが続く --slug", ["Title", "--slug", "--suggest"]],
    ["未知のオプション --dry-run", ["Title", "--dry-run"]],
    ["誤記の --slgu", ["Title", "--slgu", "my-slug"]],
    ["--slug=value 形式", ["Title", "--slug=my-slug"]],
    ["余分な位置引数", ["Title", "extra"]],
  ])("%s は使用方法を表示して非0終了する", async (_name, rest) => {
    const { parseArgs } = await import("./new-post");
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("exit");
    }) as never);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() => parseArgs(["node", "new-post.ts", ...rest])).toThrow("exit");
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      exit.mockRestore();
      err.mockRestore();
    }
  });
});

describe("runSuggestFrontmatter", () => {
  beforeEach(() => {
    vi.mocked(execFileSync).mockReset();
  });

  it("子プロセス成功時は true を返す", async () => {
    vi.mocked(execFileSync).mockReturnValue(Buffer.from(""));
    const { runSuggestFrontmatter } = await import("./new-post");
    expect(runSuggestFrontmatter("/tmp/dummy.mdoc")).toBe(true);
  });

  it("子プロセス失敗時は false を返す (例外を握りつぶさない)", async () => {
    vi.mocked(execFileSync).mockImplementation(() => {
      throw new Error("boom");
    });
    const { runSuggestFrontmatter } = await import("./new-post");
    expect(runSuggestFrontmatter("/tmp/dummy.mdoc")).toBe(false);
  });
});

describe("new-post --suggest の終了コード (統合テスト)", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "new-post-test-"));
    fs.mkdirSync(path.join(tmpDir, "scripts"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, "src/content/blog"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, "src/lib"), { recursive: true });
    for (const file of ["scripts/new-post.ts", "src/lib/content-slug.ts"]) {
      fs.copyFileSync(path.join(process.cwd(), file), path.join(tmpDir, file));
    }
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("suggest-frontmatter が非 0 終了なら new-post も非 0 終了し、下書きは残る", () => {
    fs.writeFileSync(
      path.join(tmpDir, "scripts/suggest-frontmatter.ts"),
      "process.exit(1);\n"
    );

    const result = spawnSync(
      "node",
      [
        "--experimental-strip-types",
        "scripts/new-post.ts",
        "Test Title",
        "--slug",
        "test-title",
        "--suggest",
      ],
      { cwd: tmpDir, encoding: "utf-8" }
    );

    expect(result.status).not.toBe(0);
    expect(
      fs.existsSync(path.join(tmpDir, "src/content/blog/test-title.mdoc"))
    ).toBe(true);
  });

  it("suggest-frontmatter が成功すれば new-post も 0 終了する", () => {
    fs.writeFileSync(
      path.join(tmpDir, "scripts/suggest-frontmatter.ts"),
      "process.exit(0);\n"
    );

    const result = spawnSync(
      "node",
      [
        "--experimental-strip-types",
        "scripts/new-post.ts",
        "Test Title",
        "--slug",
        "test-title-ok",
        "--suggest",
      ],
      { cwd: tmpDir, encoding: "utf-8" }
    );

    expect(result.status).toBe(0);
    expect(
      fs.existsSync(path.join(tmpDir, "src/content/blog/test-title-ok.mdoc"))
    ).toBe(true);
  });

  const runNewPost = (slug: string) =>
    spawnSync(
      "node",
      [
        "--experimental-strip-types",
        "scripts/new-post.ts",
        "Test Title",
        "--slug",
        slug,
      ],
      { cwd: tmpDir, encoding: "utf-8" }
    );

  it.each(["md", "mdoc"])("既存の .%s 記事と同名なら拒否する", (ext) => {
    const existing = path.join(tmpDir, `src/content/blog/dup.${ext}`);
    fs.writeFileSync(existing, "existing\n");

    const result = runNewPost("dup");

    expect(result.status).not.toBe(0);
    expect(fs.readFileSync(existing, "utf-8")).toBe("existing\n");
    expect(fs.readdirSync(path.join(tmpDir, "src/content/blog"))).toEqual([
      `dup.${ext}`,
    ]);
  });

  it.each([
    ["タグ一覧と重なる自動生成 slug", ["Tags"]],
    ["タグ一覧と重なる --slug", ["Test Title", "--slug", "tags"]],
    ["ページ送りと重なる自動生成 slug", ["2026"]],
    ["ページ送りと重なる --slug", ["Test Title", "--slug", "2"]],
  ])("%s は下書きを作らず拒否する", (_name, args) => {
    const result = spawnSync(
      "node",
      ["--experimental-strip-types", "scripts/new-post.ts", ...args],
      { cwd: tmpDir, encoding: "utf-8" }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("別の slug");
    expect(fs.readdirSync(path.join(tmpDir, "src/content/blog"))).toEqual([]);
  });

  it("同名の記事が無ければ .mdoc を作成する", () => {
    const result = runNewPost("fresh");

    expect(result.status).toBe(0);
    expect(
      fs.existsSync(path.join(tmpDir, "src/content/blog/fresh.mdoc"))
    ).toBe(true);
  });
});
