/**
 * 予約公開の反映判定 (ADR 0024)。
 * scripts/scheduled-publish.ts が `node --experimental-strip-types` で読み込むため、
 * import や型消去できない構文を足さないこと。
 */
export type PostSchedule = { slug: string; draft: boolean; pubDate: Date };

export type Production = {
  buildInfo: { commit: string | null; builtAt: string } | null;
  sitemapPaths: string[];
  rss: string;
  indexedPages: number;
};

/** 時刻 now の時点で公開されているべき記事。pubDate の新しい順。 */
export function publishedAt(posts: PostSchedule[], now: Date): PostSchedule[] {
  return posts
    .filter((post) => !post.draft && post.pubDate <= now)
    .sort((a, b) => b.pubDate.valueOf() - a.pubDate.valueOf());
}

/**
 * 本番が公開予定と一致しない理由を返す。空なら反映済み。
 * since を渡すと、それより前のビルドを未反映として扱う。
 */
export function findPublishProblems(
  posts: PostSchedule[],
  production: Production,
  { now, since }: { now: Date; since?: Date }
): string[] {
  const { buildInfo, sitemapPaths, rss, indexedPages } = production;
  if (!buildInfo) return ["build-info.json を取得できない"];

  const problems: string[] = [];
  const builtAt = new Date(buildInfo.builtAt);
  if (since && !(builtAt >= since)) {
    problems.push(`ビルドが古い: ${buildInfo.builtAt}`);
  }

  const paths = new Set(sitemapPaths);
  const expected = publishedAt(posts, now);
  for (const { slug } of expected) {
    if (!paths.has(`/blog/${slug}/`)) {
      problems.push(`サイトマップにない: ${slug}`);
    }
  }
  // now とビルドの間に公開時刻を迎えた記事は、出ていても出ていなくてもよい。
  const allowedUntil = builtAt > now ? builtAt : now;
  for (const post of posts) {
    // 予約名の URL はタグ一覧やページ送りで、記事は公開できない。
    // 条件は content-slug.ts の isReservedBlogSlug と揃える。
    if (/^(tags|[0-9]+)$/.test(post.slug)) continue;
    const hidden = post.draft || post.pubDate > allowedUntil;
    if (hidden && paths.has(`/blog/${post.slug}/`)) {
      problems.push(`非公開の記事が出ている: ${post.slug}`);
    }
  }
  if (expected[0] && !rss.includes(`/blog/${expected[0].slug}/`)) {
    problems.push(`RSS にない: ${expected[0].slug}`);
  }
  if (indexedPages < expected.length) {
    problems.push(`検索インデックスが ${indexedPages} 件しかない`);
  }
  return problems;
}
