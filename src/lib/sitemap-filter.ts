/**
 * XML サイトマップに載せない URL を判定する。
 * - /admin (Sveltia CMS) / /api はクロール対象から除外。
 *   robots.txt と vercel.json の X-Robots-Tag と合わせて三重に防衛。
 * - /blog/<ページ番号>/ は noindex かつ canonical が /blog/ のため除外 (#1100)。
 */
const EXCLUDED_PATH = /^https?:\/\/[^/]+\/(admin|api|blog\/\d+)(\/|$)/;

export function isSitemapIncluded(page: string): boolean {
  return !EXCLUDED_PATH.test(page);
}
