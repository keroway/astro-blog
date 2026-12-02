import { parse, stringify } from "yaml";

export const normalizeDates = (value: unknown): unknown => {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  if (Array.isArray(value)) {
    return value.map(normalizeDates);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, childValue]) => [
        key,
        normalizeDates(childValue),
      ])
    );
  }

  return value;
};

// Astro の parseFrontmatter と同じく、開始区切りの前の空行と後ろの空白・タブを許す
const OPENING = /^(?:\s*\n)?---[ \t]*\r?\n/;
const CLOSING = /(^|\r?\n)---[ \t]*(?:\r?\n|$)/;

/** frontmatter と本文を分離する。LF / CRLF / BOM 付きの入力を扱う。 */
export const splitFrontmatter = (text: string) => {
  const normalized = text.replace(/^﻿/, "");
  const opening = OPENING.exec(normalized);

  if (!opening) {
    return { frontmatter: {}, body: normalized };
  }

  const rest = normalized.slice(opening[0].length);
  const closing = CLOSING.exec(rest);

  if (!closing) {
    return { frontmatter: {}, body: normalized };
  }

  return {
    // 終了区切り直前の改行も YAML に含める。Astro の parseFrontmatter と同じ解釈にして、
    // 末尾の |+ ブロックスカラーの末尾改行数を一致させる
    frontmatter: normalizeDates(
      parse(rest.slice(0, closing.index + closing[1].length)) ?? {}
    ) as Record<string, unknown>,
    // mdocToFile が区切りの後ろに入れる空行 1 行は本文に含めない (往復で増えないように)
    body: rest.slice(closing.index + closing[0].length).replace(/^\r?\n/, ""),
  };
};

export const mdocFromFile = (text: string) => {
  const { frontmatter, body } = splitFrontmatter(text);

  return { ...frontmatter, body };
};

export const mdocToFile = (data: unknown) => {
  const { body = "", ...frontmatter } = normalizeDates(data ?? {}) as Record<
    string,
    unknown
  >;
  const yaml = stringify(frontmatter, {
    lineWidth: 100,
    sortMapEntries: false,
  });
  // 末尾の |+ ブロックスカラーは末尾改行が値の一部。閉じ区切り直前の改行は
  // Astro も splitFrontmatter も YAML に含めて読むので、補わずそのまま出力する
  return `---\n${yaml}---\n\n${body}`;
};
