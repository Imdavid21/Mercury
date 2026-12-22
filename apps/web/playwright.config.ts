import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a deployed site (production by default), because the pages read
 * Stellar mainnet and testnet live. Set E2E_BASE_URL to test a preview deployment instead.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "https://mercury-ten-brown.vercel.app",
    // E2E_CHANNEL=chrome uses an installed Chrome instead of Playwright's own Chromium.
    channel: process.env.E2E_CHANNEL || undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /passkey/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /pages\.spec/ },
    // The full money flow with a virtual passkey: create an account, get test funds, deposit, borrow.
    { name: "passkey", use: { ...devices["Desktop Chrome"] }, testMatch: /passkey/, timeout: 900_000 },
  ],
});
