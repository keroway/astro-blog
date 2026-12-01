import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ADR 0010 のスラッグ対応表 (docs/adr/0010-slug-mapping.tsv) と vercel.json の
// redirects を照合する。Playwright の Astro dev は vercel.json を検査しないため、
// 旧ブログ URL のリダイレクト欠落・転送先誤りは他のテストでは検出できない (#1106)。
const root = join(import.meta.dirname, "..");

type Redirect = { source: string; destination: string; permanent?: boolean };

const redirects = new Map<string, Redirect>(
  (
    JSON.parse(readFileSync(join(root, "vercel.json"), "utf8")) as {
      redirects: Redirect[];
    }
  ).redirects.map((r) => [r.source, r])
);

const changed = readFileSync(
  join(root, "docs/adr/0010-slug-mapping.tsv"),
  "utf8"
)
  .split("\n")
  .filter((line) => line.trim() && !line.startsWith("#"))
  .map((line) => line.split("\t") as [string, string])
  .filter(([oldId, newSlug]) => oldId !== newSlug);

describe("ADR 0010 旧ブログ URL のリダイレクト", () => {
  it("スラッグが変更された行が存在する", () => {
    expect(changed.length).toBeGreaterThan(0);
  });

  const cases = changed.flatMap(([oldId, newSlug]) => {
    const source = `/blog/${encodeURIComponent(oldId)}`;
    return [
      { source: `${source}/`, destination: `/blog/${newSlug}/` },
      { source, destination: `/blog/${newSlug}/` },
    ];
  });

  it.each(cases)(
    "$source → $destination (permanent)",
    ({ source, destination }) => {
      const entry = redirects.get(source);
      expect(
        entry,
        `vercel.json に ${source} の redirect が無い`
      ).toBeDefined();
      expect(entry?.destination).toBe(destination);
      expect(entry?.permanent).toBe(true);
    }
  );
});
