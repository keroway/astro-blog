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

describe("blog の記事 ID", () => {
  const { loader } = collections.blog as unknown as { loader: LoaderOptions };
  const { generateId } = loader;

  it.each(["tags", "2"])(
    "frontmatter の slug: %s ではなくファイル名を使う",
    (slug) => {
      expect(generateId?.({ entry: "go.mdoc", data: { slug } })).toBe("go");
    }
  );
});
