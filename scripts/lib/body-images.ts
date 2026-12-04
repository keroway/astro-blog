import { maskNonBodyText } from "../lint-alt.ts";

export type Replacement = { start: number; end: number; text: string };

/**
 * 本文として表示される画像記法だけを返す。frontmatter・コードフェンス・
 * インラインコード内の例は候補にしない。index は content 内の文字位置。
 * pattern には g フラグが必要。
 */
export function matchBodyImages(
  content: string,
  pattern: RegExp,
  filePath: string
): RegExpMatchArray[] {
  const masked = maskNonBodyText(content, filePath.endsWith(".md"));
  return [...masked.matchAll(pattern)].filter((match) =>
    // 空白化された範囲にかかる一致は、元の本文の画像記法ではない。
    content.startsWith(match[0], match.index)
  );
}

/**
 * 指定した範囲を置き換える。同じ画像記法がコード内にもあるため、
 * 文字列検索ではなく位置で置き換える。範囲は重ならないこと。
 */
export function applyReplacements(
  content: string,
  replacements: Replacement[]
): string {
  // 後ろから置き換えると、手前の範囲の位置がずれない。
  return [...replacements]
    .sort((a, b) => b.start - a.start)
    .reduce(
      (text, r) => text.slice(0, r.start) + r.text + text.slice(r.end),
      content
    );
}
