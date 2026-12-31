// 配信済みの環境に対する検査 (#1263)。通常の E2E (playwright.config.ts) には含まれない。
// 使い方: pnpm run test:delivery <base URL>
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.DELIVERY_BASE_URL;
if (!baseURL) throw new Error("DELIVERY_BASE_URL を指定してください");

export default defineConfig({
  testDir: "./tests/delivery",
  fullyParallel: true,
  workers: 4,
  reporter: "list",
  use: { baseURL },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 5"] } },
  ],
});
