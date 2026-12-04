/**
 * llms.txt のリンク項目に付ける概要を 1 行へ正規化する。
 * 改行・空行を含む概要を連結すると、後半が箇条書きの外へ出てしまう (#1112)。
 */
export function normalizeLlmsDescription(
  description: string | undefined
): string | undefined {
  const normalized = description?.replace(/\s+/g, " ").trim();
  return normalized || undefined;
}

/**
 * タイトルを Markdown のリンクラベルとして安全にする。
 * 片側だけの角括弧はリンクを壊すため、バックスラッシュと角括弧をエスケープする (#1119)。
 * バッククォートはコードスパンがリンク記法をまたぐためリテラルにする (#1158)。
 * 山括弧付き URL・メールは autolink としてリンクが入れ子になるためリテラルにする (#1172)。
 */
export function escapeLlmsLinkLabel(title: string): string {
  return title.replace(/[\\[\]`<>]/g, "\\$&");
}

/** llms.txt の箇条書き 1 行 (`- [title](url): description`) を組み立てる。 */
export function formatLlmsEntry(
  title: string,
  url: string,
  description: string | undefined
): string {
  // 空行を含むタイトルはリンクラベルを分断するため 1 行に畳む (#1140)。
  const label = escapeLlmsLinkLabel(title.replace(/\s+/g, " ").trim());
  const link = `- [${label}](${url})`;
  const normalized = normalizeLlmsDescription(description);
  if (!normalized) return link;
  // 直前のバックスラッシュが打ち消されないよう、あわせてエスケープする (#1158)。
  return `${link}: ${normalized.replace(/[\\`]/g, "\\$&")}`;
}
