import { isRepoOnly } from "./works-links";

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

// content:encoded 用の HTML。これを本文として表示するリーダー向けに説明文も含める。
export function worksContent(
  description: string,
  lpUrl: string,
  repoUrl?: string
): string {
  const label = isRepoOnly(lpUrl, repoUrl) ? "Repository を開く" : "LP を開く";
  return `<p>${escapeXml(description)}</p><p><a href="${escapeXml(lpUrl)}">${label}</a></p>`;
}

export function joinCustomData(
  ...parts: Array<string | undefined>
): string | undefined {
  const joined = parts.filter(Boolean).join("");
  return joined || undefined;
}
