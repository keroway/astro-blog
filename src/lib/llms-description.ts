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
