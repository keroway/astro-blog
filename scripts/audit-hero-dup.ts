/**
 * ヒーロー画像重複 / 本文冒頭の裸 URL 検出レポート CLI
 * Usage: node --experimental-strip-types scripts/audit-hero-dup.ts
 *
 * レポート出力のみ。ファイルへの書き込みは行わない (issue #650)。
 *
 * ヒーロー重複判定は「寸法一致」を粗いシグナルとし、追加でファイル内容の
 * SHA-256 ハッシュが一致するかどうかで「確実に同一画像」か
 * 「寸法だけ一致（偽陽性の可能性）」かを区別する。
 */

import fs from "node:fs";
import path from "node:path";
import {
  checkHeroDup,
  type HeroDupResult,
  parseHeroArticle,
} from "./lib/hero-dup.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const BLOG_DIR = path.join(REPO_ROOT, "src/content/blog");

type BareUrlResult = {
  file: string;
  blockIndex: number;
  url: string;
};

/** 本文の先頭 3 ブロック (空行区切り) の中の各行を見て、行全体が裸 URL の行があれば列挙する。 */
function checkBareUrls(file: string, body: string): BareUrlResult[] {
  const blocks = body
    .trim()
    .split(/\n{2,}/)
    .slice(0, 3);
  const results: BareUrlResult[] = [];
  blocks.forEach((block, i) => {
    for (const line of block.split("\n")) {
      const trimmed = line.trim();
      if (/^https?:\/\/\S+$/.test(trimmed)) {
        results.push({ file, blockIndex: i + 1, url: trimmed });
      }
    }
  });
  return results;
}

async function main() {
  const files = fs
    .readdirSync(BLOG_DIR)
    .filter((f) => f.endsWith(".mdoc") || f.endsWith(".md"))
    .sort();

  const heroDups: HeroDupResult[] = [];
  const bareUrls: BareUrlResult[] = [];

  for (const file of files) {
    const full = path.join(BLOG_DIR, file);
    const { heroImage, body } = parseHeroArticle(fs.readFileSync(full, "utf8"));

    const dup = await checkHeroDup(file, heroImage, body);
    if (dup) heroDups.push(dup);

    bareUrls.push(...checkBareUrls(file, body));
  }

  const confirmedDups = heroDups.filter((d) => d.confirmed);
  const suspectDups = heroDups.filter((d) => !d.confirmed);

  console.log(`# ヒーロー画像重複 / 裸 URL 検出レポート\n`);
  console.log(`対象: \`src/content/blog\` 全 ${files.length} 記事\n`);

  console.log(
    `## ヒーロー画像と本文 1 枚目の重複疑い (${heroDups.length} 件)\n`
  );
  console.log(
    `寸法一致で検出。SHA-256 ハッシュも一致するものは「確実に同一ファイル」、` +
      `寸法のみ一致するものは「偽陽性の可能性あり（別ファイルとして目視確認が必要）」。\n`
  );

  if (confirmedDups.length > 0) {
    console.log(`### 確実に同一ファイル (${confirmedDups.length} 件)\n`);
    console.log(`| 記事 | heroImage | 本文1枚目 | 寸法 |`);
    console.log(`|---|---|---|---|`);
    for (const d of confirmedDups) {
      console.log(
        `| ${d.file} | \`${d.heroPath}\` | \`${d.bodyImagePath}\` | ${d.heroDims} |`
      );
    }
    console.log("");
  }

  if (suspectDups.length > 0) {
    console.log(`### 寸法のみ一致（要目視確認） (${suspectDups.length} 件)\n`);
    console.log(`| 記事 | heroImage | 本文1枚目 | 寸法 |`);
    console.log(`|---|---|---|---|`);
    for (const d of suspectDups) {
      console.log(
        `| ${d.file} | \`${d.heroPath}\` | \`${d.bodyImagePath}\` | hero ${d.heroDims} / body ${d.bodyDims} |`
      );
    }
    console.log("");
  }

  console.log(`## 本文先頭3ブロック以内の裸 URL (${bareUrls.length} 件)\n`);
  console.log(`| 記事 | ブロック位置 | URL |`);
  console.log(`|---|---|---|`);
  for (const u of bareUrls) {
    console.log(`| ${u.file} | ${u.blockIndex} | ${u.url} |`);
  }
}

main();
