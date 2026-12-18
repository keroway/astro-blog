import { describe, expect, it } from "vitest";
import {
  isCmsAssetPath,
  lookupCmsAsset,
  normalizeOgImage,
  resolveOgImageSize,
  resolveOgImageUrl,
} from "./og-image";

describe("normalizeOgImage", () => {
  it.each(["", "   "])(
    "%j は未指定扱いで記事別 PNG と 1200x630 になる",
    (value) => {
      const custom = normalizeOgImage(value);
      expect(resolveOgImageUrl(custom, "日本語/post")).toBe(
        "/og/%E6%97%A5%E6%9C%AC%E8%AA%9E/post.png"
      );
      expect(resolveOgImageSize(custom, null)).toEqual({
        width: 1200,
        height: 630,
      });
    }
  );

  it.each(["/src/assets/content/blog/a.jpg", "https://example.com/og.png"])(
    "有効な値 %s はそのまま使う",
    (value) => {
      expect(normalizeOgImage(value)).toBe(value);
      expect(resolveOgImageUrl(normalizeOgImage(value), "post")).toBe(value);
    }
  );
});

describe("isCmsAssetPath", () => {
  it("CMS が保存する /src/assets/ のソースパスを検出する", () => {
    expect(isCmsAssetPath("/src/assets/content/blog/1be8323d89b5.jpg")).toBe(
      true
    );
  });

  it("外部 URL と public 配下のパスは対象外", () => {
    expect(isCmsAssetPath("https://example.com/og.png")).toBe(false);
    expect(isCmsAssetPath("/og/custom.png")).toBe(false);
  });
});

describe("lookupCmsAsset", () => {
  const assets = { "/src/assets/content/blog/a.jpg": { src: "a" } };

  it("存在するソースパスのアセットを返す", () => {
    expect(
      lookupCmsAsset("/src/assets/content/blog/a.jpg", assets, "post")
    ).toEqual({ src: "a" });
  });

  it("存在しないパスは投稿 ID 付きのエラーにする", () => {
    expect(() =>
      lookupCmsAsset("/src/assets/content/blog/missing.jpg", assets, "post")
    ).toThrow(/blog\/post/);
  });
});

describe("resolveOgImageSize", () => {
  it("ogImage 未指定なら自動生成画像の 1200x630", () => {
    expect(resolveOgImageSize(undefined, null)).toEqual({
      width: 1200,
      height: 630,
    });
  });

  it("CMS アセットは実寸を返す", () => {
    expect(
      resolveOgImageSize("/src/assets/content/blog/a.png", {
        width: 578,
        height: 263,
      })
    ).toEqual({ width: 578, height: 263 });
  });

  it("実寸不明の外部 URL は null (メタタグ省略)", () => {
    expect(resolveOgImageSize("https://example.com/og.png", null)).toEqual({
      width: null,
      height: null,
    });
  });
});
