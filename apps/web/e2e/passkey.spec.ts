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
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await page.getByRole("button", { name: "Use a passkey or a wallet" }).click();
    await expect(dialog).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  await dialog.getByRole("button", { name: /Create an account with a passkey/ }).click();
  try {
    await expect(dialog).toHaveCount(0, { timeout: 180_000 });
  } catch (e) {
    console.log(`Sign-up dialog said:\n${await dialog.innerText().catch(() => "")}`);
    throw e;
  }
  const before = prompts.count;
  await borrowFlow(page);
  // Post, borrow, repay and take back: one prompt each, and none for test funds.
  expect(prompts.count - before, "passkey prompts for four signed actions").toBeLessThanOrEqual(4);
  await vaultFlow(page);
});
