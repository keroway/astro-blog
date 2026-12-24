/**
 * frontmatter 補完提案 CLI
 * Usage: node --experimental-strip-types scripts/suggest-frontmatter.ts <path-to-article>
 *
 * ログイン済みの Claude Code 認証を使用。API キーは不要。
 * 出力は提案のみ。ファイルへの書き込みは行わない。
 */

import fs from "node:fs";
import path from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { parse, stringify } from "yaml";
import { BLOG_CATEGORIES, isLinkableTag } from "../src/lib/content-schema.ts";
import { extractBody, extractFrontmatterYaml } from "./lib/extract-body.ts";
import { MAX_DESCRIPTION_LENGTH } from "./lint-description-length.ts";

type Frontmatter = {
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
  pubDate?: string;
};

export function parseFrontmatter(content: string): Frontmatter {
  const yaml = extractFrontmatterYaml(content);
  if (yaml === undefined) return {};
  const data = parse(yaml) as Record<string, unknown> | null;
  if (!data || typeof data !== "object") return {};
  const result: Frontmatter = {};
  if (typeof data.title === "string") result.title = data.title;
  if (typeof data.description === "string") {
    result.description = data.description;
  }
  if (typeof data.category === "string") result.category = data.category;
  if (data.pubDate instanceof Date) {
    result.pubDate = data.pubDate.toISOString();
  } else if (typeof data.pubDate === "string") {
    result.pubDate = data.pubDate;
  }
  if (Array.isArray(data.tags)) {
    result.tags = data.tags.map(String).filter(Boolean);
  }
  return result;
}

const MIN_DESCRIPTION_LENGTH = 50;

export function isValidSuggestedDescription(description: string): boolean {
  return (
    description.length >= MIN_DESCRIPTION_LENGTH &&
    description.length <= MAX_DESCRIPTION_LENGTH
  );
}

/**
 * 提案が記事スキーマ (src/content.config.ts) を通らない理由を返す。
 * 問題がなければ undefined。
 */
export function suggestionError(s: {
  description: string;
  tags: string[];
}): string | undefined {
  if (!isValidSuggestedDescription(s.description)) {
    return `提案された description が文字数制約 (${MIN_DESCRIPTION_LENGTH}〜${MAX_DESCRIPTION_LENGTH}文字) を満たしません (${s.description.length}文字)。再実行してください。`;
  }
  const invalidTags = s.tags.filter((tag) => !isLinkableTag(tag));
  if (invalidTags.length > 0) {
    return `提案されたタグ ${invalidTags.map((tag) => JSON.stringify(tag)).join(", ")} は使えません（空文字・空白のみ・"."・".."・"/" を含む値はタグ別一覧の URL にならない）。再実行してください。`;
  }
  return undefined;
}

/** 提案ブロックを YAML としてシリアライズする（引用符・バックスラッシュ・改行を安全に扱う）。 */
export function formatSuggestionYaml(s: {
  description: string;
  tags: string[];
  category: string;
}): string {
  return stringify(
    { description: s.description, tags: s.tags, category: s.category },
    { lineWidth: 0, collectionStyle: "flow" }
  ).trimEnd();
}

export const SCHEMA = {
  type: "object" as const,
  properties: {
    description: {
      type: "string",
      minLength: MIN_DESCRIPTION_LENGTH,
      maxLength: MAX_DESCRIPTION_LENGTH,
      description: `記事の概要（${MIN_DESCRIPTION_LENGTH}〜${MAX_DESCRIPTION_LENGTH}文字、日本語）`,
    },
    tags: {
      type: "array",
      items: { type: "string" },
      description: "記事に関連するタグ（3〜7個、英数字または日本語）",
    },
    category: {
      type: "string",
      enum: [...BLOG_CATEGORIES],
      description:
        "サイトのカテゴリ（dev / hardware / tools / reading / event）から最も適切なもの",
    },
    category_note: {
      type: "string",
      description: "カテゴリの適合度が低い場合の補足メモ（任意）",
    },
  },
  required: ["description", "tags", "category"],
};

export type SuggestResult = {
  description: string;
  tags: string[];
  category: string;
  category_note?: string;
};

export async function requestSuggestion(
  prompt: string,
  queryFn: typeof query = query
): Promise<SuggestResult | null> {
  let result: SuggestResult | null = null;

  for await (const message of queryFn({
    prompt,
    options: {
      outputFormat: {
        type: "json_schema",
        schema: SCHEMA,
      },
      // 記事本文をプロンプトに埋め込むため、組み込みツールは無効にする
      tools: [],
      allowedTools: [],
      permissionMode: "dontAsk",
      settingSources: ["project"],
    },
  })) {
    if (
      message.type === "result" &&
      message.subtype === "success" &&
      message.structured_output
    ) {
      result = message.structured_output as SuggestResult;
    }
  }

  return result;
}

async function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error(
      "Usage: node --experimental-strip-types scripts/suggest-frontmatter.ts <path-to-article>"
    );
    process.exit(1);
  }

  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    console.error(`ファイルが見つかりません: ${absPath}`);
    process.exit(1);
  }

  const content = fs.readFileSync(absPath, "utf8");
  const fm = parseFrontmatter(content);
  const body = extractBody(content);

  const missingFields: string[] = [];
  if (!fm.description) missingFields.push("description");
  if (!fm.tags || fm.tags.length === 0) missingFields.push("tags");
  if (!fm.category) missingFields.push("category");

  const currentInfo = [
    fm.description && `現在の description: "${fm.description}"`,
    fm.category && `現在の category: "${fm.category}"`,
    fm.tags?.length && `現在の tags: [${fm.tags.join(", ")}]`,
  ]
    .filter(Boolean)
    .join("\n");

  const bodyPreview =
    body.length > 3000 ? `${body.slice(0, 3000)}\n（以下省略）` : body;

  const prompt = `以下は日本語技術ブログ（keroway.com）の Markdown 記事です。

タイトル: ${fm.title ?? "（未設定）"}
${currentInfo ? `\n${currentInfo}` : ""}

--- 記事本文 ---
${bodyPreview}
--- 本文終了 ---

上記の記事について、frontmatter フィールドの改善候補を提案してください。
${missingFields.length > 0 ? `欠落フィールド（必須提案）: ${missingFields.join(", ")}` : "すべてのフィールドが設定済みです。より良い候補があれば提案してください。"}

category は必ず以下のサイトカテゴリから選んでください:
${BLOG_CATEGORIES.join(", ")}

リストに完全に合うものがなければ最も近いものを選び、category_note でその旨を記してください。`;

  console.log(
    `\n📝 ${path.basename(filePath)} の frontmatter 補完提案を生成中...\n`
  );

  const result = await requestSuggestion(prompt);

  if (!result) {
    console.error(
      "提案の生成に失敗しました。`claude` コマンドでログイン済みか確認してください。"
    );
    process.exit(1);
  }

  const error = suggestionError(result);
  if (error) {
    console.error(error);
    process.exit(1);
  }

  console.log("=== frontmatter 補完提案 ===\n");
  console.log(formatSuggestionYaml(result));

  if (result.category_note) {
    console.log(`\n⚠️  カテゴリ補足: ${result.category_note}`);
  }

  if (fm.description && fm.description !== result.description) {
    console.log(`\n現在の description: "${fm.description}"`);
    console.log("→ 上記の提案への差し替えを検討してください。");
  }
  if (fm.category && fm.category !== result.category) {
    console.log(
      `\n現在の category: "${fm.category}" → 提案: "${result.category}"`
    );
  }
}

if (import.meta.main) {
  main().catch((err: unknown) => {
    console.error("エラー:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
