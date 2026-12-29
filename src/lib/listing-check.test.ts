import { describe, expect, it } from "vitest";
import { findListingProblems } from "./listing-check";

const expected = ["a", "b", "日本語"];
const hrefs = [
  "/blog/a/",
  "/blog/b/",
  `/blog/${encodeURIComponent("日本語")}/`,
];

describe("findListingProblems", () => {
  it("過不足も重複もなければ空", () => {
    expect(findListingProblems(hrefs, expected)).toEqual([]);
  });

  it("1 件欠けると掲載漏れを返す", () => {
    expect(findListingProblems(hrefs.slice(1), expected)).toEqual([
      "掲載漏れ: a",
    ]);
  });

  it("同数で 1 件重複すると重複と掲載漏れを返す", () => {
    const dup = ["/blog/a/", "/blog/a/", hrefs[2]];
    expect(findListingProblems(dup, expected)).toEqual([
      "重複: a (2 回)",
      "掲載漏れ: b",
    ]);
  });

  it("公開対象外の記事が載ると想定外を返す", () => {
    expect(findListingProblems([...hrefs, "/blog/draft/"], expected)).toEqual([
      "想定外: draft",
    ]);
  });
});
