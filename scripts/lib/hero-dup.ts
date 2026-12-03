import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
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

function firstBodyImage(body: string): string | null {
  const m = body.match(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/);
  return m ? m[1].trim() : null;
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
