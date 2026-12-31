import { execFileSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

// ローカルで複数の worktree / エージェントが E2E を並走させるとポートが衝突し、
// reuseExistingServer: !CI により別プロセスの dev サーバーへ誤接続しかねない (#1011)。
// 明示指定 (PLAYWRIGHT_PORT / PORT) が無いときだけ OS に空きポートを
// 割り当てさせ、process.env へ書き戻す。config は main と各 worker で評価されるが、
// worker は main の process.env を継承するので同じポートに揃う。CI は固定ポートのまま。
function pickFreePort(): string {
  const script = `
    const server = require("node:net").createServer();
    server.listen(0, () => {
      console.log(server.address().port);
      server.close();
    });
  `;
  return execFileSync(process.execPath, ["-e", script], {
    encoding: "utf8",
  }).trim();
}

if (!process.env.CI && !process.env.PLAYWRIGHT_PORT && !process.env.PORT) {
  process.env.PLAYWRIGHT_PORT = pickFreePort();
}

const PORT = Number(process.env.PLAYWRIGHT_PORT ?? process.env.PORT ?? 4335);
const HOST = process.env.PLAYWRIGHT_HOST ?? process.env.HOST ?? "localhost";

export default defineConfig({
  testDir: "./tests/playwright",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI
    ? [["dot"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : "list",
  use: {
    baseURL: `http://${HOST}:${PORT}`,
    trace: "on-first-retry",
  },
  webServer: [
    {
      command: `npx astro dev --host ${HOST} --port ${PORT}`,
      env: {
        // Astro 7 は AI エージェントを検出すると dev を background 化し、webServer が
        // 早期終了と誤認する。呼び出し側に環境変数を求めず、ここで無効にする。
        ASTRO_DEV_BACKGROUND: "0",
      },
      url: `http://${HOST}:${PORT}`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      stdout: "pipe",
      stderr: "pipe",
    },
  ],
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 5"] },
    },
  ],
});
