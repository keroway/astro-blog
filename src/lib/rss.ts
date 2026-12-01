export const DC_NAMESPACE = { dc: "http://purl.org/dc/elements/1.1/" };

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

// RSS 2.0 の <author> は email 用。メール非公開のため表示名は dc:creator で配信する。
export function dcCreator(name: string): string {
  return `<dc:creator>${escapeXml(name)}</dc:creator>`;
}

export function joinCustomData(
  ...parts: Array<string | undefined>
): string | undefined {
  const joined = parts.filter(Boolean).join("");
  return joined || undefined;
}
