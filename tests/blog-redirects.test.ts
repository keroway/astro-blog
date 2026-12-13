import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getTransformedRoutes, type Redirect } from "@vercel/routing-utils";
import { describe, expect, it } from "vitest";

// ADR 0010 のスラッグ対応表 (docs/adr/0010-slug-mapping.tsv) と vercel.json の
// redirects を照合する。Playwright の Astro dev は vercel.json を検査しないため、
// 旧ブログ URL のリダイレクト欠落・転送先誤りは他のテストでは検出できない (#1106)。
// source は path-to-regexp の記法で、文字列としての一致では足りない (#1253:
// 未エスケープの括弧はグループになる)。Vercel と同じコンパイラで正規表現にして照合する。
const root = join(import.meta.dirname, "..");

const { redirects } = JSON.parse(
  readFileSync(join(root, "vercel.json"), "utf8")
) as { redirects: Redirect[] };

const { routes, error } = getTransformedRoutes({ redirects });

// 配信時と同じく、最初に一致した redirect を返す
function resolve(pathname: string) {
  for (const route of routes ?? []) {
    if (!("handle" in route) && new RegExp(route.src).test(pathname)) {
      return { location: route.headers?.Location, status: route.status };
    }
  }
  return undefined;
}

const changed = readFileSync(
  join(root, "docs/adr/0010-slug-mapping.tsv"),
  "utf8"
)
  .split("\n")
  .filter((line) => line.trim() && !line.startsWith("#"))
  .map((line) => line.split("\t") as [string, string])
  .filter(([oldId, newSlug]) => oldId !== newSlug);

const cases = changed.flatMap(([oldId, newSlug]) => {
  const path = `/blog/${encodeURIComponent(oldId)}`;
  return [
    { path: `${path}/`, destination: `/blog/${newSlug}/` },
    { path, destination: `/blog/${newSlug}/` },
  ];
});

describe("ADR 0010 旧ブログ URL のリダイレクト", () => {
  it("vercel.json の redirects をコンパイルできる", () => {
    expect(error).toBeNull();
  });

  it("スラッグが変更された行が存在する", () => {
    expect(changed.length).toBeGreaterThan(0);
  });

  it.each(cases)("$path → $destination (308)", ({ path, destination }) => {
    expect(resolve(path)).toEqual({ location: destination, status: 308 });
  });

  it.each(cases)("$destination は再リダイレクトしない ($path)", (c) => {
    expect(resolve(c.destination)).toBeUndefined();
  });

  it.each(cases.filter((c) => /[()]/.test(c.path)))(
    "括弧を除いた別名は一致しない ($path)",
    ({ path }) => {
      expect(resolve(path.replace(/[()]/g, ""))).toBeUndefined();
    }
  );
});
