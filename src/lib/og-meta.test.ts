import { describe, expect, it } from "vitest";
import { buildOgTypeMeta } from "./og-meta";

describe("buildOgTypeMeta", () => {
  const publishedTime = new Date("2026-01-02T00:00:00Z");

  it("article 未指定は website のみ", () => {
    expect(buildOgTypeMeta()).toEqual([
      { property: "og:type", content: "website" },
    ]);
  });

  it("記事は article と公開日を出し、更新日がなければ出さない", () => {
    expect(buildOgTypeMeta({ publishedTime })).toEqual([
      { property: "og:type", content: "article" },
      {
        property: "article:published_time",
        content: "2026-01-02T00:00:00.000Z",
      },
    ]);
  });

  it("更新日があれば modified_time も出す", () => {
    expect(
      buildOgTypeMeta({
        publishedTime,
        modifiedTime: new Date("2026-03-04T00:00:00Z"),
      })
    ).toContainEqual({
      property: "article:modified_time",
      content: "2026-03-04T00:00:00.000Z",
    });
  });
});
