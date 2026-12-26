import rss from "@astrojs/rss";
import { SITE_AUTHOR } from "../../consts";
import { getSortedWorks, resolveWorksDate } from "../../lib/content";
import {
  DC_NAMESPACE,
  dcCreator,
  joinCustomData,
  worksContent,
} from "../../lib/rss";
import { encodeSlugId } from "../../lib/slug";

export async function GET(context) {
  const works = await getSortedWorks();
  return rss({
    title: "keroway Works",
    description: "keroway の Works / Tools 一覧と更新情報",
    site: context.site,
    xmlns: DC_NAMESPACE,
    customData: `<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    items: works.map((work) => ({
      title: work.data.title,
      description: work.data.description,
      pubDate: resolveWorksDate(work),
      link: `/works/${encodeSlugId(work.id)}/`,
      categories: work.data.tags,
      // link は作品詳細を指すため、LP へのリンクは本文で配信する
      content: worksContent(
        work.data.description,
        work.data.lpUrl,
        work.data.repoUrl
      ),
      customData: joinCustomData(
        work.data.lpUrl
          ? `<guid isPermaLink="false">${work.id}</guid>`
          : undefined,
        dcCreator(SITE_AUTHOR)
      ),
    })),
  });
}
