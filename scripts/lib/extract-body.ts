import { stripBom } from "./strip-bom.ts";

// Astro の parseFrontmatter と同じく、開始区切りの前の空行を許す。
const FRONTMATTER =
  /^(?:\s*\n)?---[ \t]*\r?\n((?:[\s\S]*?\r?\n)?)---[ \t]*(?:\r?\n|$)/;

/** frontmatter の YAML 部分を返す。無ければ undefined。本文の切り出しと同じ区切り解釈。 */
export function extractFrontmatterYaml(content: string): string | undefined {
  return stripBom(content).match(FRONTMATTER)?.[1];
}

/**
 * frontmatter を除いた本文を返す。LF / CRLF / BOM 付きの入力に対応する。
 * 終了区切りは行頭の `---` のみ認識するので、本文中の水平線は欠落しない。
 */
export function extractBody(content: string): string {
  return stripBom(content).replace(FRONTMATTER, "").trim();
}
