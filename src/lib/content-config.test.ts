import { z } from "astro/zod";
import { describe, expect, it, vi } from "vitest";
import { SITE_AUTHOR } from "../consts";
import { collections } from "../content.config";
import { dcCreator } from "./rss";

// loader に渡した option を検査するため、glob は引数をそのまま返す。
vi.mock("astro/loaders", () => ({ glob: (options: unknown) => options }));

type LoaderOptions = {
  generateId?: (options: {
    entry: string;
    data: Record<string, unknown>;
  }) => string;
};

describe.each(["blog", "works"] as const)("%s の記事 ID", (collection) => {
  const { loader } = collections[collection] as unknown as {
    loader: LoaderOptions;
  };
  const { generateId } = loader;

  it.each(["tags", "2", "other"])(
    "frontmatter の slug: %s ではなくファイル名を使う",
    (slug) => {
      expect(generateId?.({ entry: "go.mdoc", data: { slug } })).toBe("go");
    }
  );

  it("slug の指定がなくてもファイル名を使う", () => {
    expect(generateId?.({ entry: "go.md", data: {} })).toBe("go");
  });
});

const { schema } = collections.blog as unknown as {
  schema: (context: { image: () => z.ZodType }) => z.ZodType;
};
const blogSchema = schema({ image: () => z.string() });

describe("blog の著者名", () => {
  // RSS / JSON-LD と同じ「解析値 ?? SITE_AUTHOR」の結果を dc:creator にする。
  const creatorOf = (frontmatter: { author?: string }) => {
    const data = blogSchema.parse({
      title: "t",
      description: "d",
      pubDate: "2024-01-01",
      ...frontmatter,
    }) as { author?: string };
    return dcCreator(data.author ?? SITE_AUTHOR);
  };

  it.each([{}, { author: "" }, { author: "   " }, { author: "　" }])(
    "%j は既定の著者名を使う",
    (frontmatter) => {
      expect(creatorOf(frontmatter)).toBe(dcCreator(SITE_AUTHOR));
    }
  );

  it("指定された著者名はそのまま使い、XML エスケープする", () => {
    expect(creatorOf({ author: "Alice & <Bob>" })).toBe(
      "<dc:creator>Alice &amp; &lt;Bob&gt;</dc:creator>"
    );
  });
});

describe("blog の description", () => {
  const parse = (description: string, draft?: boolean) =>
    blogSchema.safeParse({
      title: "t",
      description,
      pubDate: "2024-01-01",
      draft,
    });

  it.each(["", "   ", "　"])("公開する記事では %j を拒否する", (value) => {
    for (const draft of [false, undefined]) {
      expect(parse(value, draft).error?.issues).toEqual([
        expect.objectContaining({ path: ["description"] }),
      ]);
    }
  });

  it.each(["", "   ", "　"])("下書きでは %j を許可する", (value) => {
    expect(parse(value, true).success).toBe(true);
  });

  it("通常の概要と 120 文字は受け付け、121 文字は拒否する", () => {
    expect(parse("概要").success).toBe(true);
    expect(parse("あ".repeat(120)).success).toBe(true);
    expect(parse("あ".repeat(121)).success).toBe(false);
  });
});

describe("blog の title", () => {
  const parse = (title: string, draft?: boolean) =>
    blogSchema.safeParse({
      title,
      description: "d",
      pubDate: "2024-01-01",
      draft,
    });

  it.each(["", "   ", "　"])("公開する記事では %j を拒否する", (value) => {
    for (const draft of [false, undefined]) {
      expect(parse(value, draft).error?.issues).toEqual([
        expect.objectContaining({ path: ["title"] }),
      ]);
    }
  });

  it.each(["", "   ", "　"])("下書きでは %j を許可する", (value) => {
    expect(parse(value, true).success).toBe(true);
  });

  it("通常の題名は受け付ける", () => {
    expect(parse("題名").success).toBe(true);
  });
});

describe("works の title と description", () => {
  const { schema: worksSchemaFactory } = collections.works as unknown as {
    schema: (context: { image: () => z.ZodType }) => z.ZodType;
  };
  const worksSchema = worksSchemaFactory({ image: () => z.string() });
  const parse = (overrides: { title?: string; description?: string }) =>
    worksSchema.safeParse({
      title: "t",
      description: "d",
      status: "active",
      lpUrl: "https://example.com",
      tags: [],
      createdAt: "2024-01-01",
      ...overrides,
    });

  it.each(["", "   ", "　"])("%j はそのフィールドのエラーにする", (value) => {
    for (const field of ["title", "description"] as const) {
      expect(parse({ [field]: value }).error?.issues).toEqual([
        expect.objectContaining({ path: [field] }),
      ]);
    }
  });

  it("通常値と 120 文字の概要は受け付け、121 文字は拒否する", () => {
    expect(parse({}).success).toBe(true);
    expect(parse({ description: "あ".repeat(120) }).success).toBe(true);
    expect(parse({ description: "あ".repeat(121) }).success).toBe(false);
  });
});

describe("blog のタグ", () => {
  const parseTags = (tags: string[]) =>
    blogSchema.safeParse({
      title: "t",
      description: "d",
      pubDate: "2024-01-01",
      tags,
    });

  it.each(["", " ", "　", ".", "..", "a/..", "a/../b", "CI/CD"])(
    "タグ別一覧にならない値 %j を拒否して値を示す",
    (tag) => {
      const result = parseTags(["読書", tag]);
      expect(result.error?.issues).toEqual([
        expect.objectContaining({
          path: ["tags", 1],
          message: expect.stringContaining(`タグ ${JSON.stringify(tag)}`),
        }),
      ]);
    }
  );

  it("日本語や . を含むタグは受け付ける", () => {
    expect(parseTags(["読書", ".NET", "Node.js", "..."]).success).toBe(true);
  });

  it("同じ記事内の重複は初出順で 1 件にし、記事をまたぐ分は数える", () => {
    const tagsOf = (tags: string[]) =>
      (parseTags(tags).data as { tags: string[] }).tags;
    const first = tagsOf(["astro", "読書", "astro"]);
    const second = tagsOf(["astro"]);

    expect(first).toEqual(["astro", "読書"]);
    expect([...first, ...second].filter((t) => t === "astro")).toHaveLength(2);
  });
});
