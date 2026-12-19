/**
 * alt テキスト一括補完 CLI（ローカル画像のみ対象）
 * Usage: node --experimental-strip-types scripts/backfill-alt-text.ts [--write] [<path-to-article>...]
 *
 * ログイン済みの Claude Code 認証を使用。API キーは不要。
 * デフォルトは提案の表示のみ。--write で frontmatter/本文へ書き込み。
 * 対象: alt が空 / 4 文字未満 / "enter image description here" のようなプレースホルダの
 *       ローカル画像参照（public/ 配下）。リモート URL は対象外。
 */

import fs from "node:fs";
import path from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import {
  applyReplacements,
  matchBodyImages,
  type Replacement,
} from "./lib/body-images.ts";
import { extractBody } from "./lib/extract-body.ts";
import { listContentFiles } from "./lib/list-content-files.ts";
import { stripBom } from "./lib/strip-bom.ts";
import { decideExitCode } from "./suggest-alt.ts";

const BLOG_DIR = path.resolve(import.meta.dirname, "../src/content/blog");
const PUBLIC_DIR = path.resolve(import.meta.dirname, "../public");

const MIN_ALT_LENGTH = 4;
const PLACEHOLDER_ALTS = new Set([
  "enter image description here",
  "image",
  "img",
  "sample",
  "update",
]);

// URL 内の丸括弧は、対応が取れていれば URL の一部になる (例: figure(1).png)。
// 最初の `)` で URL を切らないよう、1段の括弧の組を許す。
const IMAGE_PATTERN =
  /!\[([^\]]*)\]\(((?:[^\s()]|\([^\s()]*\))+)(?:\s+"([^"]*)")?\)/g;

const MEDIA_TYPE_MAP: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

const SCHEMA = {
  type: "object" as const,
  properties: {
    alt: {
      type: "string",
      description:
        "画像の alt テキスト候補（日本語・簡潔・画像内容と記事文脈を反映、20〜60文字程度・80文字以内）",
    },
  },
  required: ["alt"],
};

type ImageRef = {
  line: number;
  alt: string;
  src: string;
  title?: string;
  start: number;
  end: number;
};

function isBadAlt(alt: string): boolean {
  const trimmed = alt.trim();
  return (
    trimmed.length < MIN_ALT_LENGTH ||
    PLACEHOLDER_ALTS.has(trimmed.toLowerCase()) ||
    /^\d+$/.test(trimmed)
  );
}

