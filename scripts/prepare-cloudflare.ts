// ビルド済みの dist/ から、比較用 Workers Static Assets の配信物を cloudflare/dist/ に作る (#1262)。
// 使い方: pnpm run build && pnpm run cf:prepare
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import {
  isolateCmsConfig,
  toHeaders,
  toRedirects,
  type VercelRules,
} from "../src/lib/cloudflare-rules.ts";
import { readPosts } from "./read-posts.ts";

const SOURCE = "dist";
const OUTPUT = "cloudflare/dist";

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};
const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8" }).trim();

if (!existsSync(`${SOURCE}/build-info.json`)) {
  fail("dist/ がない。先に pnpm run build を実行する");
}

// 配信物とコミットを対応させる。未コミットの変更が混ざると、同じものを作り直せない。
const { commit, builtAt } = JSON.parse(
  readFileSync(`${SOURCE}/build-info.json`, "utf8")
) as { commit: string; builtAt: string };
if (commit !== git("rev-parse", "HEAD")) {
  fail(`dist/ が HEAD と違うコミットのビルド: ${commit}`);
}
if (git("status", "--porcelain")) {
  fail("未コミットの変更がある。コミットしてからビルドし直す");
}

const hidden = readPosts("src/content/blog").filter(
  ({ draft, pubDate }) => draft || pubDate > new Date(builtAt)
);
const leaked = hidden.filter(({ slug }) =>
  existsSync(`${SOURCE}/blog/${slug}/index.html`)
);
if (leaked.length > 0) {
  fail(`非公開の記事が dist/ にある: ${leaked.map((p) => p.slug).join(", ")}`);
}

rmSync(OUTPUT, { recursive: true, force: true });
cpSync(SOURCE, OUTPUT, { recursive: true });

const rules = JSON.parse(readFileSync("vercel.json", "utf8")) as VercelRules;
writeFileSync(`${OUTPUT}/_redirects`, toRedirects(rules));
writeFileSync(`${OUTPUT}/_headers`, toHeaders(rules, { noindex: true }));
const cmsConfig = `${OUTPUT}/admin/config.yml`;
writeFileSync(cmsConfig, isolateCmsConfig(readFileSync(cmsConfig, "utf8")));

// 成果物の識別情報。パスと内容の両方から求める。
const files = readdirSync(OUTPUT, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => `${entry.parentPath}/${entry.name}`)
  .sort();
const digest = createHash("sha256");
for (const file of files) {
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
  digest.update(`${hash}  ${file.slice(OUTPUT.length)}\n`);
}

console.log(`commit: ${commit}`);
console.log(`builtAt: ${builtAt}`);
console.log(`files: ${files.length}`);
console.log(`sha256: ${digest.digest("hex")}`);
