import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { query } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runBackfill } from "./backfill-alt-text.ts";
import { suggestDescription } from "./backfill-descriptions.ts";
import { suggestAlt } from "./suggest-alt.ts";
import { requestSuggestion } from "./suggest-frontmatter.ts";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-sdk-options-"));
  fs.writeFileSync(path.join(dir, "a.png"), "png");
  fs.writeFileSync(
    path.join(dir, "post.md"),
    "---\ntitle: t\n---\n\n![](/a.png)\n"
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

// query() を呼ぶスクリプトと、その呼び出しを起こす方法。
const CALLERS: Record<string, (queryFn: typeof query) => Promise<unknown>> = {
  "backfill-alt-text.ts": (queryFn) =>
    runBackfill([path.join(dir, "post.md")], {
      write: false,
      queryFn,
      publicDir: dir,
    }),
  "backfill-descriptions.ts": (queryFn) =>
    suggestDescription(path.join(dir, "post.md"), queryFn),
  "suggest-alt.ts": (queryFn) =>
    suggestAlt(path.join(dir, "a.png"), "image/png", "t", "b", "c", queryFn),
  "suggest-frontmatter.ts": (queryFn) => requestSuggestion("p", queryFn),
};

describe("Agent SDK の呼び出しオプション", () => {
  it("scripts 配下の SDK 呼び出し箇所をすべて検査対象にしている", () => {
    const sites = fs
      .readdirSync(import.meta.dirname, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .flatMap((file) => {
        const source = fs.readFileSync(
          path.join(import.meta.dirname, file),
          "utf8"
        );
        if (!source.includes("@anthropic-ai/claude-agent-sdk")) return [];
        const calls = source.match(/\b(?:query|queryFn)\s*\(/g) ?? [];
        return calls.map(() => file);
      });
    // 1 ファイルに呼び出しを増やしたら、CALLERS にその経路の検査を足す
    expect(sites.sort()).toEqual(Object.keys(CALLERS).sort());
  });

  it.each(Object.keys(CALLERS))(
    "%s は組み込みツールを無効にし、権限確認を省略しない",
    async (name) => {
      const queryFn = vi.fn((_params: Parameters<typeof query>[0]) =>
        (async function* () {
          yield {
            type: "result",
            subtype: "success",
            structured_output: { alt: "説明", description: "説明" },
          };
        })()
      );

      await CALLERS[name](queryFn as unknown as typeof query);

      expect(queryFn).toHaveBeenCalledTimes(1);
      const { options } = queryFn.mock.calls[0][0];
      expect(options?.tools).toEqual([]);
      expect(options?.permissionMode).toBe("dontAsk");
      expect(options).not.toHaveProperty("allowDangerouslySkipPermissions");
    }
  );
});
