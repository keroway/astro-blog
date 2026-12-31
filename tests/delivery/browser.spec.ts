// 実際の配信ヘッダー (CSP など) の下で、ブラウザでの動作を検査する (#1263)。
import { expect, type Page, test } from "@playwright/test";

/** CSP 違反と、同じホストへの失敗したリクエストを集める。 */
async function watch(page: Page, baseURL: string) {
  const problems: string[] = [];
  await page.exposeFunction("reportCsp", (v: string) => problems.push(v));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { reportCsp: (v: string) => void }).reportCsp(
        `CSP ${e.effectiveDirective}: ${e.blockedURI}`
      );
    });
  });
  page.on("response", (res) => {
    const url = new URL(res.url());
    // Vercel Analytics / Speed Insights は Vercel 以外では動かない (docs/cloudflare-compare.md)
    if (url.pathname.startsWith("/_vercel/")) return;
    if (url.origin === new URL(baseURL).origin && res.status() >= 400) {
      problems.push(`${res.status()} ${url.pathname}`);
    }
  });
  return problems;
}

for (const path of [
  "/",
  "/blog/",
  "/blog/rust-on-codeanywhere/",
  "/works/timeline-dsl/",
  "/about/",
]) {
  test(`${path} の画像とフォントが読み込まれる`, async ({ page, baseURL }) => {
    const problems = await watch(page, baseURL as string);
    await page.goto(path, { waitUntil: "networkidle" });
    const result = await page.evaluate(async () => {
      const images = [...document.images];
      for (const img of images) img.loading = "eager";
      await Promise.all(images.map((img) => img.decode().catch(() => {})));
      await document.fonts.ready;
      return {
        broken: images.filter((i) => i.naturalWidth === 0).map((i) => i.src),
        fonts: [...document.fonts]
          .filter((f) => f.status === "loaded" && !/fallback/.test(f.family))
          .map((f) => f.family.replaceAll('"', "")),
        failedFonts: [...document.fonts].filter((f) => f.status === "error")
          .length,
      };
    });
    expect(result.broken).toEqual([]);
    expect(result.failedFonts).toBe(0);
    expect(result.fonts.some((f) => f.startsWith("Shippori Mincho"))).toBe(
      true
    );
    expect(result.fonts.some((f) => f.startsWith("BIZ UDPGothic"))).toBe(true);
    expect(problems).toEqual([]);
  });
}

test("日本語で検索し、結果の記事を開ける", async ({ page, baseURL }) => {
  const problems = await watch(page, baseURL as string);
  await page.goto("/blog/", { waitUntil: "networkidle" });
  const input = page.locator(".blog-search__input");
  await expect(input).toBeEnabled();
  await input.fill("読書");
  const link = page.locator(".blog-search__result a").first();
  await expect(link).toBeVisible();
  const target = new URL((await link.getAttribute("href")) as string, baseURL);
  expect(target.origin).toBe(new URL(baseURL as string).origin);
  expect(target.pathname).toMatch(/^\/(blog|works)\/./);
  await link.click();
  await page.waitForURL((url) => url.pathname === target.pathname);
  await page.waitForLoadState("networkidle");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    `https://www.keroway.com${target.pathname}`
  );
  expect(problems).toEqual([]);
});

test("管理画面が表示され、OAuth にこのホスト名を渡す", async ({
  page,
  baseURL,
}) => {
  const problems = await watch(page, baseURL as string);
  let authUrl: URL | undefined;
  // 認証サーバーと GitHub へは進まず、要求の内容だけを調べる
  await page
    .context()
    .route("https://sveltia-cms-auth.kurokawa-y.workers.dev/**", (route) => {
      authUrl = new URL(route.request().url());
      return route.fulfill({ contentType: "text/html", body: "ok" });
    });
  await page.goto("/admin", { waitUntil: "networkidle" });
  const button = page.getByRole("button", { name: /GitHub.*にログイン/ });
  await expect(button).toBeVisible();
  expect(problems).toEqual([]);
  await button.click();
  await expect.poll(() => authUrl?.pathname).toBe("/auth");
  expect(authUrl?.searchParams.get("provider")).toBe("github");
  expect(authUrl?.searchParams.get("site_id")).toBe(
    new URL(baseURL as string).hostname
  );
});
