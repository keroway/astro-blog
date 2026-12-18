import fs from "node:fs";
import path from "node:path";
import { type MdastNode, markdownToMdast } from "satteri";
import { listContentFiles } from "./lib/list-content-files.ts";

const CONTENT_DIRS = [
  path.resolve(import.meta.dirname, "../src/content/blog"),
  path.resolve(import.meta.dirname, "../src/content/works"),
];

// alt 内の対応した角括弧（例: ![説明 [補足 [詳細]]](src)）は Markdoc が alt の
// 一部として画像ノードにする。正規表現は再帰できないため、深さを固定して展開する。
// バックスラッシュでエスケープした文字（`\[` など）は括弧の対応に数えない。
const ALT_BRACKET_DEPTH = 5;
const ALT_BODY = (() => {
  const escaped = String.raw`\\[\s\S]`;
  let body = String.raw`(?:${escaped}|[^\[\]\\])`;
  for (let depth = 0; depth < ALT_BRACKET_DEPTH; depth++) {
    body = String.raw`(?:${escaped}|[^\[\]\\]|\[${body}*\])`;
  }
  return body;
})();
const IMAGE_INLINE_PATTERN = new RegExp(
  String.raw`!\[(${ALT_BODY}*)\]\(\s*(<[^>\n]*>|[^)\s]*)(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)`,
  "g"
);
const IMAGE_REFERENCE_PATTERN = new RegExp(
  String.raw`!\[(${ALT_BODY}*)\]\[([^\]]*)\]`,
  "g"
);
const IMAGE_SHORTCUT_PATTERN = new RegExp(
  String.raw`!\[(${ALT_BODY}+)\](?!\(|\[)`,
  "g"
);
const REFERENCE_DEFINITION_PATTERN = /^\s{0,3}\[([^\]]+)\]:\s*(\S+)/;
// URL が次の行に置かれた定義（`[label]:` だけの行 + 次行に URL）
const REFERENCE_LABEL_ONLY_PATTERN = /^\s{0,3}\[([^\]]+)\]:\s*$/;
// フェンスはリスト項目（`- ` / `1. `）や引用（`>`）の内側にも置ける。
// 開始行の前置マーカーを容器として記録し、後続行が容器を継続しなくなった時点で
// フェンスも終了したものとして扱う。
const CONTAINER_PREFIX_PATTERN =
  /^\s{0,3}(?:(>)[ \t]?|(?:[-+*]|\d{1,9}[.)])([ \t]+))/;
// バッククォートフェンスの情報文字列にバッククォートを含む行は開始行ではない (CommonMark 4.5)。
const FENCE_OPEN_PATTERN = /^\s{0,3}(`{3,}(?![^\n]*`)|~{3,})/;
const FENCE_CLOSE_PATTERN = /^\s{0,3}(`{3,}|~{3,})\s*$/;
// コードスパンは改行をまたげるが、空行（段落区切り）はまたげない。
// 開始側のバッククォート列の直前にバックスラッシュが奇数個あるとき、先頭の 1 個は
// エスケープされたリテラルでありコードスパンを開始しない（lookbehind で偶数個のみ許可）。
// 開始・終了ともバッククォート列全体の長さが一致する場合だけスパンになる (CommonMark 6.1)。
// 開始列は最大長で取り（直前が非エスケープのバッククォートなら途中開始を禁止、直後の `(?!`)`）、
// 終了列は前後にバッククォートが続かないものだけを採用する。
const INLINE_CODE_SPAN_PATTERN =
  /(?<=(?:^|[^\\`])(?:\\\\)*|(?:^|[^\\])\\(?:\\\\)*`)(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)/g;

const MIN_ALT_LENGTH = 4;
const PLACEHOLDER_ALTS = new Set([
  "enter image description here",
  "image",
  "img",
  "sample",
  "update",
]);
const TARGET_REMOTE_HOSTS = ["imgur.com", "googleusercontent.com"];

type Issue = {
  file: string;
  line: number;
  alt: string;
  src: string;
  reason: string;
  markdown: string;
};

export function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return listContentFiles(dir).map((f) => path.join(dir, f));
}

// URL 内の文字参照は Markdoc の描画時に復号される。ホスト判定に関わる記号の
// 名前付き参照と、数値参照（10 進 / 16 進）だけを復号する。
const NAMED_CHAR_REFS: Record<string, string> = {
  amp: "&",
  colon: ":",
  period: ".",
  sol: "/",
};

function decodeCharRefs(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z]+));/g,
    (match, dec?: string, hex?: string, name?: string) => {
      if (name !== undefined) return NAMED_CHAR_REFS[name] ?? match;
      const code = Number.parseInt(
        dec ?? hex ?? "",
        dec !== undefined ? 10 : 16
      );
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
  );
}

