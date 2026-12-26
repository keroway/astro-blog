/**
 * 本番ビルドから呼ぶ記事 ID の衝突検査。astro.config.mjs が読み込む。
 * generateId はファイルを 1 つずつしか見られず、本番ビルドは unit test を
 * 実行しないため、ビルド開始時にまとめて調べる。
 */
import fs from "node:fs";
import path from "node:path";
import { listContentFiles } from "../../scripts/lib/list-content-files.ts";
import { type ContentCollection, findSlugCollisions } from "./content-slug.ts";

const COLLECTIONS: ContentCollection[] = ["blog", "works"];

/**
 * contentDir/{blog,works} に拡張子違いの同名ファイルがあれば例外にする。
 * 記事 ID はコレクションごとなので、コレクション間の同名は許可する。
 */
export function assertNoSlugCollisions(contentDir: string): void {
  const groups = COLLECTIONS.flatMap((collection) => {
    const dir = path.join(contentDir, collection);
    // 記事が 0 件のディレクトリは git に残らないので、無ければ衝突なしとする。
    if (!fs.existsSync(dir)) return [];
    return findSlugCollisions(listContentFiles(dir)).map((files) =>
      files.map((file) => path.join(dir, file)).join(" と ")
    );
  });
  if (groups.length > 0) {
    throw new Error(
      `記事 ID が衝突しています。どちらかのファイル名を変えてください: ${groups.join(" / ")}`
    );
  }
}
