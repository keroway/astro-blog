import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// 記事詳細の判定には検索用属性を使わない (属性が欠けた記事も期待件数に含めるため)。
// og:type=article は BlogPost レイアウトだけが出力する。
const ARTICLE_META = /<meta property="og:type" content="article"/;
const SEARCH_BODY = /<[a-z][^<>]*\sdata-pagefind-body(?=[\s=/>])/i;

interface PagefindEntry {
  languages: Record<string, { page_count: number }>;
}

/**
 * ビルド成果物 (`dist/client`) の Pagefind 索引に公開記事がすべて含まれるかを検査し、
 * 問題の一覧を返す (空なら正常)。期待件数は記事詳細 HTML から求める (#1340)。
 */
export function findPagefindIndexProblems(clientDir: string): string[] {
  const problems: string[] = [];
  const articles = readdirSync(clientDir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".html"))
    .map((file) => join(clientDir, file))
    .map((file) => ({ file, html: readFileSync(file, "utf8") }))
    .filter(({ html }) => ARTICLE_META.test(html));
  const expected = articles.length;
  if (expected === 0) problems.push("記事詳細 HTML が 1 件もありません");

  for (const { file, html } of articles) {
    if (!SEARCH_BODY.test(html)) {
      problems.push(
        `data-pagefind-body がありません: ${relative(clientDir, file)}`
      );
    }
  }

  const pagefindDir = join(clientDir, "pagefind");
  if (!existsSync(join(pagefindDir, "pagefind.js"))) {
    problems.push("pagefind.js がありません");
  }

  const entryPath = join(pagefindDir, "pagefind-entry.json");
  if (existsSync(entryPath)) {
    const { languages } = JSON.parse(
      readFileSync(entryPath, "utf8")
    ) as PagefindEntry;
    const indexed = Object.values(languages).reduce(
      (sum, language) => sum + language.page_count,
      0
    );
    if (indexed !== expected) {
      problems.push(
        `索引の page_count が記事数と一致しません: ${indexed} / ${expected}`
      );
    }
  } else {
    problems.push("pagefind-entry.json がありません");
  }

  const fragmentDir = join(pagefindDir, "fragment");
  const fragments = existsSync(fragmentDir)
    ? readdirSync(fragmentDir).filter((file) => file.endsWith(".pf_fragment"))
    : [];
  if (fragments.length !== expected) {
    problems.push(
      `フラグメント数が記事数と一致しません: ${fragments.length} / ${expected}`
    );
  }

  return problems;
}
