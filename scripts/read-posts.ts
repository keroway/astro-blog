// 予約公開の判定に使う、記事の公開予定の読み込み。
// `node --experimental-strip-types` で読み込むため、型消去できない構文を足さないこと。
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { slugFromFile } from "../src/lib/content-slug.ts";
import type { PostSchedule } from "../src/lib/publish-check.ts";
import { extractFrontmatterYaml } from "./lib/extract-body.ts";
import { listContentFiles } from "./lib/list-content-files.ts";

export function readPosts(dir: string): PostSchedule[] {
  return listContentFiles(dir).map((file) => {
    const source = readFileSync(`${dir}/${file}`, "utf8");
    // content-slug.test.ts の全件検査と同じく YAML マージを解決する。
    const data = parse(extractFrontmatterYaml(source) ?? "", { merge: true });
    const pubDate = new Date(data?.pubDate);
    if (Number.isNaN(pubDate.valueOf())) {
      throw new Error(`${file}: pubDate を読めない`);
    }
    return { slug: slugFromFile(file), draft: data.draft === true, pubDate };
  });
}
