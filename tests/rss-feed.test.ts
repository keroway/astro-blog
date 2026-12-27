import { afterEach, describe, expect, it } from "vitest";
import { setMockCollection } from "../src/lib/__mocks__/astro-content";
import { GET as getFeedXml } from "../src/pages/feed.xml.js";
import { GET as getRssXml } from "../src/pages/rss.xml.js";
import { GET as getWorksRssXml } from "../src/pages/works/rss.xml.js";
import type { BlogEntry } from "../src/types/content";

afterEach(() => {
  setMockCollection("blog", []);
  setMockCollection("works", []);
});

function makeBlogEntry(
  id: string,
  overrides: Partial<BlogEntry["data"]> = {}
): BlogEntry {
  return {
    id,
    body: "本文",
    collection: "blog",
    data: {
      title: `記事 ${id}`,
      description: `説明 ${id}`,
      pubDate: new Date("2024-01-01"),
      draft: false,
      ...overrides,
    },
    render: async () => ({
      Content: () => null,
      headings: [],
      remarkPluginFrontmatter: {},
    }),
  } as unknown as BlogEntry;
}

// XML 名前空間の well-formedness (Namespaces in XML §4): 接頭辞付き要素は
// 対応する xmlns:<prefix> 宣言がルート要素になければ unbound prefix になる。
function assertNamespacesDeclared(xml: string) {
  const usedPrefixes = new Set(
    [...xml.matchAll(/<([a-zA-Z][\w-]*):[\w-]+/g)].map((m) => m[1])
  );
  for (const prefix of usedPrefixes) {
    expect(xml).toMatch(new RegExp(`xmlns:${prefix}="[^"]+"`));
  }
}

describe("rss.xml / feed.xml の Dublin Core 名前空間", () => {
  const site = new URL("https://www.keroway.com");

  it("rss.xml: updatedDate があっても xmlns:dc を宣言する", async () => {
    setMockCollection("blog", [
      makeBlogEntry("a", { updatedDate: new Date("2024-02-01") }),
    ]);
    const res = await getRssXml({ site } as never);
    const xml = await res.text();
    expect(xml).toContain("<dc:date>");
    assertNamespacesDeclared(xml);
  });

  it("rss.xml: updatedDate が無くても xmlns:dc 宣言自体は害にならない", async () => {
    setMockCollection("blog", [makeBlogEntry("a")]);
    const res = await getRssXml({ site } as never);
    const xml = await res.text();
    expect(xml).not.toContain("<dc:date>");
    assertNamespacesDeclared(xml);
  });

  it("feed.xml: updatedDate があっても xmlns:dc を宣言する", async () => {
    setMockCollection("blog", [
      makeBlogEntry("a", { updatedDate: new Date("2024-02-01") }),
    ]);
    const res = await getFeedXml({ site } as never);
    const xml = await res.text();
    expect(xml).toContain("<dc:date>");
    assertNamespacesDeclared(xml);
  });
});

describe("feed.xml の統合後の並び順 (#1347)", () => {
  const site = new URL("https://www.keroway.com");

  it("Blog と Works を混ぜて日付の降順に配信し、Works は updatedAt を優先する", async () => {
    const work = (id: string, createdAt: string, updatedAt?: string) =>
      ({
        id,
        collection: "works",
        data: {
          title: `作品 ${id}`,
          description: `説明 ${id}`,
          createdAt: new Date(createdAt),
          updatedAt: updatedAt ? new Date(updatedAt) : undefined,
          tags: [],
          lpUrl: "https://example.com",
        },
      }) as never;
    setMockCollection("blog", [
      makeBlogEntry("post", { pubDate: new Date("2024-02-01") }),
    ]);
    setMockCollection("works", [
      work("old", "2024-01-01"),
      work("updated", "2023-01-01", "2024-03-01"),
    ]);

    const xml = await (await getFeedXml({ site } as never)).text();
    const links = [...xml.matchAll(/<item>.*?<link>([^<]+)<\/link>/gs)].map(
      (m) => m[1]
    );

    expect(links).toEqual([
      "https://www.keroway.com/works/updated/",
      "https://www.keroway.com/blog/post/",
      "https://www.keroway.com/works/old/",
    ]);
  });
});

