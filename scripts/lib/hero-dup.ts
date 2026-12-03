import { extractBody, extractFrontmatterYaml } from "./extract-body.ts";

/** 棚卸し対象の記事から heroImage の値と LF 正規化した本文を取り出す。 */
export function parseHeroArticle(content: string): {
  heroImage: string | null;
  body: string;
} {
  const frontmatter = extractFrontmatterYaml(content) ?? "";
  const m = frontmatter.match(/^heroImage:\s*['"]?([^'"\r\n]+)['"]?\s*$/m);
  return {
    heroImage: m ? m[1].trim() : null,
    body: extractBody(content).replace(/\r\n/g, "\n"),
  };
}
