import { afterEach, describe, expect, it } from "vitest";
import { setMockCollection } from "../src/lib/__mocks__/astro-content";
import { GET } from "../src/pages/llms.txt";

afterEach(() => {
  setMockCollection("blog", []);
  setMockCollection("works", []);
});

const BODY_MARKER = "BODY-ONLY-MARKER";

function makePost(id: string, pubDate: string, draft = false): never {
  return {
    id,
    body: `本文 ${BODY_MARKER}`,
    collection: "blog",
    data: {
      title: `記事 ${id}`,
      description: `抜粋 ${id}`,
      pubDate: new Date(pubDate),
      draft,
    },
  } as never;
}

function makeWork(id: string): never {
  return {
    id,
    body: `本文 ${BODY_MARKER}`,
    collection: "works",
    data: {
      title: `作品 ${id}`,
      description: `抜粋 ${id}`,
      createdAt: new Date("2024-01-01"),
    },
  } as never;
}

/** `## <name>` の次の行から次の見出しまでの、空でない行を返す。 */
function sectionLines(text: string, name: string): string[] {
  const section = text.split(/^## /m).find((s) => s.startsWith(`${name}\n`));
  return (section ?? "").split("\n").slice(1).filter(Boolean);
}

describe("llms.txt の GET が掲載する範囲 (#1348)", () => {
  it("公開済みの記事と作品を抜粋だけで掲載し、未公開記事と本文は含めない", async () => {
    setMockCollection("blog", [
      makePost("older", "2024-01-01"),
      makePost("newer", "2024-02-01"),
      makePost("unpublished-draft", "2024-01-01", true),
      makePost("unpublished-future", "2999-01-01"),
    ]);
    setMockCollection("works", [makeWork("work")]);

    const res = await GET({ site: new URL("https://example.com") } as never);
    const text = await res.text();

    expect(sectionLines(text, "Blog")).toEqual([
      "- [記事 newer](https://example.com/blog/newer/): 抜粋 newer",
      "- [記事 older](https://example.com/blog/older/): 抜粋 older",
    ]);
    expect(sectionLines(text, "Works")).toEqual([
      "- [作品 work](https://example.com/works/work/): 抜粋 work",
    ]);
    expect(sectionLines(text, "Pages")).toEqual([
      "- [About](https://example.com/about/): 著者プロフィール",
      "- [Now](https://example.com/now/): 近況",
    ]);
    expect(text).not.toContain("unpublished-");
    expect(text).not.toContain(BODY_MARKER);
  });
});
