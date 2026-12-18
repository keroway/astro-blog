import { z } from "astro/zod";
import { describe, expect, it, vi } from "vitest";
import { collections } from "../content.config";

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

describe("blog のタグ", () => {
  const { schema } = collections.blog as unknown as {
    schema: (context: { image: () => z.ZodType }) => z.ZodType;
  };
  const blogSchema = schema({ image: () => z.string() });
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
