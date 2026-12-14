// 予約公開の要否判定と、本番への反映確認 (ADR 0024)。配信先には依存しない。
// 使い方:
//   node --experimental-strip-types scripts/scheduled-publish.ts needed <base URL>
//   node --experimental-strip-types scripts/scheduled-publish.ts wait <base URL> <開始時刻 ISO> <commit>
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import {
  findPublishProblems,
  type Production,
  publishedAt,
} from "../src/lib/publish-check.ts";
import { readPosts } from "./read-posts.ts";

const TIMEOUT_MS = 15 * 60_000;
// ビルド側との時計のずれ。ビルドの鮮度の比較にだけ使い、公開対象の判定には使わない。
const CLOCK_SKEW_MS = 60_000;
const INTERVAL_MS = 30_000;

const [mode, base, startedAtArg, startCommit] = process.argv.slice(2);
if (!base || (mode !== "needed" && !(mode === "wait" && startCommit))) {
  console.error(
    "使い方: needed <base URL> | wait <base URL> <開始時刻> <commit>"
  );
  process.exit(2);
}

const posts = readPosts("src/content/blog");

const get = async (path: string) => {
  const res = await fetch(new URL(path, base), {
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status !== 200) {
    await res.body?.cancel();
    throw new Error(`${path}: ${res.status}`);
  }
  return res.text();
};

async function readProduction(): Promise<Production> {
  const index = await get("/sitemap-index.xml");
  const locations = (xml: string) =>
    [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) =>
      decodeURIComponent(new URL(match[1] as string).pathname)
    );
  const sitemaps = await Promise.all(locations(index).map(get));
  const entry = JSON.parse(await get("/pagefind/pagefind-entry.json"));
  return {
    buildInfo: await get("/build-info.json").then(JSON.parse, () => null),
    sitemapPaths: sitemaps.flatMap(locations),
    rss: await get("/rss.xml"),
    indexedPages: Object.values<{ page_count: number }>(entry.languages).reduce(
      (total, language) => total + language.page_count,
      0
    ),
  };
}

const isAncestor = (ancestor: string, commit: string) => {
  try {
    execFileSync("git", ["fetch", "--quiet", "origin", "main"]);
    execFileSync("git", ["merge-base", "--is-ancestor", ancestor, commit]);
    return true;
  } catch {
    return false;
  }
};

async function problemsNow(now: Date, since?: Date): Promise<string[]> {
  try {
    const production = await readProduction();
    const problems = findPublishProblems(posts, production, { now, since });
    const commit = production.buildInfo?.commit;
    if (startCommit && !(commit && isAncestor(startCommit, commit))) {
      problems.push(`本番のコミットが古いか不明: ${commit ?? "なし"}`);
    }
    if (problems.length > 0) return problems;
    for (const { slug } of publishedAt(posts, now)) {
      await get(`/blog/${slug}/`);
    }
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}

if (mode === "needed") {
  const problems = await problemsNow(new Date());
  console.log(problems.length > 0 ? problems.join("\n") : "反映済み");
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `needed=${problems.length > 0}\n`
    );
  }
} else {
  const startedAt = new Date(startedAtArg as string);
  const since = new Date(startedAt.valueOf() - CLOCK_SKEW_MS);
  const deadline = Date.now() + TIMEOUT_MS;
  let problems = await problemsNow(startedAt, since);
  while (problems.length > 0 && Date.now() < deadline) {
    console.log(`未反映 (${problems.length} 件): ${problems[0]}`);
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
    problems = await problemsNow(startedAt, since);
  }
  if (problems.length > 0) {
    console.error(`公開を確認できない:\n${problems.join("\n")}`);
    process.exit(1);
  }
  console.log("公開を確認した");
}
