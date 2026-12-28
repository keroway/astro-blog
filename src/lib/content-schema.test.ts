/**
 * CMS / Astro スキーマ 同期テスト
 *
 * public/admin/config.yml (Sveltia CMS) と src/content.config.ts (Astro) が
 * 同じ列挙値・必須性を持っていることを保証する回帰テスト。
 * どちらかを変更した場合はこのテストが失敗するため、両方の整合を取ること。
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { BLOG_CATEGORIES, WORKS_STATUSES } from "./content-schema";

// リポジトリルートから CMS 設定を読み込む
const configYml = readFileSync(
  join(import.meta.dirname, "../../public/admin/config.yml"),
  "utf8"
);
const cmsConfig = parse(configYml) as {
  collections: Array<{
    name: string;
    fields: Array<{
      name: string;
      required?: boolean;
      default?: unknown;
      pattern?: [string, string];
      options?: Array<{ label: string; value: string }>;
    }>;
  }>;
};

function getCollection(name: string) {
  const col = cmsConfig.collections.find((c) => c.name === name);
  if (!col) throw new Error(`CMS collection "${name}" が見つかりません`);
  return col;
}

function getField(collectionName: string, fieldName: string) {
  const col = getCollection(collectionName);
  const field = col.fields.find((f) => f.name === fieldName);
  if (!field)
    throw new Error(
      `CMS collection "${collectionName}" に field "${fieldName}" が見つかりません`
    );
  return field;
}

// ──────────────────────────────────────────────────────────────────
// Blog series の必須性テスト
// ──────────────────────────────────────────────────────────────────
describe("CMS blog.series の必須性", () => {
  it("series フィールドは required: false（Astro schema の optional() に対応）", () => {
    const field = getField("blog", "series");
    expect(field.required).toBe(false);
  });
});

// ──────────────────────────────────────────────────────────────────
// Blog タグの "/" 禁止の同期テスト
// ──────────────────────────────────────────────────────────────────
describe("CMS blog.tags の pattern", () => {
  const pattern = new RegExp(getField("blog", "tags").pattern?.[0] ?? "(?!)");
  // Sveltia CMS は単純な list の項目をカンマで連結して検査する。
  const accepts = (tags: string[]) => pattern.test(tags.join(","));

  it('"/" を含むタグがあると拒否する', () => {
    expect(accepts(["読書", "a/.."])).toBe(false);
  });

  it.each([".", ".."])('単独の "%s" は位置によらず拒否する', (dots) => {
    expect(accepts([dots])).toBe(false);
    expect(accepts([dots, "読書"])).toBe(false);
    expect(accepts(["読書", dots, "Rust"])).toBe(false);
    expect(accepts(["読書", dots])).toBe(false);
  });

  it("複数の通常のタグは受け付ける", () => {
    expect(accepts(["日本語", ".NET", "Node.js", "..."])).toBe(true);
    expect(accepts(["読書", "a.", "...", ".."])).toBe(false);
  });

  it("未入力は受け付ける", () => {
    expect(accepts([])).toBe(true);
  });
});

// ──────────────────────────────────────────────────────────────────
// Blog draft の既定値 (ADR 0023)
// ──────────────────────────────────────────────────────────────────
describe("CMS blog.draft の既定値", () => {
  // CMS の保存は main へ直接入るため、新規記事は下書きで始める。
  it("新規記事は下書きになる", () => {
    expect(getField("blog", "draft").default).toBe(true);
  });
});

// ──────────────────────────────────────────────────────────────────
// Blog 一覧フィルターの表示名
// ──────────────────────────────────────────────────────────────────
describe("CMS blog の published フィルター", () => {
  // draft だけで絞るので pubDate が先の予約記事も含む。「公開済み」とは名乗らない。
  it("表示名が条件 (draft: false) と一致する", () => {
    const col = getCollection("blog") as unknown as {
      view_filters: Array<{ name: string }>;
    };
    expect(col.view_filters.find((f) => f.name === "published")).toEqual({
      name: "published",
      label: "下書き以外（予約を含む）",
      field: "draft",
      pattern: false,
    });
  });
});

// ──────────────────────────────────────────────────────────────────
// Blog カテゴリの同期テスト
// ──────────────────────────────────────────────────────────────────
describe("CMS blog.category と BLOG_CATEGORIES の同期", () => {
  it("CMS の category option value が BLOG_CATEGORIES と完全一致する", () => {
    const field = getField("blog", "category");
    const cmsValues = (field.options ?? []).map((o) => o.value);
    expect(cmsValues).toEqual([...BLOG_CATEGORIES]);
  });

  it("CMS の category フィールドは required: false（Astro schema の optional() に対応）", () => {
    const field = getField("blog", "category");
    // Sveltia/Decap CMS では required を省略すると true 扱いになる。
    // content.config.ts で optional() にしているため CMS 側も required: false が必要。
    expect(field.required).toBe(false);
  });
});

// ──────────────────────────────────────────────────────────────────
// Works ステータスの同期テスト
// ──────────────────────────────────────────────────────────────────
describe("CMS works.status と WORKS_STATUSES の同期", () => {
  it("CMS の status option value が WORKS_STATUSES と完全一致する", () => {
    const field = getField("works", "status");
    const cmsValues = (field.options ?? []).map((o) => o.value);
    expect(cmsValues).toEqual([...WORKS_STATUSES]);
  });
});

// ──────────────────────────────────────────────────────────────────
// Works lpUrl の必須性テスト
// ──────────────────────────────────────────────────────────────────
describe("CMS works.lpUrl の必須性", () => {
  it("lpUrl は required: false ではない（Astro schema の z.url() 必須に対応）", () => {
    const field = getField("works", "lpUrl");
    // required が false に設定されていないことを確認する
    expect(field.required).not.toBe(false);
  });
});
