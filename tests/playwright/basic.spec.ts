import { expect, test } from "@playwright/test";

// JSON-LD の image は文字列 / 配列 / ImageObject のいずれの形でも許容されるため、
// どの形でも先頭の URL 文字列を取り出して検証できるよう正規化する。
function extractImageUrl(image: unknown): string | undefined {
  const pick = (v: unknown): string | undefined => {
    if (typeof v === "string") return v;
    if (
      v &&
      typeof v === "object" &&
      typeof (v as { url?: unknown }).url === "string"
    ) {
      return (v as { url: string }).url;
    }
    return undefined;
  };
  if (Array.isArray(image)) return pick(image[0]);
  return pick(image);
}

function parseJsonPayload<T>(payload: string): T {
  try {
    return JSON.parse(payload) as T;
  } catch (error) {
    throw new Error(
      `invalid JSON-LD payload: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

test.describe("SEO: JSON-LD structured data", () => {
  test("homepage outputs WebSite and Person JSON-LD", async ({ page }) => {
    await page.goto("/");
    const ldJson = page.locator('script[type="application/ld+json"]');
    const count = await ldJson.count();
    expect(count).toBeGreaterThanOrEqual(2);
    const payloads = await ldJson.allTextContents();
    const parsed = payloads.map((payload) =>
      parseJsonPayload<Record<string, unknown>>(payload)
    );

    const website = parsed.find((entry) => entry["@type"] === "WebSite");
    if (!website) throw new Error("WebSite JSON-LD not found");
    expect(website.url).toMatch(/^https:\/\/www\.keroway\.com\/?$/);

    const person = parsed.find((entry) => entry["@type"] === "Person");
    if (!person) throw new Error("Person JSON-LD not found");
    expect(person.jobTitle).toBe("Software Engineer");
    expect(person.description).toContain("ソフトウェアエンジニア");
    expect(person.knowsAbout).toContain("AI 活用開発");
  });

  test("blog post outputs BlogPosting JSON-LD alongside WebSite", async ({
    page,
  }) => {
    await page.goto("/blog");
    const firstPostLink = page
      .locator("div.posts-list > article.post-row")
      .first()
      .locator("a.post-row__link");
    const postHref = await firstPostLink.getAttribute("href");
    if (!postHref) throw new Error("post href not found");
    await page.goto(postHref);

    const ldJson = page.locator('script[type="application/ld+json"]');
    await expect(ldJson).toHaveCount(4);
    const payloads = await ldJson.allTextContents();
    const parsed = payloads.map((payload) =>
      parseJsonPayload<Record<string, unknown>>(payload)
    );
    const types = parsed.map((p) => p["@type"]);
    expect(types).toContain("Person");
    expect(types).toContain("WebSite");
    expect(types).toContain("BreadcrumbList");
    expect(types).toContain("BlogPosting");
    const post = parsed.find((entry) => entry["@type"] === "BlogPosting");
    if (!post) throw new Error("BlogPosting JSON-LD not found");
    expect(post.headline).toBeTruthy();
    expect(post.datePublished).toMatch(/^\d{4}-\d{2}-\d{2}/);
    expect((post.author as { name?: string } | undefined)?.name).toBeTruthy();
    expect(post.url).toMatch(/^https:\/\/www\.keroway\.com\/blog\/.+\/$/);

    // OG 画像生成 (gen-og-default.ts / heroImage) のデグレ検知:
    // BlogPosting JSON-LD の image が有効な絶対 URL であること
    const jsonLdImage = extractImageUrl(post.image);
    expect(jsonLdImage).toBeTruthy();
    expect(jsonLdImage).toMatch(/^https?:\/\//);

    // og:image meta タグが有効な絶対 URL であること
    const ogImage = await page
      .locator('meta[property="og:image"]')
      .getAttribute("content");
    expect(ogImage).toMatch(/^https?:\/\//);

    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute(
      "content",
      "article"
    );
    await expect(
      page.locator('meta[property="article:published_time"]')
    ).toHaveAttribute("content", String(post.datePublished));
  });

  for (const path of ["/", "/blog", "/works"]) {
    test(`${path} keeps og:type website`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('meta[property="og:type"]')).toHaveAttribute(
        "content",
        "website"
      );
      await expect(page.locator('meta[property^="article:"]')).toHaveCount(0);
    });
  }

  test("work entry keeps og:type website", async ({ page }) => {
    await page.goto("/works");
    const href = await page
      .locator('a[href^="/works/"]:not([href$=".xml"])')
      .first()
      .getAttribute("href");
    if (!href) throw new Error("work href not found");
    await page.goto(href);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute(
      "content",
      "website"
    );
  });
});

test.describe("SEO: canonical URL", () => {
  test("homepage outputs canonical URL with trailing slash", async ({
    page,
  }) => {
    await page.goto("/");
    const canonical = page.locator('link[rel="canonical"]');
    await expect(canonical).toHaveAttribute("href", "https://www.keroway.com/");
  });

  test("blog listing outputs canonical URL for site origin", async ({
    page,
  }) => {
    await page.goto("/blog");
    const canonical = page.locator('link[rel="canonical"]');
    // dev server may omit trailing slash; production SSG always adds it
    const href = await canonical.getAttribute("href");
    expect(href).toMatch(/^https:\/\/www\.keroway\.com\/blog\/?$/);
  });

  test("blog post page outputs canonical URL without query strings", async ({
    page,
  }) => {
    await page.goto("/blog");
    const firstPostLink = page
      .locator("div.posts-list > article.post-row")
      .first()
      .locator("a.post-row__link");
    const postHref = await firstPostLink.getAttribute("href");
    if (!postHref) throw new Error("post href not found");
    await page.goto(postHref);

    const canonical = page.locator('link[rel="canonical"]');
    const canonicalHref = await canonical.getAttribute("href");
    // Must be an absolute URL starting with site origin, no query string
    expect(canonicalHref).toMatch(/^https:\/\/www\.keroway\.com\/blog\/.+\/$/);
  });

  // 2 ページ目以降は canonicalUrl prop で /blog/ を指す。記事の frontmatter canonicalUrl と同じ経路
  test("canonicalUrl override applies to og:url and twitter:url", async ({
    page,
  }) => {
    await page.goto("/blog/2/");
    const expected = "https://www.keroway.com/blog/";
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      expected
    );
    for (const property of ["og:url", "twitter:url"]) {
      await expect(
        page.locator(`meta[property="${property}"]`)
      ).toHaveAttribute("content", expected);
    }
  });
});

test.describe("Tag pages", () => {
  for (const { path, title } of [
    { path: "/blog/tags/", title: "タグ一覧" },
    { path: "/blog/tags/%E8%AA%AD%E6%9B%B8/", title: "# 読書" },
    { path: "/blog/category/dev/", title: "開発・プログラミング" },
  ]) {
    test(`${path} uses the page title as the only h1`, async ({ page }) => {
      await page.goto(path);

      const h1 = page.locator("main h1");
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveClass(/kw-section-head__jp/);
      await expect(h1).toHaveText(title);
      // main の外も含めて数える (querySelectorAll は dev toolbar の shadow DOM を含まない)
      expect(
        await page.evaluate(() => document.querySelectorAll("h1").length)
      ).toBe(1);
      // 記事タイトルは h2 (タグ一覧には記事行がないので 0 件どうしになる)
      const rowTitles = page.locator(".post-row__title");
      await expect(page.locator("h2.post-row__title")).toHaveCount(
        await rowTitles.count()
      );
      if (path !== "/blog/tags/") {
        await expect(rowTitles.first()).toBeVisible();
      }
    });
  }

  test("tag page renders post listing and breadcrumb to blog", async ({
    page,
  }) => {
    await page.goto("/blog/tags/%E8%AA%AD%E6%9B%B8/");

    await expect(page).toHaveTitle(/読書/);
    const posts = page.locator("div.posts-list > article.post-row");
    await expect(posts.first()).toBeVisible();
    expect(await posts.count()).toBeGreaterThanOrEqual(1);
  });

  test("blog post page shows tag links that navigate to tag page", async ({
    page,
  }) => {
    await page.goto("/blog/book-pragmatic-programmer/");

    const tagLink = page.locator(".post__tags a").first();
    await expect(tagLink).toBeVisible();
    await tagLink.click();
    await expect(page).toHaveURL(/\/blog\/tags\//);
    const posts = page.locator("div.posts-list > article.post-row");
    await expect(posts.first()).toBeVisible();
  });

  test("blog post page outputs publish date as a single time element", async ({
    page,
  }) => {
    await page.goto("/blog/book-pragmatic-programmer/");

    const meta = page.locator(".post__meta-date");
    await expect(meta).toHaveCount(1);
    await expect(meta.locator("time")).toHaveCount(1);
    expect(await meta.evaluate((el) => el.tagName)).not.toBe("TIME");
  });
});

test.describe("Basic site functionality", () => {
  test("llms.txt endpoint returns markdown index", async ({ page }) => {
    const response = await page.goto("/llms.txt");
    expect(response?.ok()).toBeTruthy();
    await expect(page.locator("body")).toContainText("# keroway.com");
    await expect(page.locator("body")).toContainText("## Blog");
    await expect(page.locator("body")).toContainText("## Works");
  });

  test("home page renders navigation and intro text", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle(/keroway\.com/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "道すがら"
    );
  });

  test("blog listing shows posts and navigates to the first entry", async ({
    page,
  }) => {
    await page.goto("/blog");

    const postRows = page.locator("div.posts-list > article.post-row");
    const postCount = await postRows.count();
    expect(postCount).toBeGreaterThan(0);

    const firstPostLink = postRows.first().locator("a.post-row__link");
    const firstPostHref = await firstPostLink.getAttribute("href");
    expect(firstPostHref).toMatch(/^\/blog\/.+/);

    await firstPostLink.click();
    await expect(page).toHaveURL(/\/blog\//);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("article.post")).toBeVisible();
  });

  test("category filter marks 'all' as current only on the first listing page", async ({
    page,
  }) => {
    const allLink = page.locator('.filter-group a[href="/blog/"]');

    await page.goto("/blog/");
    await expect(allLink).toHaveAttribute("aria-current", "page");

    await page.goto("/blog/2/");
    await expect(allLink).not.toHaveAttribute("aria-current", "page");
    await expect(
      page.locator('.filter-group [aria-current="page"]')
    ).toHaveCount(0);
  });

  test("about page renders bio information", async ({ page }) => {
    await page.goto("/about");

    await expect(page).toHaveTitle(/About/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("section.masthead")).toContainText(
      "software engineer"
    );
  });

  test("works listing and detail page render project links", async ({
    page,
  }) => {
    await page.goto("/works");

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "作ったものと、"
    );

    const worksCards = page.locator("ul.works-grid > li");
    expect(await worksCards.count()).toBeGreaterThanOrEqual(2);

    await expect(
      worksCards.filter({
        has: page.getByRole("heading", { name: "obsidian-clipper" }),
      })
    ).toHaveCount(1);

    await expect(
      page.getByLabel("primary").getByRole("link", { name: /works/i })
    ).toHaveAttribute("aria-current", "page");

    const timelineCard = worksCards.filter({
      has: page.getByRole("heading", { name: "timeline-dsl" }),
    });
    await timelineCard.getByRole("link", { name: "詳しく" }).click();

    await expect(page).toHaveURL(/\/works\/timeline-dsl\/$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "timeline-dsl" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "LP を開く" }).first()
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Repository" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Demo" }).first()
    ).toBeVisible();
    const detailWorksLink = page
      .getByLabel("primary")
      .getByRole("link", { name: /works/i });
    await expect(detailWorksLink).not.toHaveAttribute("aria-current", "page");
    await expect(detailWorksLink).toHaveAttribute("data-section", "true");
  });

  const demo = "https://keroway.github.io/timeline-dsl/";
  const clipper = "https://github.com/keroway/obsidian-clipper";
  const tdsl = "https://github.com/keroway/obsidian-tdsl";
  const lp = "https://timeline-dsl-lp.pages.dev/";
  const repo = "https://github.com/keroway/timeline-dsl";
  const naze = "https://naze.keroway.com/";
  for (const { slug, links, demoUrl } of [
    {
      slug: "obsidian-clipper",
      links: [
        ["Repository を開く →", clipper],
        ["GitHub を見る →", clipper],
      ],
    },
    {
      slug: "obsidian-tdsl",
      links: [
        ["Repository を開く →", tdsl],
        ["GitHub を見る →", tdsl],
      ],
      demoUrl: demo,
    },
    {
      slug: "timeline-dsl",
      links: [
        ["LP を開く →", lp],
        ["Repository", repo],
        ["LP を見る →", lp],
        ["GitHub", repo],
      ],
      demoUrl: demo,
    },
    {
      slug: "naze-no-saki",
      links: [
        ["LP を開く →", naze],
        ["LP を見る →", naze],
      ],
    },
  ]) {
    test(`works ${slug} has one button per distinct destination`, async ({
      page,
    }) => {
      await page.goto(`/works/${slug}/`);
      // 本文は数えず、ボタン群だけを比べる (#1339)。Demo は別に確認する。
      const all = page.locator(".work-hero__actions a, .work-cta__actions a");
      const buttons = all.filter({ hasNotText: "Demo" });
      await expect(buttons).toHaveText(links.map(([name]) => name));
      for (const [i, [, href]] of links.entries()) {
        await expect(buttons.nth(i)).toHaveAttribute("href", href);
      }
      const demos = all.filter({ hasText: "Demo" });
      await expect(demos).toHaveCount(demoUrl ? 2 : 0);
      for (const link of await demos.all()) {
        await expect(link).toHaveAttribute("href", demoUrl ?? "");
      }
    });
  }

  test("works body keeps space between consecutive paragraphs", async ({
    page,
  }) => {
    await page.goto("/works/reflectorbit/");
    const gaps = await page
      .locator(".work-entry__content p + p")
      .evaluateAll((paragraphs) =>
        paragraphs.map(
          (p) =>
            p.getBoundingClientRect().top -
            (p.previousElementSibling?.getBoundingClientRect().bottom ?? 0)
        )
      );
    expect(gaps.length).toBeGreaterThan(0);
    for (const gap of gaps) {
      expect(gap).toBeGreaterThan(0);
    }
  });

  test("works cards label the external link by destination", async ({
    page,
  }) => {
    await page.goto("/works");
    const external = (href: string) =>
      page.locator(`.work-card__external[href="${href}"]`);
    await expect(external(clipper)).toHaveText("GitHub を見る");
    await expect(external(tdsl)).toHaveText("GitHub を見る");
    await expect(external(lp)).toHaveText("LP を見る");
    await expect(external(naze)).toHaveText("LP を見る");
  });
});
