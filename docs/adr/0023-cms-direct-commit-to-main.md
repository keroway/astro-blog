# 0023 — CMS の保存は main へ直接反映し、下書き既定で誤公開を防ぐ

- **ステータス**: Accepted
- **決定日**: 2026-12-14
- **決定者**: @keroway
- **関連 Issue**: [#1224](https://github.com/keroway/astro-blog/issues/1224)

---

## コンテキスト

ADR 0016 は、CMS の変更を GitHub のブランチ保護・PR レビュー・CI で確認できることを前提にしていた。実際には `public/admin/config.yml` の backend は `main` を指し、Sveltia CMS は Editorial Workflow に対応していない。`main` の ruleset は管理者の bypass を許可しているため、管理者が `/admin` で保存すると、PR と CI を通らずに `main` へ入る。

---

## 決定事項

**本番 `/admin` からの `main` への直接コミットを正式な運用とし、blog の `draft` の CMS 上の既定値を `true` にする。** ADR 0016 のうち「CMS の変更を PR と CI で確認する」前提はこの決定で置き換える。それ以外の決定は変わらない。

*Rationale:* 編集者は 1 人で、CMS から公開できる手軽さを保ちたい。問題は未完成の記事が意図せず公開されることで、下書き既定で防げる。

受け入れる制約:

- CMS からの保存は lint・テスト・ビルド検査の前に `main` へ入る。スキーマ違反は Vercel のビルドで失敗し、本番は直前のデプロイのまま残る。
- Works には下書き機能がないため、保存すると公開される。
- Astro のスキーマの `draft` の既定値は `false` のまま。`draft` を省略した既存記事の公開状態は変えない。

---

## 却下した候補

### 下書き用ブランチに保存して PR で反映する

**却下理由:** 公開のたびに GitHub 上の操作が必要になり、CMS を使う利点が減る。

### ruleset の管理者 bypass を外す

**却下理由:** CMS は `main` へ直接コミットするため、保存が失敗するようになる。

---

## Revisit When

- CMS を使う編集者が 2 人以上になったとき
- Sveltia CMS が Editorial Workflow に対応したとき
- CMS からの保存が原因で本番ビルドの失敗や誤公開が起きたとき
