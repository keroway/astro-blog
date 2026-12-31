import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COMPARE_CMS_BRANCH,
  isolateCmsConfig,
  toHeaders,
  toRedirects,
  type VercelRules,
} from "./cloudflare-rules";

const root = join(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const vercel = JSON.parse(read("vercel.json")) as VercelRules;

describe("toRedirects", () => {
  const rules = toRedirects(vercel).trim().split("\n");

  // ADR 0010 の対応表を基準にする。vercel.json 側の照合は tests/blog-redirects.test.ts。
  const expected = read("docs/adr/0010-slug-mapping.tsv")
    .split("\n")
    .filter((line) => line.trim() && !line.startsWith("#"))
    .map((line) => line.split("\t") as [string, string])
    .filter(([oldId, newSlug]) => oldId !== newSlug)
    .flatMap(([oldId, newSlug]) => {
      const path = `/blog/${encodeURIComponent(oldId)}`;
      return [`${path}/`, path].map(
        (source) => `${source} /blog/${newSlug}/ 308`
      );
    });

  it("対応表の旧 URL を過不足なく 308 で転送する", () => {
    expect(rules.filter((rule) => rule.startsWith("/blog/")).sort()).toEqual(
      expected.sort()
    );
  });

  it("favicon と旧管理画面を転送し、動的な転送を最後に置く", () => {
    expect(rules.filter((rule) => !rule.startsWith("/blog/"))).toEqual([
      "/favicon.ico /favicon.svg 308",
      "/keystatic /admin 308",
      "/keystatic/* /admin 308",
    ]);
    expect(rules.at(-1)).toBe("/keystatic/* /admin 308");
  });

  it.each(["/a/:id", "/a/(b|c)", "/a b", "/a?"])(
    "変換できない source は例外にする (%s)",
    (source) => {
      expect(() =>
        toRedirects({ redirects: [{ source, destination: "/" }], headers: [] })
      ).toThrow("変換できない source");
    }
  );
});

describe("未対応の属性", () => {
  it.each([{ has: [] }, { missing: [] }, { statusCode: 301 }])(
    "条件を落とさず例外にする (%o)",
    (extra) => {
      const redirect = { source: "/a", destination: "/b", ...extra };
      expect(() => toRedirects({ redirects: [redirect], headers: [] })).toThrow(
        "変換できない属性"
      );
      const header = { source: "/a", headers: [], ...extra };
      expect(() =>
        toHeaders({ redirects: [], headers: [header] }, { noindex: false })
      ).toThrow("変換できない属性");
    }
  );
});

describe("toHeaders", () => {
  const block = (text: string, pattern: string) => {
    const lines = text.split("\n");
    const start = lines.indexOf(pattern);
    const rest = lines.slice(start + 1);
    const end = rest.findIndex((line) => !line.startsWith("  "));
    return start < 0 ? undefined : rest.slice(0, end).map((l) => l.trim());
  };

  it("全 URL 向けのヘッダーを CSP も含めてそのまま移す", () => {
    const common = vercel.headers.find(({ source }) => source === "/(.*)");
    const lines = block(toHeaders(vercel, { noindex: false }), "/*");
    for (const { key, value } of common?.headers ?? []) {
      expect(lines).toContain(`${key}: ${value}`);
    }
    expect(lines?.join()).toContain("Content-Security-Policy");
    expect(lines?.join()).not.toContain("X-Robots-Tag");
  });

  it("比較環境は全 URL を noindex にし、管理画面の値は連結させない", () => {
    const text = toHeaders(vercel, { noindex: true });
    expect(block(text, "/*")).toContain("X-Robots-Tag: noindex");
    for (const pattern of ["/admin", "/admin/*", "/api", "/api/*"]) {
      expect(block(text, pattern)).toEqual([
        "! X-Robots-Tag",
        "X-Robots-Tag: noindex, nofollow",
      ]);
    }
  });
});

describe("isolateCmsConfig", () => {
  it("保存先のブランチだけを変える", () => {
    const config = read("public/admin/config.yml");
    const isolated = isolateCmsConfig(config);
    expect(isolated).toContain(`\n  branch: ${COMPARE_CMS_BRANCH}\n`);
    expect(isolated.replace(COMPARE_CMS_BRANCH, "main")).toBe(config);
  });

  it("ブランチを特定できなければ例外にする", () => {
    expect(() => isolateCmsConfig("backend:\n  name: github\n")).toThrow();
  });
});
