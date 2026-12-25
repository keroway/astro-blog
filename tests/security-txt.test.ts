import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// public/.well-known/security.txt (RFC 9116) の回帰テスト (#1331)。
// Canonical は正規ホストと、Contact は SECURITY.md の非公開報告窓口と一致させる。
// Expires は切れる 30 日前に落として更新を促す。
const read = (path: string) =>
  readFileSync(join(import.meta.dirname, "..", path), "utf8");

const securityTxt = read("public/.well-known/security.txt");

const fields = (name: string) =>
  securityTxt
    .split("\n")
    .filter((line) => line.startsWith(`${name}:`))
    .map((line) => line.slice(name.length + 1).trim());

describe("security.txt", () => {
  it("Canonical が astro.config.mjs の既定の siteUrl を指す", () => {
    const siteUrl = read("astro.config.mjs").match(
      /const siteUrl = process\.env\.SITE_URL \?\? "([^"]+)"/
    )?.[1];
    expect(siteUrl).toBeDefined();
    expect(fields("Canonical")).toEqual([
      new URL("/.well-known/security.txt", siteUrl).href,
    ]);
  });

  it("SECURITY.md が案内する報告窓口を最優先の Contact にする", () => {
    const reportUrl = read("SECURITY.md").match(
      /https:\/\/github\.com\/[^\s)]+\/security\/advisories\/new/
    )?.[0];
    expect(reportUrl).toBeDefined();
    expect(fields("Contact")[0]).toBe(reportUrl);
  });

  it("Expires が 30 日以上先にある", () => {
    const [expires, ...rest] = fields("Expires");
    expect(rest).toEqual([]);
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    expect(Date.parse(expires)).toBeGreaterThan(Date.now() + thirtyDays);
  });
});
