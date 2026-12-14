import { describe, expect, it } from "vitest";
import { isSitemapIncluded } from "./sitemap-filter.ts";

describe("isSitemapIncluded", () => {
  it.each([
    "https://www.keroway.com/",
    "https://www.keroway.com/blog/",
    "https://www.keroway.com/blog/hello-world/",
    "https://www.keroway.com/blog/2024-review/",
    "https://www.keroway.com/works/",
  ])("掲載する: %s", (url) => {
    expect(isSitemapIncluded(url)).toBe(true);
  });

  it.each([
    "https://www.keroway.com/blog/2/",
    "https://www.keroway.com/blog/3",
    "https://www.keroway.com/blog/10/",
    "https://www.keroway.com/admin/",
    "https://www.keroway.com/api/trigger-build",
  ])("除外する: %s", (url) => {
    expect(isSitemapIncluded(url)).toBe(false);
  });
});
