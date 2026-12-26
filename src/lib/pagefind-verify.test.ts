import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findPagefindIndexProblems } from "./pagefind-verify";

const ARTICLE = `<meta property="og:type" content="article"><div class="post__content" data-pagefind-body id="post-content"></div>`;

let dir: string;

function write(file: string, content: string) {
  const target = join(dir, file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function writeEntry(languages: Record<string, number>) {
  write(
    "pagefind/pagefind-entry.json",
    JSON.stringify({
      languages: Object.fromEntries(
        Object.entries(languages).map(([name, count]) => [
          name,
          { page_count: count },
        ])
      ),
    })
  );
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pagefind-verify-"));
  write("blog/a/index.html", ARTICLE);
  write("blog/b/index.html", ARTICLE);
  write("blog/index.html", `<meta property="og:type" content="website">`);
  write("pagefind/pagefind.js", "");
  writeEntry({ ja: 1, en: 1 });
  write("pagefind/fragment/ja_1.pf_fragment", "");
  write("pagefind/fragment/en_1.pf_fragment", "");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("findPagefindIndexProblems", () => {
  it("全記事が索引にあれば問題なし (page_count は言語を合算する)", () => {
    expect(findPagefindIndexProblems(dir)).toEqual([]);
  });

  it("記事 1 件の検索用属性の欠落を報告する", () => {
    // 本文中にエスケープされた属性名があっても、属性があるとは扱わない。
    write(
      "blog/b/index.html",
      `<meta property="og:type" content="article"><code>&lt;div data-pagefind-body&gt;</code>`
    );
    expect(findPagefindIndexProblems(dir)).toEqual([
      "data-pagefind-body がありません: blog/b/index.html",
    ]);
  });

  it("索引件数の不足を報告する", () => {
    writeEntry({ ja: 1 });
    expect(findPagefindIndexProblems(dir)).toEqual([
      "索引の page_count が記事数と一致しません: 1 / 2",
    ]);
  });

  it("フラグメントの不足を報告する", () => {
    unlinkSync(join(dir, "pagefind/fragment/en_1.pf_fragment"));
    expect(findPagefindIndexProblems(dir)).toEqual([
      "フラグメント数が記事数と一致しません: 1 / 2",
    ]);
  });

  it("検索バンドルのファイル不足を報告する", () => {
    unlinkSync(join(dir, "pagefind/pagefind.js"));
    unlinkSync(join(dir, "pagefind/pagefind-entry.json"));
    expect(findPagefindIndexProblems(dir)).toEqual([
      "pagefind.js がありません",
      "pagefind-entry.json がありません",
    ]);
  });

  it("記事 HTML が 0 件なら成功扱いにしない", () => {
    rmSync(join(dir, "blog"), { recursive: true });
    expect(findPagefindIndexProblems(dir)).toContain(
      "記事詳細 HTML が 1 件もありません"
    );
  });
});
