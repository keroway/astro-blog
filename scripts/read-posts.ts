// 予約公開の判定に使う、記事の公開予定の読み込み。
// `node --experimental-strip-types` で読み込むため、型消去できない構文を足さないこと。
import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { slugFromFile } from "../src/lib/content-slug.ts";
import type { PostSchedule } from "../src/lib/publish-check.ts";

export function readPosts(dir: string): PostSchedule[] {
  return readdirSync(dir)
    .filter((file) => /\.(md|mdoc)$/.test(file) && !file.startsWith("."))
    .map((file) => {
      const source = readFileSync(`${dir}/${file}`, "utf8");
      // BOM 付きの記事があるため、先頭の BOM を許容する。
      const frontmatter = source.match(/^﻿?---\r?\n([\s\S]*?)\r?\n---/)?.[1];
      const data = parse(frontmatter ?? "");
      const pubDate = new Date(data?.pubDate);
      if (Number.isNaN(pubDate.valueOf())) {
        throw new Error(`${file}: pubDate を読めない`);
      }
      return { slug: slugFromFile(file), draft: data.draft === true, pubDate };
    });
}
