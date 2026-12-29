/**
 * コンテンツのファイル名 (= slug = URL) の命名規則 (ADR 0010)。
 * scripts/new-post.ts、src/content.config.ts (ビルド時の拒否)、content-slug.test.ts が共有する。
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
 * 公開対象 (works の全ファイルと、下書きでない blog の記事) のうち
 * 命名規則に違反するファイルを返す。ビルド時の拒否と content-slug.test.ts の
 * 全件検査が同じ判定を使う。
 */
export function findPublishedSlugViolations(
  entries: { file: string; data: { draft?: unknown } }[],
  collection: ContentCollection
): string[] {
  const files = entries
    .filter(({ data }) => !(collection === "blog" && data.draft === true))
    .map(({ file }) => file);
  return findSlugViolations(files, collection);
}

/**
 * content collection の記事 ID を返す。命名規則に違反する公開対象は例外にして
 * ビルドを止める。CMS は main へ直接保存し、本番ビルドは unit test を実行しないため。
 * 下書きは公開されないので通し、保存で以後の本番反映が止まらないようにする。
 */
export function publishedSlugId(
  file: string,
  collection: ContentCollection,
  data: { draft?: unknown }
): string {
  if (findPublishedSlugViolations([{ file, data }], collection).length > 0) {
    throw new Error(
      `src/content/${collection}/${file} のファイル名は使えません（ADR 0010: 英小文字・数字・ハイフンのみ。blog は "tags" と数字だけの名前も不可）`
    );
  }
  return slugFromFile(file);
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
