import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  altIssueReason,
  collectFiles,
  findAltIssues,
  isTargetRemoteHost,
} from "./lint-alt";

describe("collectFiles", () => {
  it("ドットで始まるファイルとディレクトリは列挙しない", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lint-alt-collect-"));
    fs.mkdirSync(path.join(dir, ".hidden"));
    fs.writeFileSync(path.join(dir, "post.md"), "");
    fs.writeFileSync(path.join(dir, ".draft.md"), "");
    fs.writeFileSync(path.join(dir, ".hidden", "inner.mdoc"), "");
    expect(collectFiles(dir)).toEqual([path.join(dir, "post.md")]);
  });
});

describe("isTargetRemoteHost", () => {
  it("imgur.com のホストを検出する", () => {
    expect(isTargetRemoteHost("https://imgur.com/abc.png")).toBe(true);
  });

  it("山括弧付きの URL でも検出する", () => {
    expect(isTargetRemoteHost("<https://i.imgur.com/abc.png>")).toBe(true);
    expect(
      isTargetRemoteHost("<https://lh3.googleusercontent.com/abc.png>")
    ).toBe(true);
    expect(isTargetRemoteHost("<https://example.com/abc.png>")).toBe(false);
  });

  it("imgur.com のサブドメインを検出する", () => {
    expect(isTargetRemoteHost("https://i.imgur.com/abc.png")).toBe(true);
  });

  it("googleusercontent.com のホストを検出する", () => {
    expect(
      isTargetRemoteHost("https://lh3.googleusercontent.com/abc.png")
    ).toBe(true);
  });

  it("対象外のホストは検出しない", () => {
    expect(isTargetRemoteHost("https://example.com/abc.png")).toBe(false);
  });

  it("大文字スキームでも検出する", () => {
    expect(isTargetRemoteHost("HTTPS://i.imgur.com/abc.png")).toBe(true);
    expect(isTargetRemoteHost("Http://imgur.com/abc.png")).toBe(true);
  });

  it("プロトコル相対 URL でも検出する", () => {
    expect(isTargetRemoteHost("//i.imgur.com/abc.png")).toBe(true);
    expect(isTargetRemoteHost("<//lh3.googleusercontent.com/abc.png>")).toBe(
      true
    );
    expect(isTargetRemoteHost("//example.com/abc.png")).toBe(false);
  });

  it("文字参照で書かれたホストでも検出する", () => {
    expect(isTargetRemoteHost("https://i&#46;imgur.com/x.png")).toBe(true);
    expect(isTargetRemoteHost("https://i&#x2e;imgur.com/x.png")).toBe(true);
    expect(isTargetRemoteHost("https&colon;//i&period;imgur.com/x.png")).toBe(
      true
    );
    expect(isTargetRemoteHost("<https://i&#46;imgur.com/x.png>")).toBe(true);
    expect(isTargetRemoteHost("https://exam&#46;ple.com/x.png")).toBe(false);
  });

  it("相対パスは対象外", () => {
    expect(isTargetRemoteHost("../../assets/content/blog/xxx.png")).toBe(false);
    expect(isTargetRemoteHost("/images/abc.png")).toBe(false);
  });

  it("不正な URL は対象外", () => {
    expect(isTargetRemoteHost("https://")).toBe(false);
  });
});

describe("altIssueReason", () => {
  const src = "../../assets/content/blog/xxx.png";

  it("4文字未満の alt を検出する", () => {
    expect(altIssueReason("abc", src)).toBe("alt が 4 文字未満");
  });

  it("空の alt を検出する", () => {
    expect(altIssueReason("", src)).toBe("alt が 4 文字未満");
  });

  it("プレースホルダ alt を検出する (大文字小文字を無視)", () => {
    expect(altIssueReason("Image", src)).toBe("プレースホルダ alt");
    expect(altIssueReason("enter image description here", src)).toBe(
      "プレースホルダ alt"
    );
  });

  it("数値のみの alt を検出する", () => {
    expect(altIssueReason("12345", src)).toBe("数値のみの alt");
  });

  it("imgur / googleusercontent ホストを検出する", () => {
    expect(
      altIssueReason("十分に長い説明文", "https://imgur.com/abc.png")
    ).toBe("外部ホスト画像（imgur/googleusercontent）");
  });

  it("本番で表示できない /src/ 参照を検出する", () => {
    const reason = "本番で表示できない /src/ 参照の画像";
    expect(
      altIssueReason("十分に長い説明文", "\\/src/assets/content/blog/a.png")
    ).toBe(reason);
    expect(
      altIssueReason("十分に長い説明文", "/src/assets/content/blog/a.png")
    ).toBe(reason);
    expect(
      altIssueReason("十分に長い説明文", "</src/assets/content/works/a b.png>")
    ).toBe(reason);
    expect(altIssueReason("十分に長い説明文", "/images/blog/a.png")).toBeNull();
  });

  it("問題のない alt は null を返す", () => {
    expect(altIssueReason("十分に長い説明文", src)).toBeNull();
  });
});

