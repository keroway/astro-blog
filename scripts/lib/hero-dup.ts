import { parse } from "yaml";
import { extractBody, extractFrontmatterYaml } from "./extract-body.ts";

/** 棚卸し対象の記事から heroImage の値と LF 正規化した本文を取り出す。 */
export function parseHeroArticle(content: string): {
  heroImage: string | null;
  body: string;
} {
  const data = parse(extractFrontmatterYaml(content) ?? "");
  const heroImage: unknown = data?.heroImage;
  return {
    heroImage: typeof heroImage === "string" ? heroImage.trim() || null : null,
    body: extractBody(content).replace(/\r\n/g, "\n"),
  };
}
