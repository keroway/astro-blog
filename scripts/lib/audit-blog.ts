import { parse } from "yaml";
import { extractFrontmatterYaml } from "./extract-body.ts";

export type Frontmatter = {
  title?: string;
  description?: string;
  pubDate?: string;
  category?: string;
  heroImage?: string;
  draft?: boolean;
  tags?: string[];
};

const asString = (v: unknown): string | undefined =>
  v === undefined || v === null ? undefined : String(v);

export function parseFrontmatter(content: string): Frontmatter {
  const yaml = extractFrontmatterYaml(content);
  if (yaml === undefined) return {};
  const data = parse(yaml) as Record<string, unknown> | null;
  if (!data || typeof data !== "object") return {};
  const result: Frontmatter = {
    title: asString(data.title),
    description: asString(data.description),
    pubDate: asString(data.pubDate),
    category: asString(data.category),
    heroImage: asString(data.heroImage),
    draft: data.draft === true,
  };
  if (Array.isArray(data.tags)) result.tags = data.tags.map(String);
  return result;
}

export function assess(fm: Frontmatter): string {
  if (fm.draft) return "アーカイブ（draft）";
  const year = fm.pubDate ? Number(fm.pubDate.slice(0, 4)) : 0;
  const hasImage = Boolean(fm.heroImage);
  const hasDesc = Boolean(fm.description && fm.description.length > 0);
  if (year > 0 && year < 2020 && !hasImage && !hasDesc) return "更新必要";
  if (year > 0 && year < 2019) return "更新必要";
  return "公開維持";
}
