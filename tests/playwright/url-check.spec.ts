import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { readPosts } from "../../scripts/read-posts.ts";
import { findListingProblems } from "../../src/lib/listing-check.ts";
import { publishedAt } from "../../src/lib/publish-check.ts";

// 互換性を維持すべき既存ブログ記事のスラグ (一覧ページとは独立した基準集合)。
// 記事を意図的に削除・改名する場合は、リダイレクトを用意したうえでここも更新する (#1103)。
const BASELINE_BLOG_SLUGS = [
  "apache-solr-1",
  "arduino-rgb-led",
  "beautifulsoup4-1",
  "beautifulsoup4-2",
  "book-expert-angular",
  "book-pragmatic-programmer",
  "book-programmers-math-2nd-edition",
  "book-software-dev-masterpieces",
  "book-software-globalization",
  "book-working-with-programmers",
  "clojure",
  "cloud9-php",
  "code-org",
  "dwitter",
  "ebooks",
  "elixir",
  "esp-wroom02-dip-kit-soldering",
  "gae-sendmail-test",
  "getting-started-with-python-web-scraping",
  "go",
  "google-cloud-source-repositories",
  "hackmd-io",
  "kotlin",
  "laser-distance-module-vl53l0x",
  "macos-high-sierra-x11-forwarding",
  "maker-faire-tokyo-2018",
  "maker-faire-tokyo",
  "mastodon-on-docker-2",
  "mastodon-on-docker",
  "mozilla-ssl-configuration-generator",
  "nerodia-1",
  "nerodia-2",
  "nerodia-3",
  "nginx",
  "oled-display-ssd1306",
  "pico-arduino-compatible-board",
  "python-docx",
  "raspberry-pi-event-attend",
  "raspberry-pi-event",
  "raspberrypi3-setup-2",
  "raspberrypi3-setup",
  "repl-it",
  "rust-on-codeanywhere",
  "rust-preview",
  "scratch3-0",
  "shopping-and-soldering",
  "stackedit",
  "tech-ebooks-domestic",
  "unity-chan",
  "unity-sample",
  "xamarin-2",
  "xamarin",
];