describe("findAltIssues", () => {
  it("段落の途中の行は参照定義とみなさず、後続の定義の宛先を使う", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-para-a.md");
    const content = [
      "説明文",
      "[x]: /local.png",
      "",
      "![画像の説明][x]",
      "",
      "[x]: https://i.imgur.com/sample.png",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 4 });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("段落の途中の外部 URL 行はローカル画像を誤検出しない", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-para-b.md");
    const content = [
      "説明文",
      "[x]: https://i.imgur.com/sample.png",
      "",
      "![画像の説明][x]",
      "",
      "[x]: /local.png",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      expect(findAltIssues(filePath)).toHaveLength(0);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("宛先の後ろに余分な語がある行は参照定義にならず、後続の有効な定義が採用される", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-trailing.md");
    const content = [
      "[shot]: ./local.png extra text",
      "",
      "[shot]: https://i.imgur.com/a.png",
      "",
      "![Screenshot][shot]",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 5 });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  describe("描画後の alt で文字数を判定する (#1186)", () => {
    const cases: [string, string][] = [
      ["名前付き文字参照", "![&amp;](/cat.png)"],
      ["数値文字参照", "![&#x732b;](/cat.png)"],
      ["強調", "![**猫**](/cat.png)"],
      ["参照形式の強調", "![**猫**][cat]\n\n[cat]: /cat.png"],
    ];
    const check = (ext: string, content: string) => {
      const filePath = path.join(
        os.tmpdir(),
        `fixture-lint-alt-rendered${ext}`
      );
      fs.writeFileSync(filePath, content, "utf8");
      try {
        return findAltIssues(filePath);
      } finally {
        fs.unlinkSync(filePath);
      }
    };

    it.each(cases)(
      ".md では 1 文字に描画される alt を検出する: %s",
      (_n, c) => {
        const issues = check(".md", c);
        expect(issues).toHaveLength(1);
        expect(issues[0].reason).toBe("alt が 4 文字未満");
      }
    );

    it.each(cases)(".mdoc は alt を原文のまま描画するので通す: %s", (_n, c) => {
      expect(check(".mdoc", c)).toHaveLength(0);
    });

    it(".md でも描画後に 4 文字以上なら通す", () => {
      expect(check(".md", "![**黒い猫の写真**](/cat.png)")).toHaveLength(0);
    });
  });

  it.each([".md", ".mdoc"])(
    "次行の宛先に余分な語がある定義は無効で、後続の有効な定義が採用される (%s)",
    (ext) => {
      const filePath = path.join(
        os.tmpdir(),
        `fixture-lint-alt-ref-nextline-trailing${ext}`
      );
      const content = [
        "![A clear diagram][img]",
        "",
        "[img]:",
        "https://example.org/first.png stray",
        "",
        "[img]: https://i.imgur.com/second.png",
      ].join("\n");
      fs.writeFileSync(filePath, content, "utf8");
      try {
        const issues = findAltIssues(filePath);
        expect(issues).toHaveLength(1);
        expect(issues[0]).toMatchObject({
          line: 1,
          src: "https://i.imgur.com/second.png",
        });
      } finally {
        fs.unlinkSync(filePath);
      }
    }
  );

  it("次行の宛先にタイトルが付く参照定義は有効", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-ref-nextline-title.mdoc"
    );
    const content = [
      "[shot]:",
      '  https://i.imgur.com/a.png "タイトル"',
      "",
      "[shot]: /ok.png",
      "",
      "![Screenshot][shot]",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ src: "https://i.imgur.com/a.png" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("次行の宛先に複数行のタイトルが付く参照定義は有効", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-ref-nextline-multiline-title.mdoc"
    );
    const content = [
      "![A clear diagram][img]",
      "",
      "[img]:",
      'https://i.imgur.com/a.png "first',
      'second"',
      "",
      "[img]: /ok.png",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ src: "https://i.imgur.com/a.png" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it.each([".md", ".mdoc"])(
    "同一行の宛先に複数行のタイトルが付く参照定義は有効 (%s)",
    (ext) => {
      const filePath = path.join(
        os.tmpdir(),
        `fixture-lint-alt-ref-sameline-multiline-title${ext}`
      );
      const content = [
        "![][diagram]",
        "",
        '[diagram]: /diagram.png "first line',
        'second line"',
      ].join("\n");
      fs.writeFileSync(filePath, content, "utf8");
      try {
        const issues = findAltIssues(filePath);
        expect(issues).toHaveLength(1);
        expect(issues[0]).toMatchObject({ line: 1, src: "/diagram.png" });
      } finally {
        fs.unlinkSync(filePath);
      }
    }
  );

  it.each([
    ["空行をまたぐ", ['[img]: /first.png "first', "", 'second"']],
    ["閉じの後に余分な語がある", ['[img]: /first.png "first', 'second" stray']],
    ["見出しをまたぐ", ['[img]: /first.png "first', '# second"']],
    ["リスト項目の開始をまたぐ", ['[img]: /first.png "first', '- second"']],
    ["引用の開始をまたぐ", ['[img]: /first.png "first', '> second"']],
  ])("同一行の宛先でタイトルが%s定義は無効", (_name, definition) => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-ref-sameline-invalid-title.mdoc"
    );
    const content = [
      "![A clear diagram][img]",
      "",
      ...definition,
      "",
      "[img]: https://i.imgur.com/second.png",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        src: "https://i.imgur.com/second.png",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("タイトル付きの参照定義は有効で、有効な定義同士では最初が採用される", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-title.md");
    const content = [
      '[shot]: ./local.png "タイトル"',
      "",
      "[shot]: https://i.imgur.com/a.png",
      "",
      "![Screenshot][shot]",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      expect(findAltIssues(filePath)).toHaveLength(0);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("連続する参照定義と見出し直後の定義は有効", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-seq.md");
    const content = [
      "# 見出し",
      "[a]: /ok.png",
      "[b]:",
      "  https://i.imgur.com/b.png",
      "[c]: /ok2.png",
      "",
      "![画像の説明][b]",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 7 });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("宛先が空の画像記法も検査する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-empty-dest.md");
    const content = ["![]()", "", "![x]()", "", "![十分な説明](/ok.png)"].join(
      "\n"
    );
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(2);
      expect(issues[0]).toMatchObject({ line: 1, alt: "", src: "" });
      expect(issues[1]).toMatchObject({ line: 3, alt: "x", src: "" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("frontmatter 内の画像記法を無視し、本文の画像は元の行番号で検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-frontmatter.md");
    const content = [
      "---",
      "title: Markdown ![](image.png) の書き方",
      "description: 画像記法の解説",
      "pubDate: 2026-01-01",
      "---",
      "",
      "![img](../../assets/content/blog/a.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 7, alt: "img" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it.each([
    ["空行 1 行", [""]],
    ["空行 2 行", ["", ""]],
    ["空白だけの行 (CRLF)", ["  \r"]],
    ["BOM と空行", ["﻿"]],
  ])("開始区切りの前の %s があっても frontmatter を除外する", (_name, head) => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-fm-blank.mdoc");
    const content = [
      ...head,
      "---",
      "title: Test",
      "description: Snippet ![](example.png)",
      "pubDate: 2026-01-01",
      "---",
      "![img](/a.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: head.length + 6, alt: "img" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("後ろに文字が続く終了区切りでも本文の画像を検査する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-fm-close.mdoc");
    const content = [
      "---",
      "description: Snippet ![](example.png)",
      "--- # end",
      "![img](/a.png)",
      "---",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 4, alt: "img" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("frontmatter 内のフェンス開始行が本文の画像検査に影響しない", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-fm-fence.md");
    const content = [
      "---",
      "title: Test",
      "description: |",
      "  ~~~",
      "pubDate: 2026-01-01",
      "---",
      "",
      "![](/example.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 8, alt: "" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("BOM 付き frontmatter でも BOM なしと同じ結果になる", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-bom-fm.md");
    const content = [
      "---",
      "title: example",
      "description: |",
      "  ~~~",
      "---",
      "![](/a.png)",
    ].join("\n");
    try {
      fs.writeFileSync(filePath, content, "utf8");
      const plain = findAltIssues(filePath);
      fs.writeFileSync(filePath, `﻿${content}`, "utf8");
      const withBom = findAltIssues(filePath);
      expect(plain).toHaveLength(1);
      expect(withBom).toEqual(plain);
      expect(withBom[0]).toMatchObject({ line: 6, alt: "" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("問題のある画像参照を行番号付きで検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt.md");
    const content = [
      "# タイトル",
      "",
      "![img](../../assets/content/blog/a.png)",
      "",
      "![十分に長い説明文](../../assets/content/blog/b.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        line: 3,
        alt: "img",
        reason: "alt が 4 文字未満",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("複数行にまたがる画像記法の短い alt・空 alt・外部ホストを元の行番号で検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-multiline.md");
    const content = [
      "![img](",
      "/sample.png",
      ")",
      "",
      "![](",
      "  ./empty.png",
      ")",
      "",
      "![説明文です](",
      "  https://i.imgur.com/a.png",
      '  "title"',
      ")",
      "",
      "![十分に長い説明文](",
      "  ./ok.png",
      ")",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => i.line)).toEqual([1, 5, 9]);
      expect(issues[0]).toMatchObject({ alt: "img", src: "/sample.png" });
      expect(issues[1]).toMatchObject({ alt: "" });
      expect(issues[2].reason).toBe(
        "外部ホスト画像（imgur/googleusercontent）"
      );
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("コードブロック・インラインコード内と空行をまたぐ記法は複数行でも検査しない", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-multiline-skip.md"
    );
    const content = [
      "```md",
      "![img](",
      "/sample.png",
      ")",
      "```",
      "",
      "`![img](` と /sample.png と `)`",
      "",
      "![img](",
      "",
      "/sample.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      expect(findAltIssues(filePath)).toEqual([]);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("エスケープした画像記法と複数行インラインコードは検査せず、実画像は検出する (#908)", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-escaped.md");
    const content = [
      "\\![](photo.png)",
      "",
      "`sample",
      "![](photo.png)",
      "code`",
      "",
      "\\\\![](photo.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => i.line)).toEqual([7]);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("山括弧付きの外部ホスト画像 (インライン / 参照定義) を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-angle.md");
    const content = [
      "![説明文です](<https://i.imgur.com/a.png>)",
      "",
      "![説明文です][fig]",
      "",
      "[fig]: <https://lh3.googleusercontent.com/b.png>",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => i.line)).toEqual([1, 3]);
      expect(issues[0].reason).toBe(
        "外部ホスト画像（imgur/googleusercontent）"
      );
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("空白を含む山括弧付き参照定義 (同一行 / 次行) の外部ホスト画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-space.md");
    const content = [
      "![説明文です][a]",
      "",
      "[a]: <https://i.imgur.com/sample image.png>",
      "",
      "![説明文です][b]",
      "",
      "[b]:",
      "  <https://lh3.googleusercontent.com/sample image.png>",
      "",
      "![十分に長い説明文][c]",
      "",
      "[c]: <./ok image.png>",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => i.line)).toEqual([1, 5]);
      expect(issues[0].reason).toBe(
        "外部ホスト画像（imgur/googleusercontent）"
      );
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("空白を含む山括弧付きインラインパスの空 alt と外部ホスト画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-angle-space.md");
    const content = [
      "![](<./sample image.png>)",
      "",
      "![説明文です](<https://i.imgur.com/sample image.png>)",
      "",
      '![十分に長い説明文](<./ok image.png> "title")',
      "",
      "![十分に長い説明文](./ok.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => i.line)).toEqual([1, 3]);
      expect(issues[0]).toMatchObject({
        alt: "",
        src: "<./sample image.png>",
        reason: "alt が 4 文字未満",
      });
      expect(issues[1].reason).toBe(
        "外部ホスト画像（imgur/googleusercontent）"
      );
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("参照形式の画像 (![][ref] + [ref]: url) を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-reference.md");
    const content = ["![][figure]", "", "[figure]: /sample.png"].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        line: 1,
        alt: "",
        src: "/sample.png",
        reason: "alt が 4 文字未満",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("リスト項目内の参照定義を通常の定義と同じく解決する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-list-ref.md");
    const content = [
      "![説明画像][a]",
      "",
      "- [a]: https://i.imgur.com/a.png",
      "",
      "![説明画像][b]",
      "",
      "1. [b]: https://i.imgur.com/b.png",
      "",
      "![image][c]",
      "",
      "- [c]: /c.png",
      "",
      "![image][d]",
      "",
      "[d]: /d.png",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => [i.line, i.reason])).toEqual([
        [1, "外部ホスト画像（imgur/googleusercontent）"],
        [5, "外部ホスト画像（imgur/googleusercontent）"],
        [9, "プレースホルダ alt"],
        [13, "プレースホルダ alt"],
      ]);
    } finally {
      fs.rmSync(filePath, { force: true });
    }
  });

  it("同じ引用内の継続行は参照定義にならず、後続の有効な定義が採用される", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-quote-cont.md");
    const body = (second: string, fourth: string) =>
      [
        "> 説明文",
        `> [p]: ${second}`,
        "",
        `[p]: ${fourth}`,
        "",
        "![画像の説明][p]",
      ].join("\n");
    try {
      // 2 行目は段落の続きなので、描画先は 4 行目の外部ホスト
      fs.writeFileSync(
        filePath,
        body("/local.png", "https://i.imgur.com/demo.png"),
        "utf8"
      );
      expect(findAltIssues(filePath).map((i) => i.line)).toEqual([6]);
      // 宛先を入れ替えると描画先は 4 行目のローカル画像
      fs.writeFileSync(
        filePath,
        body("https://i.imgur.com/demo.png", "/local.png"),
        "utf8"
      );
      expect(findAltIssues(filePath)).toEqual([]);
    } finally {
      fs.rmSync(filePath, { force: true });
    }
  });

  it("引用内の参照定義を解決して短い alt と外部ホストを検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-quote-ref.md");
    const content = [
      "> ![x][a]",
      ">",
      "> [a]: /image.png",
      "",
      "> > ![説明文です][b]",
      "> >",
      "> > [b]:",
      "> >   https://i.imgur.com/test.png",
      "",
      "> ```",
      "> [c]: /code.png",
      "> ```",
      "",
      "![img][c]",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(2);
      expect(issues[0]).toMatchObject({
        line: 1,
        src: "/image.png",
        reason: "alt が 4 文字未満",
      });
      expect(issues[1]).toMatchObject({
        line: 5,
        reason: "外部ホスト画像（imgur/googleusercontent）",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("参照ラベルの連続空白を正規化して照合する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-label-space.md");
    const content = [
      "![説明文です][Photo Label]",
      "",
      "![img][Photo  Label]",
      "",
      "[photo   label]: https://i.imgur.com/example.png",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => [i.line, i.reason])).toEqual([
        [1, "外部ホスト画像（imgur/googleusercontent）"],
        [3, "alt が 4 文字未満"],
      ]);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("重複した参照定義は描画と同じく最初の定義で検査する", () => {
    const run = (name: string, defs: string[]) => {
      const filePath = path.join(os.tmpdir(), name);
      fs.writeFileSync(
        filePath,
        ["![valid description][pic]", "", ...defs].join("\n"),
        "utf8"
      );
      try {
        return findAltIssues(filePath).map((i) => [i.line, i.reason]);
      } finally {
        fs.unlinkSync(filePath);
      }
    };
    expect(
      run("fixture-lint-alt-dup-ref-a.md", [
        "[pic]: https://i.imgur.com/a.png",
        "[pic]: /safe.png",
      ])
    ).toEqual([[1, "外部ホスト画像（imgur/googleusercontent）"]]);
    expect(
      run("fixture-lint-alt-dup-ref-b.md", [
        "[pic]: /safe.png",
        "[pic]: https://i.imgur.com/a.png",
      ])
    ).toEqual([]);
  });

  it("ショートカット参照形式 (![label] + [label]: url) を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-shortcut.md");
    const content = ["![img]", "", "[img]: /sample.png"].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        line: 1,
        alt: "img",
        src: "/sample.png",
        reason: "alt が 4 文字未満",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("シングルクォートの title を持つ画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-single-title.md");
    const content = "![](../../assets/content/blog/a.png 'title')";
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        line: 1,
        alt: "",
        reason: "alt が 4 文字未満",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("丸括弧形式の title を持つ画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-paren-title.md");
    const content = [
      "![](/image.png (title))",
      "![十分に長い説明文](https://i.imgur.com/x.png (title))",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(2);
      expect(issues[0]).toMatchObject({
        line: 1,
        alt: "",
        reason: "alt が 4 文字未満",
      });
      expect(issues[1]).toMatchObject({
        line: 2,
        reason: "外部ホスト画像（imgur/googleusercontent）",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("fenced code block 内の画像記法は無視する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-code.md");
    const content = ["```md", "![](/sample.png)", "```"].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      expect(findAltIssues(filePath)).toHaveLength(0);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("入れ子のフェンス (4文字フェンス内の3文字フェンス) の後の画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-nested-fence.md");
    const content = [
      "````markdown",
      "```",
      "````",
      "",
      "![](/sample.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 5, alt: "" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("末尾に文字が続くフェンス行を閉じフェンスと誤認せず後続の画像を検出する", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-fence-with-text.md"
    );
    const content = [
      "```text",
      "```not-a-closing-fence",
      "```",
      "",
      "![](/sample.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 5, alt: "" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("情報文字列にバッククォートを含む行を開始フェンスと誤認せず後続の画像を検出する", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-invalid-fence-open.md"
    );
    const content = ["```bad`", "", "![](/sample.png)"].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 3, alt: "" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("リスト内コードフェンスの閉じフェンス後の画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-list-fence.md");
    const content = [
      "- ```md",
      "  ![](/example.png)",
      "  ```",
      "",
      "![](/real.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 5, src: "/real.png" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("引用内コードフェンスの閉じフェンス後の画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-quote-fence.md");
    const content = [
      "> ```md",
      "> ![](/example.png)",
      "> ```",
      "",
      "![](/real.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 5, src: "/real.png" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("インラインコード内の画像記法は誤検出しない", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-inline-code.md");
    const content = "`![](/sample.png)`";
    fs.writeFileSync(filePath, content, "utf8");
    try {
      expect(findAltIssues(filePath)).toHaveLength(0);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("エスケープされたバッククォートはコードスパンを開始せず、後続の実画像を検出する (#918)", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-escaped-backtick.md"
    );
    const content = [
      "\\` ![x](image.png) `",
      "",
      "\\\\` ![x](image.png) `",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => i.line)).toEqual([1]);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("長さの異なるバッククォート列はコードスパンにならず、間の実画像を検出する (#932)", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-backtick-length.md"
    );
    const content = [
      "` ![](photo.png) ``",
      "",
      "`` ![](photo.png) `",
      "",
      "`` ![](photo.png) ``",
      "",
      "``` ![](photo.png) ```",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => i.line)).toEqual([1, 3]);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("コードスパンは見出し・水平線をまたがず、間の実画像を検出する (#987)", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-block-boundary.md"
    );
    const content = [
      "# heading `",
      "![](/sample.png)",
      "`",
      "",
      "`",
      "![](/sample.png)",
      "---",
      "`",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => i.line)).toEqual([2, 6]);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("alt 内のバッククォート対はコードスパンとして空白化せず alt の文字として扱う (#987)", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-in-alt-code.md");
    const content = [
      "![説明 `code`](/sample.png)",
      "",
      "`![](/sample.png)`",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      expect(findAltIssues(filePath)).toHaveLength(0);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("参照形式画像の alt 内バッククォート対も alt の文字として扱う (#1042)", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-code.md");
    const content = [
      "![`設定画面の説明`][pic]",
      "",
      "`![][pic]`",
      "",
      "[pic]: ./example.png",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      expect(findAltIssues(filePath)).toHaveLength(0);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("インラインコードの外側にある実際の画像は検出する", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-inline-code-mixed.md"
    );
    const content =
      "`![](/sample.png)` の後に ![](../../assets/content/blog/a.png)";
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 1, alt: "" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("fenced code block の外側は通常どおり検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-mixed.md");
    const content = [
      "```md",
      "![](/sample.png)",
      "```",
      "",
      "![img](../../assets/content/blog/a.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 5, alt: "img" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("alt 内に角括弧を含む外部ホスト画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-brackets.md");
    const content = [
      "![説明 [補足]](https://i.imgur.com/a.png)",
      "![[A] 説明 [B]](https://i.imgur.com/b.png)",
      "![説明 [補足]](../../assets/content/blog/a.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => [i.line, i.alt])).toEqual([
        [1, "説明 [補足]"],
        [2, "[A] 説明 [B]"],
      ]);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("alt 内で角括弧が 2 段以上入れ子でも外部ホスト画像を検出する", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-nested-brackets.md"
    );
    const content = [
      "![説明 [補足 [詳細]]](https://i.imgur.com/a.png)",
      "![説明 [補足 [詳細 [さらに]]]](https://i.imgur.com/b.png)",
      "![説明 [補足 [詳細]]](../../assets/content/blog/a.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => [i.line, i.alt])).toEqual([
        [1, "説明 [補足 [詳細]]"],
        [2, "説明 [補足 [詳細 [さらに]]]"],
      ]);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("alt 内に角括弧を含む参照形式の画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-brackets-ref.md");
    const content = [
      "![説明 [補足]][img]",
      "",
      "[img]: https://i.imgur.com/a.png",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues.map((i) => i.line)).toEqual([1]);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("引用内の複数行画像は継続マーカーを除いた alt と宛先で検査する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-quote-multi.md");
    const content = [
      "> ![a",
      "> b](./local.png)",
      "",
      "> ![A screenshot](",
      "> https://i.imgur.com/a.png)",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(2);
      expect(issues[0]).toMatchObject({ line: 1, alt: "a\nb" });
      expect(issues[1]).toMatchObject({
        line: 4,
        src: "https://i.imgur.com/a.png",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("閉じられていない引用内フェンスは引用の終了で終わり後続の画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-quote-open.md");
    const content = ["> ~~~md", "> example", "", "![](/real.png)"].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 4, src: "/real.png" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("閉じられていないリスト内フェンスはリストの終了で終わり後続の画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-list-open.md");
    const content = ["- ~~~md", "  example", "", "![](/real.png)"].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 4, src: "/real.png" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("リスト内フェンスの空行と字下げ行はコードとして扱い画像を無視する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-list-blank.md");
    const content = ["- ~~~md", "  a", "", "  ![](/example.png)", "  ~~~"].join(
      "\n"
    );
    fs.writeFileSync(filePath, content, "utf8");
    try {
      expect(findAltIssues(filePath)).toHaveLength(0);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("URL が次の行にある参照定義の画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-nextline.md");
    const content = ["![img][pic]", "", "[pic]:", "  /real.png"].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ line: 1, src: "/real.png" });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("エスケープした角括弧を含む alt の外部ホスト画像を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-escaped.md");
    const content = String.raw`![説明\[補足](https://i.imgur.com/a.png)`;
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        line: 1,
        reason: "外部ホスト画像（imgur/googleusercontent）",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it(".md のインデント付きコードは無視し、実画像と .mdoc は検査する (#1135)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lint-alt-indented-"));
    const content = [
      "---",
      "title: example",
      "---",
      "",
      "    ![x](https://i.imgur.com/a.png)",
      "",
      "\t![x](https://i.imgur.com/b.png)",
      "",
      "![x](/real.png)",
      "段落の継続行",
      "    ![x](/continuation.png)",
      "",
      "- 項目",
      "",
      "    ![x](/in-list.png)",
    ].join("\n");
    const run = (name: string) => {
      const filePath = path.join(dir, name);
      fs.writeFileSync(filePath, content, "utf8");
      return findAltIssues(filePath).map((i) => i.line);
    };
    try {
      expect(run("a.md")).toEqual([9, 11, 15]);
      expect(run("a.mdoc")).toEqual([5, 7, 9, 11, 15]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe(".md 本文の HTML img 要素 (#1194)", () => {
    const run = (name: string, content: string) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lint-alt-html-"));
      const filePath = path.join(dir, name);
      fs.writeFileSync(filePath, content, "utf8");
      try {
        return findAltIssues(filePath);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    };

    it("ブロック・インラインの img の短い alt / alt 無し / 外部ホストを元の行番号で検出する", () => {
      const issues = run(
        "a.md",
        [
          "---",
          "title: example",
          "---",
          "",
          '段落 <img src="/a.png" alt="x"> 続き',
          "",
          '<img src="/b.png">',
          "",
          "<img src=\"https://i.imgur.com/c.png\" alt='十分な説明です' />",
          "",
          "<div>",
          '  <img alt="y" src="/d.png">',
          "</div>",
          "",
          '<img src="/ok.png" alt="十分な説明です">',
        ].join("\n")
      );
      expect(issues.map((i) => [i.line, i.alt, i.reason])).toEqual([
        [5, "x", "alt が 4 文字未満"],
        [7, "", "alt が 4 文字未満"],
        [9, "十分な説明です", "外部ホスト画像（imgur/googleusercontent）"],
        [12, "y", "alt が 4 文字未満"],
      ]);
    });

    it("コード例・インラインコード・HTML コメント内の img は検出しない", () => {
      const issues = run(
        "b.md",
        [
          '`<img src="/a.png" alt="x">`',
          "",
          "```html",
          '<img src="/b.png" alt="x">',
          "```",
          "",
          '    <img src="/c.png" alt="x">',
          "",
          '<!-- <img src="/d.png" alt="x"> -->',
        ].join("\n")
      );
      expect(issues).toEqual([]);
    });

    it("alt の文字参照を復号し、Markdown 記法は解釈しない", () => {
      const issues = run(
        "c.md",
        [
          '<img src="/a.png" alt="&#x732b;">',
          "",
          '<img src="/b.png" alt="**十分な説明**">',
        ].join("\n")
      );
      expect(issues.map((i) => [i.line, i.alt])).toEqual([[1, "猫"]]);
    });

    it("Markdown 記法の画像と同じファイルで行番号順に並べる", () => {
      const issues = run(
        "d.md",
        ['<img src="/a.png" alt="x">', "", "![y](/b.png)"].join("\n")
      );
      expect(issues.map((i) => i.line)).toEqual([1, 3]);
    });

    it(".mdoc の img 要素は検査しない", () => {
      expect(run("e.mdoc", '<img src="/a.png" alt="x">')).toEqual([]);
    });
  });

  it("alt が複数行にまたがる参照画像の外部ホストを検出する", () => {
    const filePath = path.join(
      os.tmpdir(),
      "fixture-lint-alt-ref-multiline.md"
    );
    const content = [
      "![説明文、",
      "です][pic]",
      "",
      "[pic]: https://i.imgur.com/a.png",
    ].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        line: 1,
        src: "https://i.imgur.com/a.png",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("alt が複数行にまたがる参照画像の短い alt を検出する", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-short.md");
    const content = ["![a", "b][pic]", "", "[pic]: /a.png"].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      const issues = findAltIssues(filePath);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        line: 1,
        reason: "alt が 4 文字未満",
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  it("空行をまたぐ参照画像記法は画像として扱わない", () => {
    const filePath = path.join(os.tmpdir(), "fixture-lint-alt-ref-blank.md");
    const content = ["![a", "", "b][pic]", "", "[pic]: /a.png"].join("\n");
    fs.writeFileSync(filePath, content, "utf8");
    try {
      expect(findAltIssues(filePath)).toHaveLength(0);
    } finally {
      fs.unlinkSync(filePath);
    }
  });
});
