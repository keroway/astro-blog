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

/** toLocation で Location の書き方を差し替えて CLI を実行し、終了コードを返す */
const run = async (toLocation: (destination: string) => string) => {
  vi.resetModules();
  vi.stubGlobal("fetch", async (url: URL) => {
    const destination = redirects.get(url.pathname);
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
