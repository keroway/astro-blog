import { describe, expect, it } from "vitest";
import { isSitemapIncluded } from "./sitemap-filter.ts";

describe("isSitemapIncluded", () => {
  it.each([
    "https://keroway.com/",
    "https://keroway.com/blog/",
    "https://keroway.com/blog/hello-world/",
    "https://keroway.com/blog/2024-review/",
    "https://keroway.com/works/",
  ])("掲載する: %s", (url) => {
    expect(isSitemapIncluded(url)).toBe(true);
  });

  it.each([
    "https://keroway.com/blog/2/",
    "https://keroway.com/blog/3",
    "https://keroway.com/blog/10/",
    "https://keroway.com/admin/",
    "https://keroway.com/api/trigger-build",
  ])("除外する: %s", (url) => {
    expect(isSitemapIncluded(url)).toBe(false);
  });
});
