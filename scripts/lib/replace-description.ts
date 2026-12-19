// 二重引用符・単引用符どちらで書かれた description 行も対象にする。
// YAML の行末コメント（` # todo`）が付いていても書き換える。
// トップレベルキーのインデントは最初のキー行に揃える（YAML は全キーを
// 同じ深さでインデントしても有効で、parseTitleDescription もそれを許す）。
// ネストした description（より深いインデント）は対象にしない。
function descriptionLine(frontmatter: string): RegExp {
  // 開始区切り行（---）より後で、空行・コメントでない最初の行を探す。
  const lines = frontmatter.split(/\r?\n/);
  const open = lines.findIndex((l) => /^﻿?---[ \t]*$/.test(l));
  const first = lines
    .slice(open + 1)
    .find((l) => l.trim() !== "" && !l.trim().startsWith("#"));
  const indent = /^[ \t]*/.exec(first ?? "")?.[0] ?? "";
  return new RegExp(
    `^(${indent})description:[ \\t]*(?:".*"|'.*')[ \\t]*(?:#.*)?$`,
    "m"
  );
}

// 先頭の frontmatter ブロック（開始 --- から次の --- 行まで）。
// 対象選定（stripBom 後）と揃えて先頭 BOM を許容し、置換後も BOM を保持する。
// Astro の parseFrontmatter と同じく、開始区切りの前の空行も許す。
const FRONTMATTER =
  /^﻿?(?:\s*\n)?---[ \t]*\r?\n(?:[\s\S]*?\r?\n)??---[ \t]*(?=\r?\n|$)/;

export function replaceDescription(
  content: string,
  description: string
): string {
  const frontmatter = FRONTMATTER.exec(content)?.[0];
  if (
    frontmatter === undefined ||
    !descriptionLine(frontmatter).test(frontmatter)
  ) {
    throw new Error(
      "frontmatter 内に引用符付きの description 行が見つからず書き換えできませんでした"
    );
  }
  const replaced = frontmatter.replace(
    descriptionLine(frontmatter),
    (_line, indent: string) =>
      `${indent}description: ${JSON.stringify(description)}`
  );
  return replaced + content.slice(frontmatter.length);
}
