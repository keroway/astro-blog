/**
 * 外部ホスト画像（imgur.com / googleusercontent.com）を public/ 配下へ移設する CLI
 * Usage: node --experimental-strip-types scripts/migrate-remote-images.ts [--write] [<path-to-article>...]
 *
 * デフォルトはドライラン（対象一覧の表示のみ）。--write でダウンロード・書き換えを実行。
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  applyReplacements,
  matchBodyImages,
  type Replacement,
} from "./lib/body-images.ts";
import { listContentFiles } from "./lib/list-content-files.ts";

const BLOG_DIR = path.resolve(import.meta.dirname, "../src/content/blog");
const PUBLIC_DIR = path.resolve(import.meta.dirname, "../public");

const TARGET_HOSTS = ["imgur.com", "googleusercontent.com"];

// URL 内の丸括弧は、対応が取れていれば Markdown / Markdoc とも URL の一部になる
// (例: figure(1).png)。最初の `)` で URL を切らないよう、1段の括弧の組を許す。
// lint:alt の判定に合わせ、山括弧付き・大文字のスキーム・プロトコル相対も拾う。
const IMAGE_PATTERN =
  /!\[([^\]]*)\]\((<(?:https?:)?\/\/[^<>\n]*>|(?:https?:)?\/\/(?:[^\s()]|\([^\s()]*\))+)(?:\s+"([^"]*)")?\)/gi;

const EXT_FROM_CONTENT_TYPE: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
};

type ImageRef = {
  start: number;
  end: number;
  alt: string;
  url: string;
  title?: string;
};

function isTargetHost(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return TARGET_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

// 記法上の宛先を取得用の URL にする（山括弧を外し、プロトコル相対は HTTPS）。
function toFetchUrl(destination: string): string {
  const url = destination.replace(/^<(.*)>$/, "$1");
  return url.startsWith("//") ? `https:${url}` : url;
}

export function collectRefs(content: string, filePath: string): ImageRef[] {
  return matchBodyImages(content, IMAGE_PATTERN, filePath)
    .map((match) => {
      const [raw, alt, destination, title] = match;
      const start = match.index ?? 0;
      const url = toFetchUrl(destination);
      return { start, end: start + raw.length, alt, url, title };
    })
    .filter((ref) => isTargetHost(ref.url));
}

async function downloadImage(
  url: string
): Promise<{ buffer: Buffer; ext: string } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.error(`  ✗ ダウンロード失敗 (${res.status}): ${url}`);
      return null;
    }
    // 200 でも HTML などが返りうるので、拡張子を決められる画像形式だけ保存する。
    const contentType = res.headers.get("content-type") ?? "";
    const mediaType = contentType.split(";")[0].trim().toLowerCase();
    // constructor などの継承プロパティは対応表の値ではない。
    const ext = Object.hasOwn(EXT_FROM_CONTENT_TYPE, mediaType)
      ? EXT_FROM_CONTENT_TYPE[mediaType]
      : undefined;
    if (!ext) {
      console.error(
        `  ✗ 対応していない content-type (${contentType || "なし"}): ${url}`
      );
      return null;
    }
    const arrayBuffer = await res.arrayBuffer();
    return { buffer: Buffer.from(arrayBuffer), ext };
  } catch (error) {
    console.error(
      `  ✗ ダウンロードエラー: ${url} — ${error instanceof Error ? error.message : error}`
    );
    return null;
  }
}

function uniqueFileName(buffer: Buffer, ext: string): string {
  const hash = crypto
    .createHash("sha1")
    .update(buffer)
    .digest("hex")
    .slice(0, 12);
  return `${hash}${ext}`;
}

export async function migrateFile(
  filePath: string,
  write: boolean
): Promise<{
  file: string;
  candidates: number;
  migrated: number;
  failed: number;
}> {
  const content = fs.readFileSync(filePath, "utf8");
  const refs = collectRefs(content, filePath);

  if (refs.length === 0) {
    return { file: filePath, candidates: 0, migrated: 0, failed: 0 };
  }

  const relPath = path.relative(process.cwd(), filePath);
  console.log(`\n# ${relPath} (${refs.length} 件)`);

  const replacements: Replacement[] = [];
  let migrated = 0;
  let failed = 0;

  for (const ref of refs) {
    console.log(`  - ${ref.url}`);
    if (!write) {
      console.log(
        `    現在の alt: ${ref.alt || "(空)"}${ref.title ? ` / title: ${ref.title}` : ""}`
      );
      continue;
    }

    const downloaded = await downloadImage(ref.url);
    if (!downloaded) {
      failed++;
      continue;
    }

    const fileName = uniqueFileName(downloaded.buffer, downloaded.ext);
    const destPath = path.join(PUBLIC_DIR, fileName);
    if (!fs.existsSync(destPath)) {
      fs.writeFileSync(destPath, downloaded.buffer);
    }

    const newRef = `![${ref.alt}](/${fileName}${ref.title ? ` "${ref.title}"` : ""})`;
    replacements.push({ start: ref.start, end: ref.end, text: newRef });
    migrated++;
    console.log(`    → /${fileName}`);
  }

  if (write && migrated > 0) {
    fs.writeFileSync(
      filePath,
      applyReplacements(content, replacements),
      "utf8"
    );
  }

  return { file: filePath, candidates: refs.length, migrated, failed };
}

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const targets = args.filter((arg) => !arg.startsWith("--"));

  const files = (
    targets.length > 0
      ? targets.map((t) => path.resolve(t))
      : listContentFiles(BLOG_DIR).map((f) => path.join(BLOG_DIR, f))
  ).sort();

  let totalCandidates = 0;
  let totalMigrated = 0;
  let totalFailed = 0;
  let filesTouched = 0;

  for (const filePath of files) {
    const result = await migrateFile(filePath, write);
    if (result.candidates > 0 || result.failed > 0) filesTouched++;
    totalCandidates += result.candidates;
    totalMigrated += result.migrated;
    totalFailed += result.failed;
  }

  const movedLabel = write ? totalMigrated : totalCandidates;
  console.log(
    `\n${write ? "✓ 移設完了" : "✓ 対象一覧を表示しました（--write で実行）"}: ${filesTouched} ファイル, ${write ? "移設" : "対象"} ${movedLabel} 件, 失敗 ${totalFailed} 件`
  );

  if (totalFailed > 0) {
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
