import fs from "node:fs";
import path from "node:path";
import { BLOG_CATEGORIES } from "../src/lib/content-schema.ts";
import { assess, parseFrontmatter } from "./lib/audit-blog.ts";

const BLOG_DIR = path.resolve(import.meta.dirname, "../src/content/blog");
const OUTPUT_FILE = path.resolve(
  import.meta.dirname,
  "../docs/content-audit.md"
);

const files = fs
  .readdirSync(BLOG_DIR)
  .filter((f) => f.endsWith(".md") || f.endsWith(".mdoc"))
  .sort();

const rows: Array<{
  slug: string;
  title: string;
  pubDate: string;
  category: string;
  hasHero: string;
  assessment: string;
}> = [];

for (const file of files) {
  const content = fs.readFileSync(path.join(BLOG_DIR, file), "utf8");
  const fm = parseFrontmatter(content);
  const slug = file.replace(/\.(md|mdoc)$/, "");
  rows.push({
    slug,
    // YAML 解析後のタイトルは改行を含みうる。表の行が割れないよう単一行にする
    title: (fm.title ?? "（タイトル未設定）").replace(/\s*\r?\n\s*/g, " "),
    pubDate: fm.pubDate ?? "不明",
    category: fm.category ?? "（未設定）",
    hasHero: fm.heroImage ? "あり" : "なし",
    assessment: assess(fm),
  });
}

const categories = [
  ...new Set(rows.map((r) => r.category).filter((c) => c !== "（未設定）")),
].sort();

const summary = {
  total: rows.length,
  公開維持: rows.filter((r) => r.assessment === "公開維持").length,
  更新必要: rows.filter((r) => r.assessment === "更新必要").length,
  アーカイブ: rows.filter((r) => r.assessment.startsWith("アーカイブ")).length,
};

const lines: string[] = [
  "# コンテンツ棚卸しレポート",
  "",
  `> 生成日時: ${new Date().toLocaleDateString("ja-JP")} / 記事数: ${summary.total}`,
  "",
  "## サマリー",
  "",
  `| 判定 | 件数 |`,
  `|------|------|`,
  `| 公開維持 | ${summary.公開維持} |`,
  `| 更新必要 | ${summary.更新必要} |`,
  `| アーカイブ | ${summary.アーカイブ} |`,
  `| 合計 | ${summary.total} |`,
  "",
  "## 正規カテゴリ集合",
  "",
  "記事で使われている category の一覧（#91 category 統一の基盤）:",
  "",
  "```",
  ...categories.map((c) => `- ${c}`),
  "```",
  "",
  `> **推奨正規カテゴリ**: ${BLOG_CATEGORIES.map((c) => `\`${c}\``).join(", ")}`,
  "",
  "## 記事一覧",
  "",
  "| slug | タイトル | 公開日 | カテゴリ | ヒーロー画像 | 判定 |",
  "|------|---------|--------|---------|------------|------|",
  ...rows.map(
    (r) =>
      `| ${r.slug} | ${r.title} | ${r.pubDate} | ${r.category} | ${r.hasHero} | ${r.assessment} |`
  ),
];

fs.writeFileSync(OUTPUT_FILE, lines.join("\n"), "utf8");
console.log(`✓ ${OUTPUT_FILE} に ${rows.length} 件を出力しました`);
console.log(
  `  公開維持: ${summary.公開維持}, 更新必要: ${summary.更新必要}, アーカイブ: ${summary.アーカイブ}`
);
