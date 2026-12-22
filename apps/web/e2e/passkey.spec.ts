import { expect, test, type CDPSession, type Page } from "@playwright/test";

/**
 * The whole money flow on testnet, signed by a virtual passkey that Chrome emulates:
 * create an account, get test funds, post collateral, borrow, then deposit into a vault.
 * It also counts passkey prompts, so a second prompt right after sign in fails the test.
 */
test.describe.configure({ mode: "serial" });

async function virtualPasskey(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const prompts = { count: 0 };
  cdp.on("WebAuthn.credentialAsserted", () => prompts.count++);
  return prompts;
}

/** Wait for a step's success message; on failure, print what the page said instead. */
async function done(page: Page, text: RegExp) {
  try {
    await expect(page.getByText(text).first()).toBeVisible({ timeout: 240_000 });
  } catch (e) {
    const said = await page.locator("main").innerText().catch(() => "");
    console.log(`Page text when waiting for ${text}:\n${said.slice(0, 1500)}`);
    throw e;
  }
}

test("create a passkey account, borrow against test collateral, deposit into a vault", async ({ page }) => {
  const prompts = await virtualPasskey(page);

  await page.goto("/borrow");
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
    await expect(dialog).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  const walletOnly = dialog.getByRole("button", { name: "Connect a Stellar wallet" });
  const signUp = dialog.getByRole("button", { name: "Create an account" });
  // The dialog asks the relayer once whether it accepts this site; wait for the answer.
  await expect(dialog).not.toHaveAttribute("data-passkeys", "unknown", { timeout: 15_000 });
  test.skip(await walletOnly.isVisible(), "Passkey accounts are off: the Stellar relayer does not accept requests from this site.");
  await signUp.click();
  await dialog.getByRole("button", { name: "Create with passkey" }).click();
  try {
    await expect(dialog).toHaveCount(0, { timeout: 120_000 });
  } catch (e) {
    console.log(`Sign-up dialog said:\n${await dialog.innerText().catch(() => "")}`);
    throw e;
  }

  // Test funds need no signature at all.
  const before = prompts.count;
  await page.getByRole("button", { name: "Get test funds" }).first().click();
  await done(page, /Test funds added/);
  expect(prompts.count, "getting test funds should not ask for the passkey").toBe(before);

  // Post collateral: exactly one passkey prompt, not two.
  const post = page.getByRole("button", { name: /^Post t\w+ as collateral$/ });
  await expect(post).toBeEnabled({ timeout: 60_000 });
  const p0 = prompts.count;
  await post.click();
  await done(page, /^Posted /);
  expect(prompts.count - p0, "posting collateral should ask for the passkey once").toBeLessThanOrEqual(1);

  // Borrow a small amount against it.
  const borrow = page.getByRole("button", { name: "Borrow USDC" }).last();
  await expect(borrow).toBeEnabled({ timeout: 60_000 });
  await page.getByPlaceholder("Amount").first().fill("10");
  await borrow.click();
  await done(page, /^Borrowed 10 USDC/);

  // Deposit into a vault from Earn.
  await page.goto("/earn");
  await page.getByPlaceholder("Amount").fill("25");
  await page.getByRole("button", { name: "Deposit" }).click();
  await done(page, /^Deposited 25\.00 USDC into /);
  await expect(page.getByText(/Withdraw returns|position after/i).first()).toBeVisible();
});
