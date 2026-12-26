import rss from "@astrojs/rss";
import { SITE_AUTHOR, SITE_DESCRIPTION, SITE_TITLE } from "../consts";
import {
  getPublishedPosts,
  getSortedWorks,
  resolveWorksDate,
} from "../lib/content";
import {
  DC_NAMESPACE,
  dcCreator,
  joinCustomData,
  worksContent,
} from "../lib/rss";
import { encodeSlugId } from "../lib/slug";

export async function GET(context) {
  const [posts, works] = await Promise.all([
    getPublishedPosts(),
    getSortedWorks(),
  ]);
  const items = [
    ...posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: `/blog/${encodeSlugId(post.id)}/`,
      categories: ["blog", ...(post.data.tags ?? [])],
      customData: joinCustomData(
        post.data.updatedDate
          ? `<dc:date>${post.data.updatedDate.toISOString()}</dc:date>`
          : undefined,
        dcCreator(post.data.author ?? SITE_AUTHOR)
      ),
    })),
    ...works.map((work) => ({
      title: work.data.title,
      description: work.data.description,
      pubDate: resolveWorksDate(work),
      link: `/works/${encodeSlugId(work.id)}/`,
      categories: ["works", ...(work.data.tags ?? [])],
      content: worksContent(
        work.data.description,
        work.data.lpUrl,
        work.data.repoUrl
      ),
      customData: joinCustomData(
        work.data.lpUrl
          ? `<guid isPermaLink="false">works:${work.id}</guid>`
          : undefined,
        dcCreator(SITE_AUTHOR)
      ),
    })),
  ].sort((a, b) => b.pubDate.valueOf() - a.pubDate.valueOf());

  return rss({
    title: `${SITE_TITLE} Feed`,
    description: `${SITE_DESCRIPTION} Blog と Works の統合フィード`,
    site: context.site,
    // <dc:date> を items で使うため Dublin Core 名前空間を宣言する
    xmlns: DC_NAMESPACE,
    customData: `<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    items,
  });
}
