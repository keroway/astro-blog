import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { MAX_DESCRIPTION_LENGTH } from "../src/lib/content-schema.ts";
import { extractFrontmatterYaml } from "./lib/extract-body.ts";
import { listContentFiles } from "./lib/list-content-files.ts";

const CONTENT_DIRS = [
  path.resolve(import.meta.dirname, "../src/content/blog"),
  path.resolve(import.meta.dirname, "../src/content/works"),
];

export { MAX_DESCRIPTION_LENGTH };

type Issue = {
  file: string;
  length: number;
};

export function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return listContentFiles(dir).map((f) => path.join(dir, f));
}

export function readDescriptionLength(filePath: string): number | null {
  const content = fs.readFileSync(filePath, "utf8");
  const yaml = extractFrontmatterYaml(content);
  if (yaml === undefined) return null;
  // content-slug.test.ts の全件検査と同じく YAML マージを解決する。
  const frontmatter = parse(yaml, { merge: true }) as { description?: unknown };
  const description = frontmatter?.description;
  if (typeof description !== "string") return null;
  return description.length;
}

function main() {
  const issues: Issue[] = [];
  let totalFiles = 0;

  for (const dir of CONTENT_DIRS) {
    const files = collectFiles(dir);
    totalFiles += files.length;
    for (const file of files) {
      const length = readDescriptionLength(file);
      if (length !== null && length > MAX_DESCRIPTION_LENGTH) {
        issues.push({ file, length });
      }
    }
  }

  const relPath = (p: string) =>
    path.relative(path.resolve(import.meta.dirname, ".."), p);

  if (issues.length === 0) {
    console.log(
      `✓ description の文字数上限 (${MAX_DESCRIPTION_LENGTH}文字) 超過なし (${totalFiles} ファイル走査済み)`
    );
    process.exit(0);
  }

  console.error(
    `\n❌ description が ${MAX_DESCRIPTION_LENGTH} 文字を超えているファイルが ${issues.length} 件見つかりました:\n`
  );
  for (const issue of issues) {
    console.error(`  ${relPath(issue.file)}: ${issue.length} 文字`);
  }
  console.error(
    `\n修正方法: description を ${MAX_DESCRIPTION_LENGTH} 文字以内に短縮してください（SEO の meta description / OGP / Twitter Card にそのまま使われるため）。`
  );
  process.exit(1);
}

if (import.meta.main) main();
