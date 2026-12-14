import { execFileSync } from "node:child_process";
import type { APIRoute } from "astro";

// 配信中の成果物を識別する情報。予約公開ワークフローが公開の成否を判定する (ADR 0024)。
function commitSha(): string | null {
  if (process.env.VERCEL_GIT_COMMIT_SHA) {
    return process.env.VERCEL_GIT_COMMIT_SHA;
  }
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return null;
  }
}

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      commit: commitSha(),
      builtAt: new Date().toISOString(),
    }),
    { headers: { "Content-Type": "application/json" } }
  );
