import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Vercel の Ignored Build Step は終了コード 0 がスキップ、1 が継続 (#799)。
const root = fileURLToPath(new URL("../", import.meta.url));

function runIgnoreScript(ref: string | undefined): number | null {
  // 親プロセスの VERCEL_GIT_COMMIT_REF が混ざらないよう env は組み直す。
  const env = {
    PATH: process.env.PATH,
    ...(ref === undefined ? {} : { VERCEL_GIT_COMMIT_REF: ref }),
  };
  const result = spawnSync("sh", ["scripts/vercel-ignore-build.sh"], {
    cwd: root,
    env,
    encoding: "utf8",
  });
  // 起動失敗やシグナル終了は「継続」と取り違えないよう失敗にする。
  if (result.error) throw result.error;
  expect(result.signal).toBeNull();
  return result.status;
}

describe("Vercel Ignored Build Step", () => {
  it("vercel.json の ignoreCommand が判定スクリプトを呼ぶ", () => {
    const config = JSON.parse(readFileSync(`${root}vercel.json`, "utf8"));

    expect(config.ignoreCommand).toBe("sh scripts/vercel-ignore-build.sh");
  });

  it("renovate/* はビルドをスキップする", () => {
    expect(runIgnoreScript("renovate/example")).toBe(0);
  });

  it.each(["main", "feature/example", "renovate-example", undefined])(
    "%s はビルドを継続する",
    (ref) => {
      expect(runIgnoreScript(ref)).toBe(1);
    }
  );
});
