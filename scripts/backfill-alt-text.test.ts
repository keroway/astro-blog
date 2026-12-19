import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { query } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectImageRefs, runBackfill } from "./backfill-alt-text.ts";
import { applyReplacements } from "./lib/body-images.ts";

const ARTICLE = "/virtual/post.mdoc";

describe("collectImageRefs", () => {
  it("対応の取れた丸括弧を含む URL を最後まで拾い、範囲は記法全体にする", () => {
    const content = `前\n![](/images/figure(1).png "題")\n後\n`;
    const [ref] = collectImageRefs(content, ARTICLE);
    expect(ref.src).toBe("/images/figure(1).png");
    expect(ref.title).toBe("題");
    expect(content.slice(ref.start, ref.end)).toBe(
      `![](/images/figure(1).png "題")`
    );
  });

  it("置換しても URL の残りが本文に漏れない", () => {
    const content = `前\n![](/images/figure(1).png)\n後\n`;
    const [ref] = collectImageRefs(content, ARTICLE);
    const out = applyReplacements(content, [
      {
        start: ref.start,
        end: ref.end,
        text: `![説明文のテキスト](${ref.src})`,
      },
    ]);
    expect(out).toBe(`前\n![説明文のテキスト](/images/figure(1).png)\n後\n`);
  });

  it("丸括弧のない URL は従来どおり拾う", () => {
    const [ref] = collectImageRefs(`![](/a.png)`, ARTICLE);
    expect(ref.src).toBe("/a.png");
  });
});

describe("runBackfill の終了コード", () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "backfill-alt-"));
    fs.writeFileSync(path.join(dir, "a.png"), "png");
    fs.writeFileSync(path.join(dir, "b.png"), "png");
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function article(body: string): string {
    const file = path.join(dir, "post.md");
    fs.writeFileSync(file, `---\ntitle: t\n---\n\n${body}\n`);
    return file;
  }

  // alts を呼び出し順に返す。null は例外 (未ログインなど) を表す。
  function fakeQuery(...alts: (string | null)[]): typeof query {
    return (() => {
      const alt = alts.shift();
      return (async function* () {
        if (alt == null) throw new Error("not logged in");
        yield {
          type: "result",
          subtype: "success",
          structured_output: { alt },
        };
      })();
    }) as unknown as typeof query;
  }

  const run = (file: string, queryFn: typeof query, write = false) =>
    runBackfill([file], { write, queryFn, publicDir: dir });

  it("生成が全件例外で失敗すると 1", async () => {
    const file = article("![](/a.png)\n![](/b.png)");
    expect(await run(file, fakeQuery(null, null))).toBe(1);
  });

  it("候補がすべて空でも 1", async () => {
    const file = article("![](/a.png)");
    expect(await run(file, fakeQuery(""))).toBe(1);
  });

  it("対象 0 件なら 0", async () => {
    const file = article("本文だけ");
    expect(await run(file, fakeQuery())).toBe(0);
  });

  it("対象外のスキップだけなら 0", async () => {
    const file = article(
      "![](https://example.com/a.png)\n![](/missing.png)\n![](/a.svg)"
    );
    fs.writeFileSync(path.join(dir, "a.svg"), "svg");
    expect(await run(file, fakeQuery())).toBe(0);
  });

  it("public の外を指す参照は読まずにスキップする", async () => {
    const publicDir = path.join(dir, "public");
    fs.mkdirSync(publicDir);
    const file = article("![](/../a.png)");
    const queryFn = vi.fn(fakeQuery("説明のテキスト"));
    expect(await runBackfill([file], { write: true, queryFn, publicDir })).toBe(
      0
    );
    expect(queryFn).not.toHaveBeenCalled();
  });

  it("--write で一部だけ失敗した場合は成功分を書き込んで 0", async () => {
    const file = article("![](/a.png)\n![](/b.png)");
    expect(await run(file, fakeQuery("赤い画像の説明", null), true)).toBe(0);
    expect(fs.readFileSync(file, "utf8")).toContain(
      "![赤い画像の説明](/a.png)\n![](/b.png)"
    );
  });
});
