/**
 * コンテンツのファイル名 (= slug = URL) の命名規則 (ADR 0010)。
 * scripts/new-post.ts と、CMS 経由のファイルを検査する content-slug.test.ts が共有する。
 *
 * new-post.ts が `node --experimental-strip-types` で直接読み込むため、
 * import や型消去できない構文を足さないこと。
 */
export type ContentCollection = "blog" | "works";

/** ADR 0010 の文字種 ([a-z0-9-]、先頭末尾はハイフン不可) を満たすか。 */
export function isValidSlugFormat(slug: string): boolean {
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(slug);
}

/** /blog/tags/ (タグ一覧) と /blog/2/ (ページ送り) は記事ルートより先に使われている。 */
export function isReservedBlogSlug(slug: string): boolean {
  return slug === "tags" || /^[0-9]+$/.test(slug);
}

/** コレクションからの相対パスから拡張子を除いて slug にする。 */
export function slugFromFile(file: string): string {
  return file.replace(/\.(md|mdoc)$/, "");
}

/** 拡張子を除くと規則に違反するファイルを返す。files はコレクションからの相対パス。 */
export function findSlugViolations(
  files: string[],
  collection: ContentCollection
): string[] {
  return files.filter((file) => {
    const slug = slugFromFile(file);
    return (
      !isValidSlugFormat(slug) ||
      (collection === "blog" && isReservedBlogSlug(slug))
    );
  });
}

/**
 * 拡張子を除くと同じ slug になるファイルの組を返す。同じ組は同じ記事 ID になり
 * 片方が読み込まれないので、コレクションごとに呼ぶ。
 */
export function findSlugCollisions(files: string[]): string[][] {
  const bySlug = new Map<string, string[]>();
  for (const file of files) {
    const slug = slugFromFile(file);
    bySlug.set(slug, [...(bySlug.get(slug) ?? []), file]);
  }
  return [...bySlug.values()].filter((group) => group.length > 1);
}
