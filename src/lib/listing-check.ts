/**
 * ブログ一覧の全ページから集めた記事リンクを、公開されるべきスラグと照合する (#1315)。
 * 空なら過不足も重複もない。
 */
export function findListingProblems(
  hrefs: string[],
  expectedSlugs: string[]
): string[] {
  const seen = new Map<string, number>();
  for (const href of hrefs) {
    const slug = decodeURIComponent(href).replace(/^\/blog\/|\/$/g, "");
    seen.set(slug, (seen.get(slug) ?? 0) + 1);
  }
  const expected = new Set(expectedSlugs);
  const problems: string[] = [];
  for (const [slug, count] of seen) {
    if (count > 1) problems.push(`重複: ${slug} (${count} 回)`);
    if (!expected.has(slug)) problems.push(`想定外: ${slug}`);
  }
  for (const slug of expected) {
    if (!seen.has(slug)) problems.push(`掲載漏れ: ${slug}`);
  }
  return problems;
}
