/**
 * #830 回帰テスト: コマンドパレットの非同期検索が入力順と逆順に完了しても、
 * 最新の入力に対応する結果だけが DOM に反映されることを確認する。
 *
 * src/components/CommandPalette.astro の <script> を transpile して happy-dom 上で実行し、
 * Pagefind の search / data() をスタブ化して完了順序を制御する。
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import {
  type HTMLInputElement as HappyHTMLInputElement,
  Window,
} from "happy-dom";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const flush = () => new Promise((r) => setImmediate(r));

function setup(fakePagefind: unknown) {
  const source = readFileSync(
    join(process.cwd(), "src/components/CommandPalette.astro"),
    "utf8"
  );
  const script = source.match(/<script>([\s\S]*?)<\/script>/i)?.[1];
  if (!script)
    throw new Error("CommandPalette.astro の <script> が見つからない");

  const window = new Window();
  window.document.body.innerHTML = source.split("<script>")[0];

  const code = ts
    .transpile(script, {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    })
    .replace(
      /import\([\s\S]*?pagefindPath\s*\)/,
      "Promise.resolve(fakePagefind)"
    );
  const context = vm.createContext({
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    fakePagefind,
  });
  vm.runInContext(code, context);

  const input = window.document.getElementById(
    "command-palette-input"
  ) as unknown as HappyHTMLInputElement;
  const results = window.document.getElementById("command-palette-results");
  const type = (value: string) => {
    input.value = value;
    input.dispatchEvent(new window.Event("input"));
  };
  const status = window.document.getElementById(
    "command-palette-status"
  ) as HTMLElement | null;
  return { type, results, status, input, window };
}

const page = (title: string) =>
  Promise.resolve({ url: `/${title}/`, meta: { title }, excerpt: "" });

describe("#830 CommandPalette の非同期検索の完了順序", () => {
  it("先発の検索が後発より遅れて完了しても、最新の入力の結果を維持する", async () => {
    let resolveOld: (v: unknown) => void = () => {};
    const oldData = new Promise((r) => {
      resolveOld = r;
    });
    const fakePagefind = {
      init: async () => {},
      search: async (term: string) => ({
        results: [{ data: () => (term === "old" ? oldData : page("NEWPAGE")) }],
      }),
    };
    const { type, results } = setup(fakePagefind);

    type("old");
    await flush();
    type("new");
    await flush();
    expect(results?.textContent).toContain("NEWPAGE");

    resolveOld({ url: "/old/", meta: { title: "OLDPAGE" }, excerpt: "" });
    await flush();

    expect(results?.textContent).toContain("NEWPAGE");
    expect(results?.textContent).not.toContain("OLDPAGE");
  });

  it("パレットを閉じた後に完了した検索が結果を描画しない", async () => {
    let resolveData: (v: unknown) => void = () => {};
    const pending = new Promise((r) => {
      resolveData = r;
    });
    const fakePagefind = {
      init: async () => {},
      search: async () => ({ results: [{ data: () => pending }] }),
    };
    const { type, results, window } = setup(fakePagefind);

    const toggle = () =>
      window.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "k", ctrlKey: true })
      );
    toggle();
    type("late");
    await flush();
    toggle();
    await flush();

    resolveData({ url: "/late/", meta: { title: "LATEPAGE" }, excerpt: "" });
    await flush();

    expect(results?.textContent).not.toContain("LATEPAGE");
  });
});

describe("#1329 CommandPalette の抜粋の実体参照", () => {
  it("mark タグを除き、山括弧の実体参照を文字へ戻してテキストとして表示する", async () => {
    const { type, results } = setup({
      init: async () => {},
      search: async () => ({
        results: [
          {
            data: () =>
              Promise.resolve({
                url: "/p/",
                meta: { title: "P" },
                excerpt: "Array&lt;String&gt; と <mark>語</mark>",
              }),
          },
        ],
      }),
    });

    type("zzzz-no-nav-match");
    await flush();

    const note = results?.querySelector("small");
    expect(note?.textContent).toBe("Array<String> と 語");
    expect(note?.children.length).toBe(0);
  });
});

describe("#886 CommandPalette の再描画時のフォーカス維持", () => {
  const focusSetup = () => {
    let resolveData: (v: unknown) => void = () => {};
    const pending = new Promise((r) => {
      resolveData = r;
    });
    const fakePagefind = {
      init: async () => {},
      search: async () => ({ results: [{ data: () => pending }] }),
    };
    const env = setup(fakePagefind);
    env.window.dispatchEvent(
      new env.window.KeyboardEvent("keydown", { key: "k", ctrlKey: true })
    );
    return { ...env, resolveData };
  };

  it("再描画後も残るリンクにフォーカスを戻す", async () => {
    const { type, window, resolveData } = focusSetup();
    type("Home");
    await flush();
    const link = window.document.querySelector(
      '#command-palette-results a[href="/"]'
    ) as unknown as HTMLElement;
    link.focus();
    expect(window.document.activeElement).toBe(link);

    resolveData({ url: "/p/", meta: { title: "P" }, excerpt: "" });
    await flush();

    const active = window.document.activeElement as unknown as HTMLElement;
    expect(active.getAttribute("href")).toBe("/");
  });

  it("フォーカス中のリンクが消えたら検索入力へ戻す", async () => {
    const { type, input, window, resolveData } = focusSetup();
    type("Home");
    await flush();
    const link = window.document.querySelector(
      '#command-palette-results a[href="/blog/"]'
    ) as unknown as HTMLElement;
    link.focus();

    resolveData({ url: "/p/", meta: { title: "P" }, excerpt: "" });
    await flush();

    expect(window.document.activeElement).toBe(input);
  });

  it("入力欄にフォーカスがあるときは結果へ奪わない", async () => {
    const { type, input, window, resolveData } = focusSetup();
    type("Home");
    await flush();
    input.focus();

    resolveData({ url: "/p/", meta: { title: "P" }, excerpt: "" });
    await flush();

    expect(window.document.activeElement).toBe(input);
  });
});

describe("#847 CommandPalette を開いたままのページ遷移", () => {
  it("開いたまま DOM が交換されても、遷移先の最初の Ctrl+K で開く", () => {
    const { window } = setup({
      init: async () => {},
      search: async () => ({ results: [] }),
    });
    const doc = window.document;
    const initialHtml = doc.body.innerHTML;
    const toggle = () =>
      window.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "k", ctrlKey: true })
      );
    const root = () =>
      doc.getElementById("command-palette") as unknown as HTMLElement;

    toggle();
    expect(root().hidden).toBe(false);

    doc.dispatchEvent(new window.Event("astro:before-swap"));
    doc.body.innerHTML = initialHtml;
    doc.dispatchEvent(new window.Event("astro:page-load"));
    expect(root().hidden).toBe(true);

    toggle();
    expect(root().hidden).toBe(false);
  });
});

describe("#1080 CommandPalette の0件通知", () => {
  const NO_MATCH = "一致するページや記事はありません";
  const emptyPagefind = {
    init: async () => {},
    search: async () => ({ results: [] }),
  };

  it("固定候補にも記事にも一致しないとき、status に0件を表示する", async () => {
    const { type, status, results } = setup(emptyPagefind);
    type("zzzz-no-match");
    await flush();
    expect(status?.hidden).toBe(false);
    expect(status?.textContent).toBe(NO_MATCH);
    expect(results?.children.length).toBe(0);
  });

  it("一致する入力へ変えると消え、空にすると初期候補へ戻る", async () => {
    const { type, status, results } = setup({
      init: async () => {},
      search: async (term: string) => ({
        results: term === "hit" ? [{ data: () => page("HIT") }] : [],
      }),
    });
    type("zzzz");
    await flush();
    expect(status?.hidden).toBe(false);

    type("hit");
    await flush();
    expect(status?.hidden).toBe(true);
    expect(results?.textContent).toContain("HIT");

    type("zzzz");
    await flush();
    type("");
    await flush();
    expect(status?.hidden).toBe(true);
    expect(results?.children.length).toBe(7);
  });

  it("ページ候補だけが一致するときは0件を出さない", async () => {
    const { type, status, results } = setup(emptyPagefind);
    type("Works");
    await flush();
    expect(status?.hidden).toBe(true);
    expect(results?.textContent).toContain("Works");
  });

  it("検索エラー時は0件ではなくエラーを通知する", async () => {
    const { type, status } = setup({
      init: async () => {},
      search: async () => {
        throw new Error("boom");
      },
    });
    type("zzzz");
    await flush();
    expect(status?.textContent).not.toBe(NO_MATCH);
    expect(status?.hidden).toBe(false);
  });
});

describe("#1375 CommandPalette の作品候補の上限", () => {
  it("検索に失敗したときも候補は8件までにする", async () => {
    const { type, results, window } = setup({
      init: async () => {},
      search: async () => {
        throw new Error("boom");
      },
    });
    const template = window.document.getElementById("command-palette-works");
    if (!template) throw new Error("作品候補の template が見つからない");
    template.innerHTML = Array.from(
      { length: 10 },
      (_, i) => `<a href="/works/w${i}/">zzzz-work-${i}</a>`
    ).join("");

    type("zzzz-work");
    await flush();

    expect(results?.children.length).toBe(8);
  });
});

describe("#848 CommandPalette の一時的な検索失敗からの回復", () => {
  it("search が一度失敗しても次の入力で再検索し、通知を解除する", async () => {
    let calls = 0;
    const fakePagefind = {
      init: async () => {},
      search: async () => {
        calls += 1;
        if (calls === 1) throw new Error("transient");
        return { results: [{ data: () => page("RECOVERED") }] };
      },
    };
    const { type, results, status } = setup(fakePagefind);

    type("first");
    await flush();
    expect(status?.hidden).toBe(false);

    type("second");
    await flush();
    expect(calls).toBe(2);
    expect(results?.textContent).toContain("RECOVERED");
    expect(status?.hidden).toBe(true);
  });

  it("結果 data の取得だけが失敗しても次の入力で回復する", async () => {
    let calls = 0;
    const fakePagefind = {
      init: async () => {},
      search: async () => {
        calls += 1;
        return {
          results: [
            {
              data: () =>
                calls === 1
                  ? Promise.reject(new Error("transient"))
                  : page("RECOVERED"),
            },
          ],
        };
      },
    };
    const { type, results, status } = setup(fakePagefind);

    type("first");
    await flush();
    expect(status?.hidden).toBe(false);

    type("second");
    await flush();
    expect(results?.textContent).toContain("RECOVERED");
    expect(status?.hidden).toBe(true);
  });

  it("init が初回だけ失敗しても、再入力で再初期化して検索へ復帰する (#1062)", async () => {
    let initCalls = 0;
    let searchCalls = 0;
    const fakePagefind = {
      init: async () => {
        initCalls += 1;
        if (initCalls === 1) throw new Error("init failed");
      },
      search: async () => {
        searchCalls += 1;
        return { results: [{ data: () => page("RECOVERED") }] };
      },
    };
    const { type, status } = setup(fakePagefind);

    type("first");
    await flush();
    expect(searchCalls).toBe(0);
    expect(status?.hidden).toBe(false);

    type("");
    await flush();
    type("retry");
    await flush();
    expect(initCalls).toBe(2);
    expect(searchCalls).toBe(1);
    expect(status?.hidden).toBe(true);
  });
});
