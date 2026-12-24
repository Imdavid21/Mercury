import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { borrowFlow, vaultFlow } from "./flow";

/** The same flow signed by a smart account, behind a passkey that Chrome emulates. No relayer is involved. */
async function virtualPasskey(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  const prompts = { count: 0 };
  cdp.on("WebAuthn.credentialAsserted", () => prompts.count++);
  return prompts;
}

test("a passkey account borrows, repays, deposits and withdraws", async ({ page }) => {
  const prompts = await virtualPasskey(page);
  await page.goto("/borrow");
  const start = page.getByRole("button", { name: "Continue with a passkey" });
  await expect(async () => {
    if ((await start.count()) && (await start.isEnabled())) await start.click({ timeout: 2000 });
    await expect(page.getByRole("tab", { name: "Collateral" })).toBeVisible({ timeout: 90_000 });
  }).toPass({ timeout: 200_000 });
  const before = prompts.count;
  await borrowFlow(page);
  // Post, borrow, repay and take back: one prompt each, and none for test funds.
  expect(prompts.count - before, "passkey prompts for four signed actions").toBeLessThanOrEqual(4);
  await vaultFlow(page);

  // Sign out and come back with the same passkey: the same account opens.
  const session = () => page.evaluate(() => JSON.parse(localStorage.getItem("mercury:session") ?? "{}").address);
  const address = await session();
  await page.evaluate(() => localStorage.removeItem("mercury:session"));
  await page.goto("/borrow");
  await page.getByRole("button", { name: "Continue with a passkey" }).click();
  await expect.poll(session, { timeout: 60_000 }).toBe(address);
});
