import path from "node:path";
import type { query } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { collectImageRefs, decideExitCode, suggestAlt } from "./suggest-alt.ts";

const IMG = path.resolve(import.meta.dirname, "../public/og-default.png");

function stub(message: unknown): typeof query {
  return (() =>
    (async function* () {
      yield message;
    })()) as unknown as typeof query;
}

describe("collectImageRefs", () => {
  it("コードフェンス内の画像例は対象にせず、本文の画像だけ返す", () => {
    const content = [
      "---",
      "title: t",
      "---",
      "```md",
      "![](/og-default.png)",
      "```",
      "",
      "![](/og-default.png)",
    ].join("\n");
    const refs = collectImageRefs(content, "post.md");
    expect(refs).toHaveLength(1);
    expect(refs[0].line).toBe(8);
  });

  it("タイトルを宛先から分離し、対応する丸括弧は宛先に残す（#1287）", () => {
    const content = [
      "![](/icon-192.png)",
      '![](/icon-192.png "題")',
      "![](/figure(1).png)",
      "![]( /icon-192.png '題' )",
    ].join("\n");
    const refs = collectImageRefs(content, "a.mdoc");
    expect(refs.map((r) => [r.line, r.src])).toEqual([
      [1, "/icon-192.png"],
      [2, "/icon-192.png"],
      [3, "/figure(1).png"],
      [4, "/icon-192.png"],
    ]);
  });
});

describe("decideExitCode", () => {
  it("生成対象があり候補が 0 件なら 1", () => {
    expect(decideExitCode({ generated: 0, failed: 1 })).toBe(1);
  });

  it("1 件でも成功していれば 0", () => {
    expect(decideExitCode({ generated: 1, failed: 2 })).toBe(0);
  });

  it("生成対象が無ければ 0", () => {
    expect(decideExitCode({ generated: 0, failed: 0 })).toBe(0);
  });
});

describe("suggestAlt", () => {
  it("SDK がエラー結果を返したら null", async () => {
    const result = await suggestAlt(
      IMG,
      "image/png",
      "t",
      "b",
      "c",
      stub({ type: "result", subtype: "error_max_turns" })
    );
    expect(result).toBeNull();
  });

  it("成功結果の structured_output を返す", async () => {
    const result = await suggestAlt(
      IMG,
      "image/png",
      "t",
      "b",
      "c",
      stub({
        type: "result",
        subtype: "success",
        structured_output: { alt: "テスト用の画像説明" },
      })
    );
    expect(result).toEqual({ alt: "テスト用の画像説明" });
  });
});
