import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectRefs, migrateFile } from "./migrate-remote-images.ts";

const URL_WITH_PARENS = "https://i.imgur.com/figure(1).png";
const ARTICLE = "/virtual/post.mdoc";

let written: Map<string, string | Buffer>;
let logs: string[];
let fetchMock: ReturnType<typeof vi.fn>;

function useArticle(body: string) {
  vi.spyOn(fs, "readFileSync").mockImplementation((p) => {
    if (p === ARTICLE) return body;
    throw new Error(`unexpected read: ${String(p)}`);
  });
}

beforeEach(() => {
  written = new Map();
  logs = [];
  vi.spyOn(fs, "existsSync").mockReturnValue(false);
  vi.spyOn(fs, "writeFileSync").mockImplementation((p, data) => {
    written.set(String(p), data as string | Buffer);
  });
  vi.spyOn(console, "log").mockImplementation((...args) => {
    logs.push(args.join(" "));
  });
  fetchMock = vi.fn(
    async () =>
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        headers: { "content-type": "image/png" },
      })
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("collectRefs", () => {
  it("対応の取れた丸括弧を含む URL を最後まで拾い、範囲は記法全体にする", () => {
    const content = `前\n![画像の説明](${URL_WITH_PARENS} "題")\n後\n`;
    const [ref] = collectRefs(content, ARTICLE);
    expect(ref.url).toBe(URL_WITH_PARENS);
    expect(ref.title).toBe("題");
    expect(content.slice(ref.start, ref.end)).toBe(
      `![画像の説明](${URL_WITH_PARENS} "題")`
    );
  });

  it("括弧を含まない URL は従来どおり拾う", () => {
    const [ref] = collectRefs("![a](https://i.imgur.com/x.png)", ARTICLE);
    expect(ref.url).toBe("https://i.imgur.com/x.png");
  });

  it.each([
    ["https://i.imgur.com/a.png", "https://i.imgur.com/a.png"],
    ["HTTPS://i.imgur.com/a.png", "HTTPS://i.imgur.com/a.png"],
    ["//i.imgur.com/a.png", "https://i.imgur.com/a.png"],
    ["<https://i.imgur.com/a.png>", "https://i.imgur.com/a.png"],
    ["<//i.imgur.com/a.png>", "https://i.imgur.com/a.png"],
  ])("宛先 %s を1件拾い、取得用 URL と置換範囲が正しい", (dest, url) => {
    const image = `![画像の説明](${dest} "題")`;
    const content = `前\n${image}\n後\n`;
    const refs = collectRefs(content, ARTICLE);
    expect(refs).toHaveLength(1);
    expect(refs[0].url).toBe(url);
    expect(refs[0].title).toBe("題");
    expect(content.slice(refs[0].start, refs[0].end)).toBe(image);
  });

  it.each([
    "https://example.com/a.png",
    "//example.com/a.png",
    "<HTTPS://example.com/a.png>",
    "/images/a.png",
  ])("対象外の宛先 %s は拾わない", (dest) => {
    expect(collectRefs(`![画像の説明](${dest})`, ARTICLE)).toHaveLength(0);
  });
});

describe("migrateFile", () => {
  it("ドライランでは完全な URL を表示し、取得も書き込みもしない", async () => {
    useArticle(`![画像の説明](${URL_WITH_PARENS})\n`);
    const result = await migrateFile(ARTICLE, false);
    expect(result).toMatchObject({ candidates: 1, migrated: 0, failed: 0 });
    expect(logs).toContain(`  - ${URL_WITH_PARENS}`);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(written.size).toBe(0);
  });

  it("--write では完全な URL を取得し、記法全体を置き換えて断片を残さない", async () => {
    useArticle(`![画像の説明](${URL_WITH_PARENS})\n`);
    const result = await migrateFile(ARTICLE, true);
    expect(result).toMatchObject({ candidates: 1, migrated: 1, failed: 0 });
    expect(fetchMock).toHaveBeenCalledWith(URL_WITH_PARENS);
    expect(written.get(ARTICLE)).toMatch(
      /^!\[画像の説明\]\(\/[0-9a-f]{12}\.png\)\n$/
    );
  });

  it.each([
    "text/html; charset=utf-8",
    "image/svg+xml",
    "image/avif",
    // 対応表の継承プロパティ名も対応外として扱う
    "constructor",
    "__proto__",
  ])(
    "200 でも content-type が %s なら失敗にし、何も書き込まない",
    async (contentType) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      fetchMock.mockResolvedValue(
        new Response("<html></html>", {
          headers: { "content-type": contentType },
        })
      );
      useArticle(`![画像の説明](${URL_WITH_PARENS})\n`);
      const result = await migrateFile(ARTICLE, true);
      expect(result).toMatchObject({ candidates: 1, migrated: 0, failed: 1 });
      expect(written.size).toBe(0);
    }
  );
});
