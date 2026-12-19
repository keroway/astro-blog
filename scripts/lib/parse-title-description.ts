import { parse as parseYaml } from "yaml";
import { stripBom } from "./strip-bom.ts";

// Astro の parseFrontmatter と同じく、開始区切りの前の空行を許す。
// 区切りが連続する空ブロックは `??` で先に確定し、本文の区切りまで読み進めない。
const FRONTMATTER = /^(?:\s*\n)?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??---/;

export type TitleDescription = {
  title?: string;
  description?: string;
};

export function parseTitleDescription(content: string): TitleDescription {
  const match = stripBom(content).match(FRONTMATTER);
  if (!match) return {};
  const data = parseYaml(match[1] ?? "") as Record<string, unknown> | null;
  const result: TitleDescription = {};
  if (typeof data?.title === "string") result.title = data.title;
  if (typeof data?.description === "string") {
    result.description = data.description;
  }
  return result;
}
