import rss from "@astrojs/rss";
import { SITE_AUTHOR, SITE_DESCRIPTION, SITE_TITLE } from "../consts";
import { getPublishedPosts } from "../lib/content";
import { DC_NAMESPACE, dcCreator, joinCustomData } from "../lib/rss";
import { encodeSlugId } from "../lib/slug";

export async function GET(context) {
  const posts = await getPublishedPosts();
  return rss({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    site: context.site,
    // <dc:date> を items で使うため Dublin Core 名前空間を宣言する
    xmlns: DC_NAMESPACE,
    // feed-level の lastBuildDate を customData で付与
    customData: `<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    items: posts.map((post) => {
      const encodedSlug = encodeSlugId(post.id);
      return {
        title: post.data.title,
        // description は著作権ポリシー (All Rights Reserved) に従い抜粋のみ配信する
        description: post.data.description,
        pubDate: post.data.pubDate,
        link: `/blog/${encodedSlug}/`,
        // 更新日があれば <pubDate> の後ろに atom:updated 相当を customData で補足
        customData: joinCustomData(
          post.data.updatedDate
            ? `<dc:date>${post.data.updatedDate.toISOString()}</dc:date>`
            : undefined,
          dcCreator(post.data.author ?? SITE_AUTHOR)
        ),
        // tags → RSS categories
        categories: post.data.tags ?? [],
      };
    }),
  });
}
