import { defineConfig, devices } from "@playwright/test";

/**
 * By default the tests build this checkout, start it on port 3100 and run against that, so they judge the code
 * in front of you and not a deployment. Set E2E_BASE_URL to test a deployed site instead.
 */
const PORT = 3100;
const remote = process.env.E2E_BASE_URL || undefined;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    // localhost, not 127.0.0.1: a passkey can be made for the name but not for the address.
    baseURL: remote ?? `http://localhost:${PORT}`,
    // E2E_CHANNEL=chrome uses an installed Chrome instead of Playwright's own Chromium.
    channel: process.env.E2E_CHANNEL || undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: remote
    ? undefined
    : { command: `pnpm build && pnpm exec next start -p ${PORT}`, url: `http://localhost:${PORT}/api/version`, timeout: 600_000, reuseExistingServer: !process.env.CI },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testMatch: /(pages|api)\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /pages\.spec/ },
    // Real money flows on testnet: first the demo account, then a smart account behind a virtual passkey.
    { name: "money", use: { ...devices["Desktop Chrome"] }, testMatch: /(money|passkey)\.spec/, timeout: 900_000 },
  ],
});