function parseFrontmatterTitle(content: string): string {
  const match = stripBom(content).match(
    /^---\r?\n[\s\S]*?^title:\s*["']?(.+?)["']?\s*$/m
  );
  return match ? match[1].trim() : "";
}

export function collectImageRefs(
  content: string,
  filePath: string
): ImageRef[] {
  return matchBodyImages(content, IMAGE_PATTERN, filePath).map((match) => {
    const start = match.index ?? 0;
    return {
      line: content.slice(0, start).split("\n").length,
      alt: match[1].trim(),
      src: match[2].trim(),
      title: match[3],
      start,
      end: start + match[0].length,
    };
  });
}

function resolveLocalPath(src: string, publicDir: string): string | null {
  if (!src.startsWith("/")) return null;
  const abs = path.resolve(publicDir, `.${src}`);
  // `/../` で public の外を指す参照は読まない（画像は Agent SDK へ送られる）。
  return abs.startsWith(`${publicDir}${path.sep}`) ? abs : null;
}

type BackfillOptions = {
  write: boolean;
  queryFn?: typeof query;
  publicDir?: string;
};

async function suggestAlt(
  imgPath: string,
  mediaType: string,
  title: string,
  bodyPreview: string,
  contextLine: string,
  queryFn: typeof query
): Promise<string | null> {
  const imgBase64 = fs.readFileSync(imgPath, "base64");

  async function* makePrompt() {
    yield {
      type: "user" as const,
      parent_tool_use_id: null,
      message: {
        role: "user" as const,
        content: [
          {
            type: "text" as const,
            text: `以下は日本語技術ブログ（keroway.com）の記事に埋め込まれた画像です。

記事タイトル: ${title || "（未設定）"}
画像が登場する行の文脈: ${contextLine}

--- 記事本文（抜粋）---
${bodyPreview}
--- 本文終了 ---

この画像に対して、視覚障害者向けのスクリーンリーダーで読み上げられる alt テキストを日本語で提案してください。
- 画像の内容を具体的かつ簡潔に説明する
- 記事の文脈に沿った表現を使う
- 20〜60文字程度、長くても80文字以内に収める
- 一文ではなく短い語句・フレーズを優先する
- 「〜の画像」「〜を示す図」のような冗長な接尾辞は不要`,
          },
          {
            type: "image" as const,
            source: {
              type: "base64" as const,
              media_type: mediaType as
                | "image/jpeg"
                | "image/png"
                | "image/gif"
                | "image/webp",
              data: imgBase64,
            },
          },
        ],
      },
    };
  }

  let alt: string | null = null;

  for await (const message of queryFn({
    prompt: makePrompt(),
    options: {
      outputFormat: {
        type: "json_schema",
        schema: SCHEMA,
      },
      tools: [],
      allowedTools: [],
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      settingSources: ["project"],
    },
  })) {
    if (
      message.type === "result" &&
      message.subtype === "success" &&
      message.structured_output
    ) {
      alt = String(
        (message.structured_output as { alt?: string }).alt ?? ""
      ).trim();
    }
  }

  return alt || null;
}

async function processFile(
  filePath: string,
  { write, queryFn = query, publicDir = PUBLIC_DIR }: BackfillOptions
): Promise<{ updated: number; skipped: number; failed: number }> {
  const content = fs.readFileSync(filePath, "utf8");
  const title = parseFrontmatterTitle(content);
  const body = extractBody(content);
  const bodyPreview =
    body.length > 2000 ? `${body.slice(0, 2000)}\n（以下省略）` : body;
  const contentLines = content.split("\n");

  const refs = collectImageRefs(content, filePath).filter((ref) =>
    isBadAlt(ref.alt)
  );
  if (refs.length === 0) return { updated: 0, skipped: 0, failed: 0 };

  const relPath = path.relative(process.cwd(), filePath);
  console.log(`\n# ${relPath} (${refs.length} 件)`);

  const replacements: Replacement[] = [];
  let updatedCount = 0;
  let skipped = 0;
  let failed = 0;

  for (const ref of refs) {
    if (ref.src.startsWith("http://") || ref.src.startsWith("https://")) {
      console.log(`  - ${ref.src} → (リモート画像: スキップ)`);
      skipped++;
      continue;
    }

    const absImg = resolveLocalPath(ref.src, publicDir);
    if (!absImg || !fs.existsSync(absImg)) {
      console.log(
        `  - ${ref.src} → (ファイル未検出または public 外: スキップ)`
      );
      skipped++;
      continue;
    }

    const ext = path.extname(ref.src).toLowerCase();
    const mediaType = MEDIA_TYPE_MAP[ext];
    if (!mediaType) {
      console.log(`  - ${ref.src} → (未対応拡張子 ${ext}: スキップ)`);
      skipped++;
      continue;
    }

    const contextLine = contentLines[ref.line - 1] ?? "";
    let alt: string | null = null;
    try {
      alt = await suggestAlt(
        absImg,
        mediaType,
        title,
        bodyPreview,
        contextLine,
        queryFn
      );
    } catch (error) {
      console.log(
        `  - ${ref.src} → 生成失敗: ${error instanceof Error ? error.message : error}`
      );
      failed++;
      continue;
    }

    if (!alt) {
      console.log(`  - ${ref.src} → 生成失敗`);
      failed++;
      continue;
    }

    console.log(`  - ${ref.src} → "${alt}"`);

    if (write) {
      const newRef = `![${alt}](${ref.src}${ref.title ? ` "${ref.title}"` : ""})`;
      replacements.push({ start: ref.start, end: ref.end, text: newRef });
      updatedCount++;
    } else {
      updatedCount++;
    }
  }

  if (write && updatedCount > 0) {
    fs.writeFileSync(
      filePath,
      applyReplacements(content, replacements),
      "utf8"
    );
  }

  return { updated: updatedCount, skipped, failed };
}

/**
 * 対象ファイルを処理してサマリを表示し、終了コードを返す。
 * 判定は suggest-alt と同じ (#1303)。一部だけ失敗した場合は、
 * --write でも成功分を書き込んで 0 とし、失敗件数はサマリに出す。
 */
export async function runBackfill(
  files: string[],
  options: BackfillOptions
): Promise<number> {
  let totalUpdated = 0;
  let totalSkipped = 0;
  let totalFailed = 0;

  for (const filePath of files) {
    const result = await processFile(filePath, options);
    totalUpdated += result.updated;
    totalSkipped += result.skipped;
    totalFailed += result.failed;
  }

  const exitCode = decideExitCode({
    generated: totalUpdated,
    failed: totalFailed,
  });
  const action = options.write
    ? "alt テキストを更新しました"
    : "提案を出力しました";

  console.log(
    `\n${exitCode === 0 ? "✓" : "✗"} ${action}: ${totalUpdated} 件, 生成失敗 ${totalFailed} 件, スキップ ${totalSkipped} 件`
  );
  if (totalFailed > 0) {
    console.log("  `claude` コマンドでログイン済みか確認してください。");
  }

  return exitCode;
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

  process.exitCode = await runBackfill(files, { write });
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
