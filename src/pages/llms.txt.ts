import type { APIRoute } from "astro";
import { SITE_DESCRIPTION, SITE_TITLE } from "../consts";
import { getPublishedPosts, getSortedWorks } from "../lib/content";
import { formatLlmsEntry } from "../lib/llms-description";
import { encodeSlugId } from "../lib/slug";

// llms.txt 規約 (https://llmstxt.org/) に基づく静的エンドポイント。
// 著作権ポリシー (All Rights Reserved / rss.xml.js 参照) に従い、
// 本文全文は含めず「タイトル + 抜粋 + 正規 URL」に留める (#554)。
// llms-full.txt (全文掲載版) は作らない。
export const GET: APIRoute = async ({ site }) => {
  const siteUrl = site
    ? new URL("/", site).toString()
    : "https://www.keroway.com/";
  const base = siteUrl.replace(/\/$/, "");

  const [posts, works] = await Promise.all([
    getPublishedPosts(),
    getSortedWorks(),
  ]);

  const blogLines = posts.map((post) =>
    formatLlmsEntry(
      post.data.title,
      `${base}/blog/${encodeSlugId(post.id)}/`,
      post.data.description
    )
  );

  const worksLines = works.map((work) =>
    formatLlmsEntry(
      work.data.title,
      `${base}/works/${encodeSlugId(work.id)}/`,
      work.data.description
    )
  );

  const lines = [
    `# ${SITE_TITLE}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "## Blog",
    "",
    ...blogLines,
    "",
    "## Works",
    "",
    ...worksLines,
    "",
    "## Pages",
    "",
    `- [About](${base}/about/): 著者プロフィール`,
    `- [Now](${base}/now/): 近況`,
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
};
