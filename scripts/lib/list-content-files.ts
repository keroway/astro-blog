import fs from "node:fs";
import path from "node:path";

/**
 * dir 配下の .md / .mdoc を再帰的に列挙し、dir からの相対パス (`/` 区切り) で返す。
 * src/content.config.ts の glob と同じく、ドットで始まるファイルと
 * ディレクトリは対象にしない。
 */
export function listContentFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(md|mdoc)$/.test(e.name))
    .map((e) =>
      path
        .relative(dir, path.join(e.parentPath, e.name))
        .split(path.sep)
        .join("/")
    )
    .filter((f) => !f.split("/").some((segment) => segment.startsWith(".")))
    .sort();
}
