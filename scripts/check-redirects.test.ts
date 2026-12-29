import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const BASE = "https://example.invalid/";

// ADR 0010 の TSV の変更行を「旧パス → 正しい転送先パス」にする
const redirects = new Map<string, string>();
for (const line of readFileSync("docs/adr/0010-slug-mapping.tsv", "utf8").split(
  "\n"
)) {
  if (!line.trim() || line.startsWith("#")) continue;
  const [oldId, newSlug] = line.split("\t") as [string, string];
  if (oldId === newSlug) continue;
  const path = `/blog/${encodeURIComponent(oldId)}`;
  const destination = new URL(`/blog/${newSlug}/`, BASE).pathname;
  redirects.set(path, destination);
  redirects.set(`${path}/`, destination);
}

// 括弧を除いた別名 (末尾スラッシュなし) → 本来の記事の転送先
const aliases = new Map<string, string>();
for (const [path, destination] of redirects) {
  if (path.endsWith("/") || !/[()]/.test(path)) continue;
  aliases.set(path.replace(/[()]/g, ""), destination);
}

/** toLocation で Location の書き方を差し替えて CLI を実行し、終了コードを返す */
const run = async (
  toLocation: (destination: string) => string,
  table = redirects
) => {
  vi.resetModules();
  vi.stubGlobal("fetch", async (url: URL) => {
    const destination = table.get(url.pathname);
    return destination
      ? new Response(null, {
          status: 308,
          headers: { location: toLocation(destination) },
        })
      : new Response(null, { status: 200 });
  });
  const exit = vi
    .spyOn(process, "exit")
    .mockImplementation(() => undefined as never);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  const argv = process.argv;
  process.argv = ["node", "check-redirects.ts", BASE];
  try {
    await import("./check-redirects");
  } finally {
    process.argv = argv;
  }
  return { code: exit.mock.calls[0]?.[0], failures: error.mock.calls.length };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("check-redirects の Location 解決", () => {
  it("先頭スラッシュの無い相対参照は旧パス両形式とも失敗にする", async () => {
    const result = await run((destination) => destination.slice(1));
    expect(redirects.size).toBeGreaterThan(0);
    expect(result).toEqual({ code: 1, failures: redirects.size });
  });

  it.each([
    ["絶対 URL", (destination: string) => new URL(destination, BASE).href],
    ["ルート相対参照", (destination: string) => destination],
  ])("%s は成功にする", async (_label, toLocation) => {
    expect(await run(toLocation)).toEqual({ code: 0, failures: 0 });
  });
});

describe("check-redirects の括弧を除いた別名", () => {
  it.each([
    ["なし", ""],
    ["あり", "/"],
  ])(
    "末尾スラッシュ%sの別名が該当記事へ転送されたら失敗にする",
    async (_label, suffix) => {
      expect(aliases.size).toBeGreaterThan(0);
      const table = new Map(redirects);
      for (const [alias, destination] of aliases) {
        table.set(`${alias}${suffix}`, destination);
      }
      expect(await run((destination) => destination, table)).toEqual({
        code: 1,
        failures: aliases.size,
      });
    }
  );
});