test.describe("URL compatibility check", () => {
  test("baseline blog post URLs return 200 independent of the listing", async ({
    request,
  }) => {
    const results = await Promise.all(
      BASELINE_BLOG_SLUGS.map(async (slug) => {
        const href = `/blog/${encodeURIComponent(slug)}/`;
        const res = await request.get(href);
        return { href, status: res.status() };
      })
    );
    const failures = results.filter((r) => r.status !== 200);
    expect(
      failures,
      `baseline URLs not returning 200:\n${failures.map((f) => `  ${f.href} → ${f.status}`).join("\n")}`
    ).toHaveLength(0);
  });

  test("all blog post URLs return 200", async ({ request, page }) => {
    test.setTimeout(180_000);

    // ページネーション対応のため、全ページの記事 URL を収集する
    const allHrefs: string[] = [];
    let nextUrl: string | null = "/blog";
    let pageCount = 0;
    while (nextUrl) {
      await page.goto(nextUrl);
      const pageHrefs = await page
        .locator("a.post-row__link")
        .evaluateAll((els: Element[]) =>
          els
            .map((el) => el.getAttribute("href"))
            .filter((h): h is string => h !== null)
        );
      allHrefs.push(...pageHrefs);
      pageCount++;

      // 次のページへのリンクを探す (「古い記事 →」ボタン)
      const nextLink = page
        .locator('.pagination a:has-text("古い記事")')
        .first();
      if (await nextLink.isVisible()) {
        nextUrl = await nextLink.getAttribute("href");
      } else {
        nextUrl = null;
      }
    }

    // 公開対象の記事と過不足・重複なく一致すること (#1315)
    const expectedSlugs = publishedAt(
      readPosts(join(process.cwd(), "src", "content", "blog")),
      new Date()
    ).map((post) => post.slug);
    expect(
      findListingProblems(allHrefs, expectedSlugs),
      `blog listing (${pageCount} ページ) should match published posts`
    ).toEqual([]);

    const results = await Promise.all(
      allHrefs.map(async (href: string) => {
        const res = await request.get(href);
        return { href, status: res.status() };
      })
    );

    const failures = results.filter((r) => r.status !== 200);
    expect(
      failures,
      `URLs not returning 200:\n${failures.map((f) => `  ${f.href} → ${f.status}`).join("\n")}`
    ).toHaveLength(0);
  });

  test("/rss.xml returns 200", async ({ request }) => {
    const res = await request.get("/rss.xml");
    expect(res.status(), "/rss.xml should return 200").toBe(200);
  });

  test("/works/rss.xml returns 200", async ({ request }) => {
    const res = await request.get("/works/rss.xml");
    expect(res.status(), "/works/rss.xml should return 200").toBe(200);
  });

  // #1166: 同じフィードの自動検出タグを重複して出力しない。
  // BaseHead は本番オリジンの絶対 URL を出すため、pathname で比較する。
  for (const path of ["/", "/blog/", "/works/"]) {
    test(`${path} lists each RSS auto-discovery feed once`, async ({
      page,
    }) => {
      await page.goto(path);

      const feeds = await page
        .locator('head > link[rel="alternate"][type="application/rss+xml"]')
        .evaluateAll((els) =>
          els.map((el) => new URL((el as HTMLLinkElement).href).pathname)
        );

      expect(feeds.sort()).toEqual(["/feed.xml", "/rss.xml", "/works/rss.xml"]);
    });
  }

  test("OG image endpoint returns a valid PNG for a known post", async ({
    request,
  }) => {
    // book-pragmatic-programmer は ASCII スラグの記事
    // src/content/blog/book-pragmatic-programmer.mdoc が存在する前提
    const slug = "book-pragmatic-programmer";
    const res = await request.get(`/og/${slug}.png`);
    expect(res.status(), `/og/${slug}.png should return 200`).toBe(200);
    expect(
      res.headers()["content-type"],
      "response should be image/png"
    ).toContain("image/png");
    const body = await res.body();
    expect(
      body.length,
      "PNG body should have meaningful content (> 1KB)"
    ).toBeGreaterThan(1000);
  });

  test("/api/trigger-build returns 401 when CRON_SECRET is set and token is wrong", async ({
    request,
  }) => {
    // CI では CRON_SECRET が設定されているため、このテストが必ず走る。
    // ローカル dev では CRON_SECRET が未設定なので、この spec だけ
    // CI: CRON_SECRET=ci-test-secret で上書きして認証チェックを確認する。
    const res = await request.get("/api/trigger-build", {
      headers: { Authorization: "Bearer wrongtoken" },
    });
    expect(res.status(), "wrong token should return 401").toBe(401);

    // Bearer ヘッダーなし → 401
    const missing = await request.get("/api/trigger-build");
    expect(missing.status(), "missing token should return 401").toBe(401);
  });

  test("/api/trigger-build accepts the correct token and reaches the deploy hook call", async ({
    request,
  }) => {
    // CRON_SECRET=ci-test-secret（package.json の test:e2e）で走る。
    // Deploy Hook の送信先は playwright.config.ts が起動するローカル fixture
    // （tests/playwright/fixtures/deploy-hook-server.mjs）に固定され、外部通信しない。
    const cronSecret = process.env.CRON_SECRET;
    test.skip(
      !cronSecret,
      "CRON_SECRET is not set locally; this test only runs where test:e2e sets it (CI)"
    );

    const res = await request.get("/api/trigger-build", {
      headers: { Authorization: `Bearer ${cronSecret}` },
    });

    expect(res.status(), "correct token should trigger the hook").toBe(200);
    expect(await res.json()).toEqual({ triggered: true });

    const hookPort = process.env.DEPLOY_HOOK_PORT ?? "4336";
    const hook = await request.get(`http://127.0.0.1:${hookPort}/__posts`);
    const { posts } = await hook.json();
    expect(posts, "local deploy hook should receive the POST").toBeGreaterThan(
      0
    );
  });

  test("og:image meta tags include width/height/alt", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.locator('head > meta[property="og:image"]'),
      "og:image should be present on the homepage"
    ).toHaveCount(1);
    await expect(
      page.locator('head > meta[property="og:image:width"]')
    ).toHaveAttribute("content", "1200");
    await expect(
      page.locator('head > meta[property="og:image:height"]')
    ).toHaveAttribute("content", "630");

    const ogAlt = await page
      .locator('head > meta[property="og:image:alt"]')
      .getAttribute("content");
    expect(ogAlt, "og:image:alt should be non-empty").toBeTruthy();

    const twAlt = await page
      .locator('head > meta[property="twitter:image:alt"]')
      .getAttribute("content");
    expect(twAlt, "twitter:image:alt should be non-empty").toBeTruthy();
  });

  // #1225: SNS カードは SVG を扱えないので、SVG ヒーローの制作物は PNG を指定する
  test("works with an SVG hero use a PNG og:image with its real size", async ({
    page,
    request,
  }) => {
    await page.goto("/works/obsidian-clipper/");

    const meta = (property: string) =>
      page
        .locator(`head > meta[property="${property}"]`)
        .getAttribute("content");
    const ogImage = await meta("og:image");
    expect(ogImage, "og:image should be present").toBeTruthy();
    expect(ogImage).toMatch(/\.png$/);
    expect(await meta("twitter:image")).toBe(ogImage);

    const res = await request.get(new URL(ogImage as string).pathname);
    expect(res.ok(), "og:image should be fetchable").toBeTruthy();
    // PNG の IHDR: 幅は 16 byte 目、高さは 20 byte 目 (big endian)
    const png = await res.body();
    expect(String(png.readUInt32BE(16))).toBe(await meta("og:image:width"));
    expect(String(png.readUInt32BE(20))).toBe(await meta("og:image:height"));
  });

  test("built works pages never point og:image/twitter:image at SVG", () => {
    const worksDir = join(process.cwd(), "dist", "client", "works");
    const pages = readdirSync(worksDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(worksDir, entry.name, "index.html"));
    expect(pages.length).toBeGreaterThan(0);

    for (const file of pages) {
      const images = [
        ...readFileSync(file, "utf8").matchAll(
          /<meta property="(?:og|twitter):image" content="([^"]+)"/g
        ),
      ].map((m) => m[1]);
      expect(images, file).toHaveLength(2);
      for (const url of images) expect(url, file).not.toMatch(/\.svg(\?|$)/);
    }
  });

  test("works detail page has JSON-LD with SoftwareApplication schema", async ({
    page,
  }) => {
    await page.goto("/works/timeline-dsl/");

    const allJsonLd = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();

    const softwareSchema = allJsonLd
      .map((text) => JSON.parse(text))
      .find((s) => s["@type"] === "SoftwareApplication");

    expect(
      softwareSchema,
      "SoftwareApplication JSON-LD should be present on works page"
    ).toBeTruthy();

    expect(softwareSchema.name).toBeTruthy();
    expect(softwareSchema.description).toBeTruthy();
    expect(softwareSchema.dateCreated).toBeTruthy();
    expect(softwareSchema.url).toBeTruthy();
  });

  // sitemap-index.xml is generated only at build time (astro build),
  // not served by the dev server. Verify the build artifact exists instead.
  // ADR 0005 (Vercel adapter 導入) 以降は SSG 静的アセットが dist/client/ に出力される。
  test("sitemap-index.xml is generated at build time", () => {
    const distSitemap = join(
      process.cwd(),
      "dist",
      "client",
      "sitemap-index.xml"
    );
    const distSitemap0 = join(process.cwd(), "dist", "client", "sitemap-0.xml");
    expect(
      existsSync(distSitemap),
      "dist/client/sitemap-index.xml must exist after build"
    ).toBe(true);
    expect(
      existsSync(distSitemap0),
      "dist/client/sitemap-0.xml must exist after build"
    ).toBe(true);
  });

  // #1100: noindex の /blog/2/ 以降はサイトマップに載せない
  test("sitemap-0.xml excludes paginated blog lists", () => {
    const xml = readFileSync(
      join(process.cwd(), "dist", "client", "sitemap-0.xml"),
      "utf8"
    );
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.some((u) => /\/blog\/$/.test(u))).toBe(true);
    expect(locs.filter((u) => /\/blog\/\d+\/?$/.test(u))).toEqual([]);
  });

  // #1361: noindex は 2 ページ目以降だけに付ける
  test("only paginated blog lists after the first are noindex", () => {
    const blogDir = join(process.cwd(), "dist", "client", "blog");
    const robotsIn = (file: string) => {
      const [head] = readFileSync(file, "utf8").split("</head>");
      // 属性の順序に依存せず、meta タグ単位で name と content を読む
      return [...head.matchAll(/<meta\s[^>]*>/g)]
        .filter(([tag]) => /\sname="robots"/.test(tag))
        .map(([tag]) => /\scontent="([^"]*)"/.exec(tag)?.[1] ?? "");
    };

    expect(
      robotsIn(join(blogDir, "index.html")).filter((c) =>
        c.includes("noindex")
      ),
      "/blog/ must not be noindex"
    ).toEqual([]);

    const laterPages = readdirSync(blogDir).filter((name) =>
      /^\d+$/.test(name)
    );
    expect(laterPages).toContain("2");
    for (const name of laterPages) {
      expect(
        robotsIn(join(blogDir, name, "index.html")),
        `/blog/${name}/`
      ).toEqual(["noindex, follow"]);
    }
  });
});
