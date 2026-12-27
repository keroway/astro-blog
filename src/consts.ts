// Place any global data in this file.
// You can import this data from anywhere in your site by using the `import` keyword.

// 拡張子は scripts/gen-og-default.ts が Node から直接読み込むために必要。
import { BLOG_CATEGORY_LABELS } from "./lib/content-schema.ts";

export const SITE_TITLE = "keroway.com";
export const SITE_DESCRIPTION =
  "横浜のソフトウェアエンジニア keroway の個人サイト。組み込みからクラウド、フロントエンドまで、作って試したことを書きとめています。自作のツールやゲームの紹介もあります。最近は AI を使った個人開発が中心です。";
// サイト名に添える和文の副題。ホームの <title> で使う。
export const SITE_TAGLINE = "横浜の技術手控え";
export const SITE_AUTHOR = "keroway";

// サイトのメジャー改修世代を示す通巻番号。年では繰り上がらない。
// レイアウトやテーマの大規模刷新の節目で更新する。
// 表示は和文の巻数表記（巻之三 = 第 3 世代）。
export const SITE_VOLUME = "巻之三";

/** category 値を表示用ラベルへ変換する。未知の値はそのまま返す。 */
export function categoryLabel(value?: string): string | undefined {
  if (!value) return undefined;
  return (BLOG_CATEGORY_LABELS as Record<string, string>)[value] ?? value;
}
