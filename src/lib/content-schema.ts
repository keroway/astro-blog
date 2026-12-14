/**
 * コンテンツスキーマの共有定数
 *
 * Astro Content Collections スキーマ (src/content.config.ts)・
 * Sveltia CMS 設定 (public/admin/config.yml)・
 * 執筆補助スクリプト (scripts/suggest-frontmatter.ts) の三者が
 * 同じ列挙値を参照するための単一ソース。
 *
 * ⚠️ このモジュールは Node.js スクリプト / Vitest / Astro から共通利用するため、
 *    `astro:content` / `astro/zod` などのフレームワーク専用 API を import しないこと。
 */

/**
 * blog / works の description 文字数上限。Astro schema・CMS の pattern・
 * lint スクリプトが同じ値を参照する (SEO の meta description / OGP 用)。
 */
export const MAX_DESCRIPTION_LENGTH = 120;

// ──────────────────────────────────────────────────────────────────
// Blog カテゴリ
// ──────────────────────────────────────────────────────────────────

/** Astro schema / CMS / スクリプトで有効なブログカテゴリ値の一覧 */
export const BLOG_CATEGORIES = [
  "dev",
  "hardware",
  "tools",
  "reading",
  "event",
] as const;

export type BlogCategory = (typeof BLOG_CATEGORIES)[number];

/**
 * 値 → 表示ラベルの対応表 (単一ソース)。src/consts.ts の categoryLabel() から
 * 参照される。public/admin/config.yml の options と一致させること。
 */
export const BLOG_CATEGORY_LABELS: Record<BlogCategory, string> = {
  dev: "開発・プログラミング",
  hardware: "ハードウェア・電子工作",
  tools: "ツール・インフラ",
  reading: "読書",
  event: "イベント・参加記",
};

// ──────────────────────────────────────────────────────────────────
// Blog タグ
// ──────────────────────────────────────────────────────────────────

/**
 * タグはタグ別一覧の URL (/blog/tags/<tag>/) の末尾になる。空文字・空白のみ・
 * "." ・ ".." はパスが正規化されて別のページを指すため使えない (#1249)。
 * タグは URL の 1 セグメントなので "/" も使えない ("a/.." が同じ理由で別のページを
 * 指すため。"CI/CD" は "CI・CD" などと書く) (#1255)。
 */
export function isLinkableTag(tag: string): boolean {
  return tag.trim() !== "" && tag !== "." && tag !== ".." && !tag.includes("/");
}

// ──────────────────────────────────────────────────────────────────
// Works ステータス
// ──────────────────────────────────────────────────────────────────

/** Astro schema / CMS で有効な Works ステータス値の一覧 */
export const WORKS_STATUSES = ["active", "archived", "wip"] as const;

export type WorksStatus = (typeof WORKS_STATUSES)[number];