describe("著者名は <author> ではなく dc:creator で配信する (#1093)", () => {
  const site = new URL("https://www.keroway.com");

  function makeWorkEntry(id: string): never {
    return {
      id,
      body: "本文",
      collection: "works",
      data: {
        title: `作品 ${id}`,
        description: `説明 ${id}`,
        createdAt: new Date("2024-01-01"),
        tags: [],
        lpUrl: "https://example.com",
      },
    } as never;
  }

  it("rss.xml: 既定の著者名と個別指定を XML エスケープして出力する", async () => {
    setMockCollection("blog", [
      makeBlogEntry("a"),
      makeBlogEntry("b", { author: `A & <B> "C"` }),
    ]);
    const xml = await (await getRssXml({ site } as never)).text();
    expect(xml).not.toContain("<author>");
    expect(xml).toContain("<dc:creator>keroway</dc:creator>");
    expect(xml).toContain(
      "<dc:creator>A &amp; &lt;B&gt; &quot;C&quot;</dc:creator>"
    );
    assertNamespacesDeclared(xml);
  });

  it("feed.xml: blog / works とも dc:creator を出力する", async () => {
    setMockCollection("blog", [makeBlogEntry("a", { author: "X & Y" })]);
    setMockCollection("works", [makeWorkEntry("w")]);
    const xml = await (await getFeedXml({ site } as never)).text();
    expect(xml).not.toContain("<author>");
    expect(xml).toContain("<dc:creator>X &amp; Y</dc:creator>");
    expect(xml).toContain("<dc:creator>keroway</dc:creator>");
    assertNamespacesDeclared(xml);
  });

  it.each([
    ["works/rss.xml", getWorksRssXml, "w"],
    ["feed.xml", getFeedXml, "works:w"],
  ])(
    "%s: LP URL をリンクとして配信し、guid は変えない (#1250)",
    async (_name, get, guid) => {
      setMockCollection("works", [makeWorkEntry("w")]);
      const xml = await (await get({ site } as never)).text();
      expect(xml).toContain(
        "&lt;a href=&quot;https://example.com&quot;&gt;LP を開く&lt;/a&gt;"
      );
      expect(xml).toContain(`<guid isPermaLink="false">${guid}</guid>`);
      expect(xml).toContain("<link>https://www.keroway.com/works/w/</link>");
      assertNamespacesDeclared(xml);
    }
  );

  it.each([
    ["works/rss.xml", getWorksRssXml],
    ["feed.xml", getFeedXml],
  ])(
    "%s: repoUrl との異同でリンクの表記を変える (#1339)",
    async (_name, get) => {
      const url = "https://example.com";
      for (const [repoUrl, label] of [
        [url, "Repository を開く"],
        ["https://github.com/example/repo", "LP を開く"],
        [undefined, "LP を開く"],
      ]) {
        const entry = makeWorkEntry("w") as { data: { repoUrl?: string } };
        entry.data.repoUrl = repoUrl;
        setMockCollection("works", [entry as never]);
        const xml = await (await get({ site } as never)).text();
        expect(xml).toContain(
          `&lt;a href=&quot;${url}&quot;&gt;${label}&lt;/a&gt;`
        );
      }
    }
  );

  it("works/rss.xml: xmlns:dc を宣言し dc:creator を出力する", async () => {
    setMockCollection("works", [makeWorkEntry("w")]);
    const xml = await (await getWorksRssXml({ site } as never)).text();
    expect(xml).not.toContain("<author>");
    expect(xml).toContain("<dc:creator>keroway</dc:creator>");
    assertNamespacesDeclared(xml);
  });
});