export function isTargetRemoteHost(src: string): boolean {
  const url = decodeCharRefs(src.replace(/^<(.*)>$/, "$1"));
  // スキームは大文字小文字を区別せず、プロトコル相対 (//host/...) も対象にする。
  if (!/^(?:https?:)?\/\//i.test(url)) return false;
  try {
    const host = new URL(url, "https://base.invalid").hostname;
    return TARGET_REMOTE_HOSTS.some(
      (target) => host === target || host.endsWith(`.${target}`)
    );
  } catch {
    return false;
  }
}

// 本文の `/` 始まりのパスは public/ 配下の URL としてそのまま出力されるため、
// `/src/...` はビルドが通っても本番で 404 になる (#1218)。
function isSourceTreePath(src: string): boolean {
  // バックスラッシュエスケープ (`\/src/`) も描画時に外れる (CommonMark 2.4)。
  const unescaped = src
    .replace(/^<(.*)>$/, "$1")
    .replace(/\\([!-/:-@[-`{-~])/g, "$1");
  return decodeCharRefs(unescaped).startsWith("/src/");
}

export function altIssueReason(alt: string, src: string): string | null {
  if (isSourceTreePath(src)) return "本番で表示できない /src/ 参照の画像";
  const trimmed = alt.trim();
  if (trimmed.length < MIN_ALT_LENGTH)
    return `alt が ${MIN_ALT_LENGTH} 文字未満`;
  if (PLACEHOLDER_ALTS.has(trimmed.toLowerCase())) return "プレースホルダ alt";
  if (/^\d+$/.test(trimmed)) return "数値のみの alt";
  if (isTargetRemoteHost(src))
    return "外部ホスト画像（imgur/googleusercontent）";
  return null;
}

// コードスパンは見出し・水平線などのブロック境界をまたげない (CommonMark 6.1)。
const BLOCK_BOUNDARY_LINE_PATTERN =
  /^ {0,3}(?:#{1,6}(?:[ \t]|$)|([-*_])(?:[ \t]*\1){2,}[ \t]*$)/;

// cursor 以降で最初に始まる実画像（インライン形式 / 参照形式）を返す。
function findNextImage(text: string, cursor: number): RegExpExecArray | null {
  let first: RegExpExecArray | null = null;
  for (const pattern of [IMAGE_INLINE_PATTERN, IMAGE_REFERENCE_PATTERN]) {
    pattern.lastIndex = cursor;
    let image = pattern.exec(text);
    while (
      image !== null &&
      (isEscaped(text, image.index) || /\n[ \t]*\n/.test(image[0]))
    ) {
      image = pattern.exec(text);
    }
    if (image !== null && (first === null || image.index < first.index)) {
      first = image;
    }
  }
  return first;
}

function maskChunk(text: string): string {
  let result = "";
  let cursor = 0;
  for (;;) {
    INLINE_CODE_SPAN_PATTERN.lastIndex = cursor;
    const span = INLINE_CODE_SPAN_PATTERN.exec(text);
    if (span === null) break;
    // alt 内のバッククォート対は alt の文字であり、コードスパンではない。
    // 先に始まる実画像の範囲に入るスパンは空白化せず、画像の終端から再開する。
    const image = findNextImage(text, cursor);
    if (
      image !== null &&
      image.index < span.index &&
      span.index < image.index + image[0].length
    ) {
      result += text.slice(cursor, image.index + image[0].length);
      cursor = image.index + image[0].length;
      continue;
    }
    result += text.slice(cursor, span.index) + span[0].replace(/[^\n]/g, " ");
    cursor = span.index + span[0].length;
  }
  return result + text.slice(cursor);
}

// 改行は残して空白化する（行番号の算出が元の行オフセットに依存するため）。
export function maskInlineCodeSpans(text: string): string {
  const chunks: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length > 0) chunks.push(maskChunk(current.join("\n")));
    current = [];
  };
  for (const line of text.split("\n")) {
    if (BLOCK_BOUNDARY_LINE_PATTERN.test(line)) {
      flush();
      chunks.push(maskChunk(line));
    } else {
      current.push(line);
    }
  }
  flush();
  return chunks.join("\n");
}

// `\!` のようにバックスラッシュ奇数個でエスケープされた `!` は画像記法にならない。
export function isEscaped(text: string, position: number): boolean {
  let count = 0;
  for (let i = position - 1; i >= 0 && text[i] === "\\"; i--) count++;
  return count % 2 === 1;
}

type Container = { kind: "quote" } | { kind: "list"; indent: number };
type FenceOpen = { char: string; length: number; containers: Container[] };

function parseFenceOpen(line: string): FenceOpen | null {
  const containers: Container[] = [];
  let rest = line;
  for (;;) {
    const prefix = rest.match(CONTAINER_PREFIX_PATTERN);
    if (!prefix) break;
    if (prefix[1] === ">") {
      containers.push({ kind: "quote" });
    } else {
      const spaces = prefix[2].length > 4 ? 1 : prefix[2].length;
      const indent = prefix[0].length - prefix[2].length + spaces;
      containers.push({ kind: "list", indent });
      rest = rest.slice(prefix[0].length - prefix[2].length + spaces);
      continue;
    }
    rest = rest.slice(prefix[0].length);
  }
  const fence = rest.match(FENCE_OPEN_PATTERN);
  if (!fence) return null;
  return { char: fence[1][0], length: fence[1].length, containers };
}

// 行が容器を継続していれば容器分を除いた残りを返す。継続していなければ null。
function stripContainers(line: string, containers: Container[]): string | null {
  let rest = line;
  for (const container of containers) {
    if (container.kind === "quote") {
      const m = rest.match(/^\s{0,3}>[ \t]?/);
      if (!m) return null;
      rest = rest.slice(m[0].length);
    } else {
      if (rest.trim() === "") continue;
      const leading = (rest.match(/^ */) as RegExpMatchArray)[0].length;
      if (leading < container.indent) return null;
      rest = rest.slice(container.indent);
    }
  }
  return rest;
}

function findFencedCodeLines(lines: string[]): boolean[] {
  const inCode: boolean[] = [];
  let open: FenceOpen | null = null;
  for (const line of lines) {
    if (open !== null) {
      const rest = stripContainers(line, open.containers);
      if (rest !== null) {
        inCode.push(true);
        const close = rest.match(FENCE_CLOSE_PATTERN);
        if (
          close &&
          close[1][0] === open.char &&
          close[1].length >= open.length
        ) {
          open = null;
        }
        continue;
      }
      // 容器が終わった行でフェンスも終了し、その行は通常行として再判定する
      open = null;
    }
    open = parseFenceOpen(line);
    inCode.push(open !== null);
  }
  return inCode;
}

// .md は Astro の Markdown レンダラー (satteri) がインデント付きコードを pre にする。
// 段落の継続行・リストの字下げとの区別はブロック構造に依存するため、同じパーサーの
// code ノードが占める行を返す（.mdoc は同じ字下げでも画像になるので呼ばない）。
function findMarkdownCodeLines(body: string): Set<number> {
  const codeLines = new Set<number>();
  const visit = (node: MdastNode) => {
    if (node.type === "code" && node.position) {
      const { start, end } = node.position;
      for (let line = start.line; line <= end.line; line++) {
        codeLines.add(line - 1);
      }
    }
    if ("children" in node) {
      for (const child of node.children) visit(child as MdastNode);
    }
  };
  visit(markdownToMdast(body) as MdastNode);
  return codeLines;
}

// .md の alt は satteri が文字参照・強調・エスケープを解釈した文字列として描画される
// （例: `![**猫**](src)` の alt は「猫」）。原文ではなく同じパーサーの画像ノードの
// alt で判定する。.mdoc は Markdoc が alt を原文のまま出すので呼ばない。
function renderedMarkdownAlt(rawAlt: string): string {
  const findImage = (node: MdastNode): MdastNode | undefined => {
    if (node.type === "image") return node;
    if (!("children" in node)) return undefined;
    for (const child of node.children) {
      const image = findImage(child as MdastNode);
      if (image) return image;
    }
    return undefined;
  };
  const image = findImage(markdownToMdast(`![${rawAlt}](/x)`) as MdastNode) as
    | { alt?: string | null }
    | undefined;
  return image?.alt ?? rawAlt;
}

const HTML_IMG_TAG_PATTERN = /<img(?=[\s/>])(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
const HTML_ATTR_PATTERN =
  /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

// img タグの属性を小文字名で返す。値のない属性は空文字列。
function parseHtmlAttributes(tag: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const inner = tag.replace(/^<img/i, "").replace(/\/?>$/, "");
  for (const m of inner.matchAll(HTML_ATTR_PATTERN)) {
    const name = m[1].toLowerCase();
    if (!attrs.has(name)) {
      attrs.set(name, decodeCharRefs(m[2] ?? m[3] ?? m[4] ?? ""));
    }
  }
  return attrs;
}

type HtmlImage = { line: number; alt: string; src: string; tag: string };

// .md 本文に直接書かれた HTML の img 要素を返す（line は body 内の 0 始まりの行）。
// Markdown の AST の html ノードだけを見るので、コードブロック・インラインコード・
// HTML コメント内のタグは含まれない。alt 属性が無い img は空 alt として扱う。
function findMarkdownHtmlImages(body: string): HtmlImage[] {
  const images: HtmlImage[] = [];
  const visit = (node: MdastNode) => {
    if (node.type === "html" && node.position) {
      const value = (node as { value: string }).value;
      if (!value.startsWith("<!--")) {
        for (const m of value.matchAll(HTML_IMG_TAG_PATTERN)) {
          const attrs = parseHtmlAttributes(m[0]);
          const before = value.slice(0, m.index);
          images.push({
            line: node.position.start.line - 1 + before.split("\n").length - 1,
            alt: attrs.get("alt") ?? "",
            src: attrs.get("src") ?? "",
            tag: m[0].replace(/\s*\n\s*/g, " "),
          });
        }
      }
    }
    if ("children" in node) {
      for (const child of node.children) visit(child as MdastNode);
    }
  };
  visit(markdownToMdast(body) as MdastNode);
  return images;
}

function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

// 山括弧付き宛先は空白を含められるため閉じ山括弧まで、それ以外は最初の空白まで
function extractDestination(text: string): string {
  const angle = text.match(/^<[^>\n]*>/);
  return angle ? angle[0] : text.split(/\s+/)[0];
}

// 宛先の後ろが空、または同じ行で完結するタイトルだけなら宛先を返す (CommonMark 4.7)。
// それ以外の語が続く行は参照定義ではなく段落なので null。
const DEFINITION_TITLE_PATTERN =
  /^(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\))$/;

function parseDefinitionTarget(text: string): string | null {
  const dest = extractDestination(text);
  const rest = text.slice(dest.length);
  if (rest.trim() === "") return dest;
  if (!/^\s/.test(rest)) return null;
  return DEFINITION_TITLE_PATTERN.test(rest.trim()) ? dest : null;
}

// 引用・リスト項目内の参照定義も Markdoc は解決するため、
// 行頭の引用 / リストマーカー（入れ子含む）を除く。
function stripQuoteMarkers(line: string): string {
  let rest = line;
  for (;;) {
    const prefix = rest.match(CONTAINER_PREFIX_PATTERN);
    if (!prefix) return rest;
    rest = rest.slice(prefix[0].length);
  }
}

// 行頭の容器マーカーの引用の深さと、リスト項目マーカーの有無
function containerInfo(line: string): { quoteDepth: number; list: boolean } {
  let rest = line;
  let quoteDepth = 0;
  let list = false;
  for (;;) {
    const prefix = rest.match(CONTAINER_PREFIX_PATTERN);
    if (!prefix) return { quoteDepth, list };
    if (prefix[1] === ">") quoteDepth++;
    else list = true;
    rest = rest.slice(prefix[0].length);
  }
}

// start 行から始まる宛先を返す。タイトルは複数行にわたれるが空行はまたげないため、
// 閉じるまで後続行を連結して検証する。end は定義が終わる行。
// head は定義行の `[label]:` より後ろ（宛先が次行なら空）。
function parseFollowingTarget(
  lines: string[],
  inCode: boolean[],
  start: number,
  head = ""
): { target: string; end: number } | null {
  let text = head;
  const { quoteDepth } = containerInfo(lines[start - 1]);
  for (let end = start; end < lines.length && !inCode[end]; end++) {
    // 見出し・水平線、リスト項目やより深い引用の開始は定義を終わらせる
    const stripped = stripQuoteMarkers(lines[end]);
    const info = containerInfo(lines[end]);
    if (
      BLOCK_BOUNDARY_LINE_PATTERN.test(stripped) ||
      info.list ||
      info.quoteDepth > quoteDepth
    )
      break;
    const line = stripped.trim();
    if (line === "") break;
    text = text === "" ? line : `${text}\n${line}`;
    const target = parseDefinitionTarget(text);
    if (target !== null) return { target, end };
  }
  return null;
}

function collectReferenceDefinitions(
  lines: string[],
  inCode: boolean[]
): Map<string, string> {
  const refs = new Map<string, string>();
  // 参照定義は段落を中断できない (CommonMark 4.7)。段落の途中の行は定義ではない。
  let inParagraph = false;
  // 直前の段落行の引用の深さ。同じ引用内の継続行（`> a` の次の `> b`）は段落の続き。
  let paragraphQuoteDepth = 0;
  for (let i = 0; i < lines.length; i++) {
    if (inCode[i]) {
      inParagraph = false;
      continue;
    }
    const line = stripQuoteMarkers(lines[i]);
    if (line.trim() === "" || BLOCK_BOUNDARY_LINE_PATTERN.test(line)) {
      inParagraph = false;
      continue;
    }
    // 引用・リスト項目の開始は段落を中断でき、その内側は新しいブロックになる。
    // 段落の途中では、リスト項目マーカーか、より深い引用だけが開始にあたる。
    const info = containerInfo(lines[i]);
    const startsContainer =
      line !== lines[i] &&
      (!inParagraph || info.list || info.quoteDepth > paragraphQuoteDepth);
    paragraphQuoteDepth = info.quoteDepth;
    let label: string;
    let src: string;
    const match = line.match(REFERENCE_DEFINITION_PATTERN);
    // 同一行の宛先。タイトルが次行以降で閉じる場合は後続行まで検証する
    let sameLine: { target: string; end: number } | null = null;
    if (match && (!inParagraph || startsContainer)) {
      const head = line.slice(match[0].length - match[2].length).trim();
      const target = parseDefinitionTarget(head);
      sameLine =
        target !== null
          ? { target, end: i }
          : parseFollowingTarget(lines, inCode, i + 1, head);
    }
    if (match && sameLine !== null) {
      label = normalizeLabel(match[1]);
      src = sameLine.target;
      i = sameLine.end;
    } else {
      const labelOnly = line.match(REFERENCE_LABEL_ONLY_PATTERN);
      // 次行の宛先も同一行と同じく検証し、不正なら定義として扱わない
      const following =
        labelOnly && (!inParagraph || startsContainer)
          ? parseFollowingTarget(lines, inCode, i + 1)
          : null;
      if (!labelOnly || following === null) {
        inParagraph = true;
        continue;
      }
      label = normalizeLabel(labelOnly[1]);
      src = following.target;
      i = following.end;
    }
    inParagraph = false;
    // Markdoc の描画は同じラベルの最初の定義を採用する
    if (!refs.has(label)) refs.set(label, src);
  }
  return refs;
}

// frontmatter は本文として描画されないため、画像・参照定義の解析対象から外す。
// frontmatter 内のフェンス状態が本文へ持ち越されないよう、フェンス解析の前に除外する。
// Astro の parseFrontmatter と同じく、開始区切りの前の空行を許す。
function findBodyStart(lines: string[]): number {
  const start = lines.findIndex((l) => l.trim() !== "");
  if (lines[start]?.trimEnd() === "---") {
    // 終了区切りは行頭の `---` だけで判定し、後ろの文字は問わない。
    const end = lines.findIndex((l, i) => i > start && l.startsWith("---"));
    if (end > start) return end + 1;
  }
  return 0;
}

// 本文として描画されない行（frontmatter / コードブロック）を true にする。
function findNonBodyLines(lines: string[], isMarkdown: boolean): boolean[] {
  const bodyStart = findBodyStart(lines);
  const bodyLines = lines.slice(bodyStart);
  const markdownCodeLines = isMarkdown
    ? findMarkdownCodeLines(bodyLines.join("\n"))
    : new Set<number>();
  return [
    ...Array<boolean>(bodyStart).fill(true),
    ...findFencedCodeLines(bodyLines).map(
      (fenced, i) => fenced || markdownCodeLines.has(i)
    ),
  ];
}

/**
 * frontmatter・コードブロック・インラインコードを空白化した本文を返す。
 * 改行と文字位置は保たれるので、一致位置をそのまま元の文字列の置換に使える。
 */
export function maskNonBodyText(content: string, isMarkdown: boolean): string {
  // 行の判定は BOM を除いて行い、出力は BOM を 1 文字の空白にして文字位置を保つ。
  const lines = content.replace(/^\uFEFF/, " ").split("\n");
  const inCode = findNonBodyLines(
    content.replace(/^\uFEFF/, "").split("\n"),
    isMarkdown
  );
  return maskInlineCodeSpans(
    lines
      .map((line, i) => (inCode[i] ? " ".repeat(line.length) : line))
      .join("\n")
  );
}

export function findAltIssues(filePath: string): Issue[] {
  // 先頭の BOM は frontmatter 開始区切りの判定を妨げるため除く（行番号は変わらない）。
  const content = fs.readFileSync(filePath, "utf8").replace(/^﻿/, "");
  const lines = content.split("\n");
  const isMarkdown = filePath.endsWith(".md");
  const inCode = findNonBodyLines(lines, isMarkdown);
  const refs = collectReferenceDefinitions(lines, inCode);
  const issues: Issue[] = [];

  const pushIssue = (
    lineNumber: number,
    alt: string,
    src: string,
    markdown: string,
    isHtml = false
  ) => {
    // HTML の alt 属性は Markdown 記法として解釈されないので、そのまま使う。
    const renderedAlt = isMarkdown && !isHtml ? renderedMarkdownAlt(alt) : alt;
    const reason = altIssueReason(renderedAlt, src);
    if (reason) {
      issues.push({
        file: filePath,
        line: lineNumber,
        alt: renderedAlt,
        src,
        reason,
        markdown: markdown.slice(0, 120),
      });
    }
  };

  // 複数行にまたがる画像記法を拾うため、コード行を空白化した全文に対して
  // インライン記法を照合し、一致位置から元の行番号を求める。
  // インラインコードは複数行にまたがれるので、全文に対して空白化する。
  // 行頭の引用マーカーは Markdoc が除いてから画像を描画するため、alt・宛先に
  // 含めないよう取り除く（行数は変わらないので行番号は保たれる）。
  const blankedLines = lines.map((line, i) =>
    inCode[i]
      ? " ".repeat(line.length)
      : line.replace(/^\s{0,3}(?:>[ \t]?)+/, "")
  );
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of blankedLines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }
  const lineNumberAt = (position: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= position) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };

  const maskedText = maskInlineCodeSpans(blankedLines.join("\n"));
  const scan = (
    pattern: RegExp,
    resolve: (match: RegExpExecArray) => { alt: string; src?: string }
  ) => {
    pattern.lastIndex = 0;
    let match = pattern.exec(maskedText);
    while (match !== null) {
      // 空行は段落区切りで、画像記法はそれをまたげない
      if (!/\n[ \t]*\n/.test(match[0]) && !isEscaped(maskedText, match.index)) {
        const { alt, src } = resolve(match);
        if (src !== undefined) {
          pushIssue(
            lineNumberAt(match.index),
            alt,
            src,
            match[0].replace(/\s*\n\s*/g, " ")
          );
        }
      }
      match = pattern.exec(maskedText);
    }
  };

  scan(IMAGE_INLINE_PATTERN, (m) => ({
    alt: m[1].trim(),
    src: m[2].trim(),
  }));
  scan(IMAGE_REFERENCE_PATTERN, (m) => {
    const alt = m[1].trim();
    return { alt, src: refs.get(normalizeLabel(m[2].trim() || alt)) };
  });
  scan(IMAGE_SHORTCUT_PATTERN, (m) => {
    const alt = m[1].trim();
    return { alt, src: refs.get(normalizeLabel(alt)) };
  });

  // .md は HTML の img 要素も画像として描画される。.mdoc の Markdoc は HTML を
  // 描画しないため対象外。
  if (isMarkdown) {
    const bodyStart = findBodyStart(lines);
    const body = lines.slice(bodyStart).join("\n");
    for (const image of findMarkdownHtmlImages(body)) {
      pushIssue(
        bodyStart + image.line + 1,
        image.alt,
        image.src,
        image.tag,
        true
      );
    }
    issues.sort((a, b) => a.line - b.line);
  }

  return issues;
}

function main() {
  const allIssues: Issue[] = [];
  let totalFiles = 0;

  for (const dir of CONTENT_DIRS) {
    const files = collectFiles(dir);
    totalFiles += files.length;
    for (const file of files) {
      allIssues.push(...findAltIssues(file));
    }
  }

  const relPath = (p: string) =>
    path.relative(path.resolve(import.meta.dirname, ".."), p);

  if (allIssues.length === 0) {
    console.log(`✓ alt テキストの問題なし (${totalFiles} ファイル走査済み)`);
    process.exit(0);
  }

  console.error(
    `\n❌ alt / 画像参照の問題が ${allIssues.length} 件見つかりました:\n`
  );

  let currentFile = "";
  for (const issue of allIssues) {
    const rel = relPath(issue.file);
    if (rel !== currentFile) {
      currentFile = rel;
      console.error(`  ${rel}`);
    }
    const altDisplay = issue.alt === "" ? "(空)" : `"${issue.alt}"`;
    console.error(
      `    L${issue.line}: ${issue.reason} / alt=${altDisplay} / src=${issue.src}`
    );
    console.error(`      ${issue.markdown}`);
  }

  console.error(`
修正方法:
- 各画像の ![...] に具体的な alt テキストを記入してください
- "/enter image description here/" や数値だけの alt は不可です
- imgur / googleusercontent の画像は public/ など自サイト管理下へ移設してください
- /src/ で始まる画像は public/images/ へ移し、/images/... で参照してください`);
  process.exit(1);
}

if (import.meta.main) main();
