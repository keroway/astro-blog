import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Markdoc from "@markdoc/markdoc";
import sharp from "sharp";
import { parse } from "yaml";
import { extractBody, extractFrontmatterYaml } from "./extract-body.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const PUBLIC_DIR = path.join(REPO_ROOT, "public");

export type HeroDupResult = {
  file: string;
  heroPath: string;
  bodyImagePath: string;
  heroDims: string;
  bodyDims: string;
  confirmed: boolean;
};

/** 棚卸し対象の記事から heroImage の値と LF 正規化した本文を取り出す。 */
export function parseHeroArticle(content: string): {
  heroImage: string | null;
  body: string;
} {
  const data = parse(extractFrontmatterYaml(content) ?? "");
  const heroImage: unknown = data?.heroImage;
  return {
    heroImage: typeof heroImage === "string" ? heroImage.trim() || null : null,
    body: extractBody(content).replace(/\r\n/g, "\n"),
  };
}

/**
 * 本文で最初に表示される画像の参照先を返す。
 * 正規表現ではなく Markdoc の構文木を使い、コードフェンスやインラインコード内の
 * 画像記法を候補にしない。
 */
export function firstBodyImage(body: string): string | null {
  // frontmatter は除去済み。先頭の改行で、本文冒頭の水平線 `---` が
  // frontmatter の開始と解釈されるのを防ぐ。
  for (const node of Markdoc.parse(`\n${body}`).walk()) {
    if (node.type !== "image") continue;
    const src: unknown = node.attributes.src;
    if (typeof src === "string" && src) return decodeImageSrc(src);
  }
  return null;
}

export type BareUrlResult = {
  file: string;
  blockIndex: number;
  url: string;
};

/**
 * 本文の先頭 3 ブロック (空行区切り。空白・タブだけの行も空行) の中で、行全体が裸 URL の行を列挙する。
 * コードフェンス内の行は対象にしない。
 */
export function checkBareUrls(file: string, body: string): BareUrlResult[] {
  const text = body.trim();
  const lines = text.split("\n");
  // firstBodyImage と同じく先頭に改行を足すので、行番号は 1 つ後ろにずれる。
  for (const node of Markdoc.parse(`\n${text}`).walk()) {
    if (node.type !== "fence") continue;
    const [start, end] = node.lines;
    for (let i = start - 1; i < end - 1; i++) {
      // 空行 (空白・タブだけの行を含む) は残し、ブロックの区切り位置を変えない。
      if (/[^ \t]/.test(lines[i] ?? "")) lines[i] = "`";
    }
  }

  return lines
    .join("\n")
    .split(/\n(?:[ \t]*\n)+/)
    .slice(0, 3)
    .flatMap((block, i) =>
      block
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => /^https?:\/\/\S+$/.test(line))
        .map((url) => ({ file, blockIndex: i + 1, url }))
    );
}

/** Markdoc のパーサーは非 ASCII 文字をパーセントエンコードするので、ファイル名へ戻す。 */
function decodeImageSrc(src: string): string {
  try {
    return decodeURI(src);
  } catch {
    return src;
  }
}

/** 解決したパスが baseDir の外を指していないか確認する (`../` によるディレクトリ脱出対策)。 */
function withinBaseDir(resolved: string, baseDir: string): boolean {
  const rel = path.relative(baseDir, resolved);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** `/foo.png` 形式は public/ 直下、`/src/...` 形式はリポジトリルート起点で解決する。 */
function resolveImagePath(imgPath: string): string | null {
  if (/^https?:\/\//.test(imgPath)) return null;
  if (imgPath.startsWith("/")) {
    const inPublic = path.join(PUBLIC_DIR, imgPath);
    if (withinBaseDir(inPublic, PUBLIC_DIR) && fs.existsSync(inPublic)) {
      return inPublic;
    }
    const fromRoot = path.join(REPO_ROOT, imgPath.replace(/^\//, ""));
    if (withinBaseDir(fromRoot, REPO_ROOT) && fs.existsSync(fromRoot)) {
      return fromRoot;
    }
    return null;
  }
  return null;
}

/**
 * heroImage と本文 1 枚目の画像が重複していそうなら結果を返す。
 * 同じファイルを参照している場合も確定重複 (`confirmed: true`) として扱う。
 */
export async function checkHeroDup(
  file: string,
  heroRaw: string | null,
  body: string
): Promise<HeroDupResult | null> {
  const bodyImgRaw = firstBodyImage(body);
  if (!heroRaw || !bodyImgRaw) return null;

  const heroPath = resolveImagePath(heroRaw);
  const bodyImagePath = resolveImagePath(bodyImgRaw);
  if (!heroPath || !bodyImagePath) return null;

  const [heroMeta, bodyMeta] = await Promise.all([
    sharp(heroPath).metadata(),
    sharp(bodyImagePath).metadata(),
  ]);
  if (!heroMeta.width || !bodyMeta.width) return null;
  if (
    heroMeta.width !== bodyMeta.width ||
    heroMeta.height !== bodyMeta.height
  ) {
    return null;
  }

  const [heroHash, bodyHash] = [
    crypto.createHash("sha256").update(fs.readFileSync(heroPath)).digest("hex"),
    crypto
      .createHash("sha256")
      .update(fs.readFileSync(bodyImagePath))
      .digest("hex"),
  ];

  return {
    file,
    heroPath: heroRaw,
    bodyImagePath: bodyImgRaw,
    heroDims: `${heroMeta.width}x${heroMeta.height}`,
    bodyDims: `${bodyMeta.width}x${bodyMeta.height}`,
    confirmed: heroHash === bodyHash,
  };
}
