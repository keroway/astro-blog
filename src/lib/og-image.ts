import { encodeSlugId } from "./slug";

// CMS (Sveltia) は ogImage を `/src/assets/...` のソース画像パスで保存する。公開 URL ではない。
// 外部 URL や `public/` 配下の `/...` パスはそのままメタタグに渡せる。
const CMS_ASSET_PREFIX = "/src/assets/";

/** 空文字・空白のみの ogImage は未指定として扱う (#1281)。 */
export function normalizeOgImage(
  value: string | undefined
): string | undefined {
  return value?.trim() ? value : undefined;
}

/** 指定があればその URL、未指定なら記事別の自動生成画像 (#362)。 */
export function resolveOgImageUrl(
  customUrl: string | undefined,
  postId: string
): string {
  return customUrl ?? `/og/${encodeSlugId(postId)}.png`;
}

export function isCmsAssetPath(value: string): boolean {
  return value.startsWith(CMS_ASSET_PREFIX);
}

/**
 * CMS のソース画像パスを `import.meta.glob` の結果から引く。
 * 見つからないパスは公開 URL として無効なメタタグになるため、黙って通さずビルドを落とす。
 */
export function lookupCmsAsset<T>(
  value: string,
  assets: Record<string, T>,
  postId: string
): T {
  const asset = assets[value];
  if (!asset) {
    throw new Error(
      `ogImage "${value}" (blog/${postId}) に対応する画像が ${CMS_ASSET_PREFIX} にありません`
    );
  }
  return asset;
}

export interface OgImageSize {
  width: number | null;
  height: number | null;
}

/**
 * og:image:width/height に出す寸法を決める (#950)。
 * 自動生成 (/og/*.png) は 1200x630 固定、CMS アセットは実寸、
 * 実寸不明の外部 URL は null (メタタグ省略)。
 */
export function resolveOgImageSize(
  customOgImage: string | undefined,
  asset: { width: number; height: number } | null
): OgImageSize {
  if (!customOgImage) return { width: 1200, height: 630 };
  if (asset) return { width: asset.width, height: asset.height };
  return { width: null, height: null };
}
