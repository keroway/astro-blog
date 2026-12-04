import { isEscaped, maskNonBodyText } from "../lint-alt.ts";

export type Replacement = { start: number; end: number; text: string };

/**
 * 本文として表示される画像記法だけを返す。frontmatter・コードフェンス・
 * インラインコード内の例、`!` をエスケープした記法は候補にしない。
 * index は content 内の文字位置。
 * pattern には g フラグが必要。
 */
export function matchBodyImages(
  content: string,
  pattern: RegExp,
  filePath: string
): RegExpMatchArray[] {
  const masked = maskNonBodyText(content, filePath.endsWith(".md"));
  const search = new RegExp(pattern);
  search.lastIndex = 0;
  const matches: RegExpExecArray[] = [];
  let match = search.exec(masked);
  while (match !== null) {
    if (isEscaped(masked, match.index)) {
      // `\![…` は文字として表示される。内側の画像を拾えるよう次の位置から探す。
      search.lastIndex = match.index + 1;
    } else if (content.startsWith(match[0], match.index)) {
      // 空白化された範囲にかかる一致は、元の本文の画像記法ではない。
      matches.push(match);
    }
    match = search.exec(masked);
  }
  return matches;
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
