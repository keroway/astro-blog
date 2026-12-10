export interface OgArticle {
  publishedTime: Date;
  modifiedTime?: Date;
}

export interface OgMetaTag {
  property: string;
  content: string;
}

/** og:type と article:* の meta (https://ogp.me/#type_article)。article 未指定は website。 */
export function buildOgTypeMeta(article?: OgArticle): OgMetaTag[] {
  if (!article) return [{ property: "og:type", content: "website" }];
  const tags: OgMetaTag[] = [
    { property: "og:type", content: "article" },
    {
      property: "article:published_time",
      content: article.publishedTime.toISOString(),
    },
  ];
  if (article.modifiedTime) {
    tags.push({
      property: "article:modified_time",
      content: article.modifiedTime.toISOString(),
    });
  }
  return tags;
}
