import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import {
  BLOG_CATEGORIES,
  isLinkableTag,
  MAX_DESCRIPTION_LENGTH,
  WORKS_STATUSES,
} from "./lib/content-schema";
import { publishedSlugId } from "./lib/content-slug";

const blog = defineCollection({
  // 既定の ID は frontmatter の slug を優先するため、ファイル名の検査を
  // すり抜けて予約 URL を指定できる。ADR 0010 に合わせてファイル名だけを使う。
  loader: glob({
    pattern: "**/*.{md,mdoc}",
    base: "./src/content/blog",
    generateId: ({ entry, data }) => publishedSlugId(entry, "blog", data),
  }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string(),
        description: z.string().max(MAX_DESCRIPTION_LENGTH),
        pubDate: z.coerce.date(),
        updatedDate: z.coerce.date().optional(),
        heroImage: image().optional(),
        category: z.enum(BLOG_CATEGORIES).optional(),
        series: z.string().optional(),
        tags: z
          .array(
            z.string().refine(isLinkableTag, {
              error: (issue) =>
                `タグ ${JSON.stringify(issue.input)} は使えません（空文字・空白のみ・"."・".."・"/" を含む値はタグ別一覧の URL にならない）`,
            })
          )
          // 記事内の重複はタグ一覧の件数と関連記事の加点を水増しする (#1282)。
          .transform((tags) => [...new Set(tags)])
          .optional(),
        draft: z.boolean().default(false),
        ogImage: z.string().optional(),
        // 空文字・空白のみは未指定にして、表示側の既定名 (SITE_AUTHOR) を使わせる (#1308)。
        author: z
          .string()
          .transform((name) => (name.trim() === "" ? undefined : name))
          .optional(),
        canonicalUrl: z.url().optional(),
      })
      // 下書きは書きかけを許すので、空の題名を拒否するのは公開する記事だけにする (#1334)。
      .refine((data) => data.draft || data.title.trim() !== "", {
        path: ["title"],
        error: "公開する記事の title は空にできません",
      })
      // new-post は空の概要で下書きを作るので、空欄を許すのは下書きだけにする (#1309)。
      .refine((data) => data.draft || data.description.trim() !== "", {
        path: ["description"],
        error: "公開する記事の description は空にできません",
      }),
});

const works = defineCollection({
  // blog と同じく、frontmatter の slug で公開 URL が変わらないようにする。
  loader: glob({
    pattern: "**/*.{md,mdoc}",
    base: "./src/content/works",
    generateId: ({ entry, data }) => publishedSlugId(entry, "works", data),
  }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string(),
        description: z.string().max(MAX_DESCRIPTION_LENGTH),
        status: z.enum(WORKS_STATUSES),
        heroImage: image().optional(),
        repoUrl: z.url().optional(),
        lpUrl: z.url(),
        demoUrl: z.url().optional(),
        tags: z.array(z.string()),
        createdAt: z.coerce.date(),
        updatedAt: z.coerce.date().optional(),
        featured: z.boolean().default(false),
      })
      .refine((data) => data.title.trim() !== "", {
        path: ["title"],
        error: "title は空にできません",
      })
      .refine((data) => data.description.trim() !== "", {
        path: ["description"],
        error: "description は空にできません",
      }),
});

export const collections = { blog, works };
