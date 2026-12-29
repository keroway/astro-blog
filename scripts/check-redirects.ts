// ADR 0010 の旧ブログ URL を配信環境に実際にリクエストして検証する (#1253)。
// 使い方: pnpm run check:redirects https://www.keroway.com
import { readFileSync } from "node:fs";

const base = process.argv[2];
if (!base) {
  console.error("使い方: pnpm run check:redirects <base URL>");
  process.exit(2);
}

const changed = readFileSync("docs/adr/0010-slug-mapping.tsv", "utf8")
  .split("\n")
  .filter((line) => line.trim() && !line.startsWith("#"))
  .map((line) => line.split("\t") as [string, string])
  .filter(([oldId, newSlug]) => oldId !== newSlug);

const get = async (path: string) => {
  const url = new URL(path, base);
  const res = await fetch(url, { redirect: "manual" });
  await res.body?.cancel();
  const location = res.headers.get("location");
  return {
    status: res.status,
    // 相対参照の基準はリクエスト URL (RFC 9110 §10.2.2)
    location: location ? new URL(location, url).href : null,
  };
};

const failures: string[] = [];
let checked = 0;

for (const [oldId, newSlug] of changed) {
  const path = `/blog/${encodeURIComponent(oldId)}`;
  const destination = `/blog/${newSlug}/`;
  // Location は origin・クエリまで含めて比較する
  const expected = new URL(destination, base).href;

  for (const source of [path, `${path}/`]) {
    const { status, location } = await get(source);
    checked++;
    if (status !== 308 || location !== expected) {
      failures.push(`${source}: ${status} ${location ?? ""}`);
    }
  }

  const { status } = await get(destination);
  if (status !== 200) failures.push(`${destination}: ${status} (期待 200)`);

  // 括弧を除いた別名が同じ記事へ転送されないこと
  if (/[()]/.test(path)) {
    const alias = path.replace(/[()]/g, "");
    for (const source of [alias, `${alias}/`]) {
      const { location } = await get(source);
      if (location === expected) failures.push(`${source}: 誤って一致`);
    }
  }
}

for (const failure of failures) console.error(failure);
console.log(`${checked} 件の旧 URL を検証、失敗 ${failures.length} 件`);
process.exit(failures.length > 0 ? 1 : 0);
