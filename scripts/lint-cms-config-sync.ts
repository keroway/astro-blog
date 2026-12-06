import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { BLOG_CATEGORIES, WORKS_STATUSES } from "../src/lib/content-schema.ts";
import { MAX_DESCRIPTION_LENGTH } from "./lint-description-length.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const CONFIG_PATH = path.join(ROOT, "public/admin/config.yml");
const CONFIG_REL = path.relative(ROOT, CONFIG_PATH);
const SCHEMA_REL = path.relative(
  ROOT,
  path.join(ROOT, "src/lib/content-schema.ts")
);

type Problem = { message: string };

function findCollectionField(
  config: unknown,
  collectionName: string,
  fieldName: string
): { options: Array<{ value: string }> } | undefined {
  const collections = (config as { collections?: unknown[] })?.collections;
  if (!Array.isArray(collections)) return undefined;
  const collection = collections.find(
    (c) => (c as { name?: string })?.name === collectionName
  ) as { fields?: unknown[] } | undefined;
  if (!collection || !Array.isArray(collection.fields)) return undefined;
  return collection.fields.find(
    (f) => (f as { name?: string })?.name === fieldName
  ) as { options: Array<{ value: string }> } | undefined;
}

const CONTENT_CONFIG_PATH = path.join(ROOT, "src/content.config.ts");
const CONTENT_CONFIG_REL = path.relative(ROOT, CONTENT_CONFIG_PATH);

/** content.config.ts の description が両コレクションで共有定数を参照しているか */
export function computeSchemaMaxProblems(contentConfigText: string): Problem[] {
  // コメント内の記述で一致数を水増しできないよう、コメントを除去してから検査する
  const code = contentConfigText
    .replace(/^\s*\/\*[\s\S]*?\*\//gm, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
  const definitions = code.match(/\bdescription\s*:/g) ?? [];
  const shared =
    code.match(
      /\bdescription\s*:\s*z\.string\(\)\.max\(MAX_DESCRIPTION_LENGTH\)/g
    ) ?? [];
  if (definitions.length === 2 && shared.length === 2) return [];
  return [
    {
      message: `${CONTENT_CONFIG_REL} の blog / works の description が z.string().max(MAX_DESCRIPTION_LENGTH) になっていません（${SCHEMA_REL} の共有定数と不一致になりえます）`,
    },
  ];
}

export function computeProblems(
  configText: string,
  blogCategories: readonly string[] = BLOG_CATEGORIES,
  worksStatuses: readonly string[] = WORKS_STATUSES
): Problem[] {
  const config = parse(configText);
  const problems: Problem[] = [];

  const checks: Array<{
    collection: string;
    field: string;
    schemaValues: readonly string[];
    schemaLabel: string;
  }> = [
    {
      collection: "blog",
      field: "category",
      schemaValues: blogCategories,
      schemaLabel: "BLOG_CATEGORIES",
    },
    {
      collection: "works",
      field: "status",
      schemaValues: worksStatuses,
      schemaLabel: "WORKS_STATUSES",
    },
  ];

  for (const check of checks) {
    const field = findCollectionField(config, check.collection, check.field);
    if (!field) {
      problems.push({
        message: `${CONFIG_REL} の collections[${check.collection}] に ${check.field} フィールドが見つかりません`,
      });
      continue;
    }
    const configValues = field.options.map((o) => o.value);
    const configSet = new Set(configValues);
    const schemaSet = new Set(check.schemaValues);

    for (const value of check.schemaValues) {
      if (!configSet.has(value)) {
        problems.push({
          message: `${SCHEMA_REL} の ${check.schemaLabel} に含まれる "${value}" が ${CONFIG_REL} の ${check.collection}.${check.field}.options に見つかりません（欠落）`,
        });
      }
    }
    for (const value of configValues) {
      if (!schemaSet.has(value)) {
        problems.push({
          message: `${CONFIG_REL} の ${check.collection}.${check.field}.options に含まれる "${value}" が ${SCHEMA_REL} の ${check.schemaLabel} に見つかりません（余剰）`,
        });
      }
    }
  }

  problems.push(...computeDescriptionProblems(config));

  return problems;
}

function computeDescriptionProblems(config: unknown): Problem[] {
  const problems: Problem[] = [];
  for (const collection of ["blog", "works"]) {
    const field = findCollectionField(config, collection, "description") as
      | { pattern?: unknown }
      | undefined;
    const source = Array.isArray(field?.pattern) ? field.pattern[0] : undefined;
    const regex = typeof source === "string" ? new RegExp(source) : undefined;
    const accepts = (length: number) => regex?.test("あ".repeat(length));
    // 上限ちょうど・上限超過に加え、上限未満の代表値も受理されることを確認する
    // （最小長制限が混入した退行を検出するため）
    const acceptedLengths = [
      0,
      1,
      Math.floor(MAX_DESCRIPTION_LENGTH / 2),
      MAX_DESCRIPTION_LENGTH - 1,
      MAX_DESCRIPTION_LENGTH,
    ];
    // 複数行の概要も受理されることを確認する（単一行に制限する設定変更の検出）
    const multiline = (length: number) => {
      const head = Math.floor((length - 1) / 2);
      return `${"あ".repeat(head)}\n${"い".repeat(length - 1 - head)}`;
    };
    if (
      !acceptedLengths.every(accepts) ||
      accepts(MAX_DESCRIPTION_LENGTH + 1) ||
      !regex?.test(multiline(MAX_DESCRIPTION_LENGTH)) ||
      regex?.test(multiline(MAX_DESCRIPTION_LENGTH + 1))
    ) {
      problems.push({
        message: `${CONFIG_REL} の ${collection}.description.pattern が ${MAX_DESCRIPTION_LENGTH} 文字以内のみを許可する設定になっていません（${SCHEMA_REL} / content.config.ts の max と不一致）`,
      });
    }
  }
  return problems;
}

function main() {
  const configText = fs.readFileSync(CONFIG_PATH, "utf8");
  const problems = [
    ...computeProblems(configText),
    ...computeSchemaMaxProblems(fs.readFileSync(CONTENT_CONFIG_PATH, "utf8")),
  ];

  if (problems.length === 0) {
    console.log(
      `✓ ${CONFIG_REL} のカテゴリ/ステータス選択肢は ${SCHEMA_REL} と一致しています`
    );
    process.exit(0);
  }

  console.error(
    `\n❌ ${CONFIG_REL} と ${SCHEMA_REL} のカテゴリ/ステータス選択肢に ${problems.length} 件の乖離が見つかりました:\n`
  );
  for (const p of problems) {
    console.error(`  ${p.message}`);
  }
  console.error(
    `\n修正方法: ${CONFIG_REL} の options 一覧と ${SCHEMA_REL} の定数を突き合わせて一致させてください。`
  );
  process.exit(1);
}

if (import.meta.main) main();
