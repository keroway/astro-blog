import { describe, expect, it } from "vitest";
import {
  findPublishProblems,
  type PostSchedule,
  type Production,
  publishedAt,
} from "./publish-check";

const post = (slug: string, pubDate: string, draft = false): PostSchedule => ({
  slug,
  draft,
  pubDate: new Date(pubDate),
});

const posts = [
  post("old", "2026-01-01"),
  post("today", "2026-12-15"),
  post("tomorrow", "2026-12-16"),
  post("draft", "2026-01-01", true),
];

// JST 09:17 の実行。pubDate の日付は JST 09:00 に公開対象になる。
const now = new Date("2026-12-15T00:17:00Z");

const production = (slugs: string[], builtAt = "2026-12-15T00:18:00Z") =>
  ({
    buildInfo: { commit: "abc", builtAt },
    sitemapPaths: slugs.map((slug) => `/blog/${slug}/`),
    rss: slugs.map((slug) => `<link>/blog/${slug}/</link>`).join(""),
    indexedPages: slugs.length,
  }) satisfies Production;

describe("publishedAt", () => {
  it("公開時刻の直前と直後で対象が変わる", () => {
    const slugs = (at: string) =>
      publishedAt(posts, new Date(at)).map((p) => p.slug);
    expect(slugs("2026-12-14T23:59:59Z")).toEqual(["old"]);
    expect(slugs("2026-12-15T00:00:00Z")).toEqual(["today", "old"]);
  });
});

describe("findPublishProblems", () => {
  it("公開対象がそろい、下書きと未来の記事がなければ問題なし", () => {
    expect(
      findPublishProblems(posts, production(["today", "old"]), {
        now,
        since: now,
      })
    ).toEqual([]);
  });

  it("到来した記事が出ていなければ、サイトマップと RSS と検索の不足を返す", () => {
    expect(findPublishProblems(posts, production(["old"]), { now })).toEqual([
      "サイトマップにない: today",
      "RSS にない: today",
      "検索インデックスが 1 件しかない",
    ]);
  });

  it("下書きと未来の記事が出ていれば問題にする", () => {
    const result = findPublishProblems(
      posts,
      production(["today", "old", "tomorrow", "draft"]),
      { now }
    );
    expect(result).toEqual([
      "非公開の記事が出ている: tomorrow",
      "非公開の記事が出ている: draft",
    ]);
  });

  it("予約名の下書きは、同じ URL の一覧ページと取り違えない", () => {
    const reserved = [
      post("tags", "2026-01-01", true),
      post("2", "2026-01-01", true),
    ];
    expect(
      findPublishProblems(
        [...posts, ...reserved],
        production(["today", "old", "tags", "2"]),
        { now }
      )
    ).toEqual([]);
  });

  it("since より前のビルドは反映済みにしない", () => {
    const stale = production(["today", "old"], "2026-12-14T00:18:00Z");
    expect(findPublishProblems(posts, stale, { now, since: now })).toEqual([
      "ビルドが古い: 2026-12-14T00:18:00Z",
    ]);
  });

  it("build-info がなければ失敗にする", () => {
    const missing = { ...production([]), buildInfo: null };
    expect(findPublishProblems(posts, missing, { now })).toEqual([
      "build-info.json を取得できない",
    ]);
  });
});
