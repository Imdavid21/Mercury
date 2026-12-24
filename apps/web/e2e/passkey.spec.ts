import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { activityShown, poolFlow, borrowFlow, vaultFlow } from "./flow";

/** The same flow signed by a smart account, behind a passkey that Chrome emulates. No relayer is involved. */
async function virtualPasskey(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  page.on("console", (m) => m.text().startsWith("[mercury]") && console.log(m.text()));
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
  // Post, borrow, repay, take back, then two to close the loan. None for test funds.
  expect(prompts.count - before, "passkey prompts for six signed actions").toBeLessThanOrEqual(6);
  await vaultFlow(page);
  await poolFlow(page);
  await activityShown(page);

  // Sign out and come back with the same passkey: the same account opens.
  const session = () => page.evaluate(() => JSON.parse(localStorage.getItem("mercury:session") ?? "{}").address);
  const address = await session();
  await page.evaluate(() => localStorage.removeItem("mercury:session"));
  await page.goto("/borrow");
  await page.getByRole("button", { name: "Continue with a passkey" }).click();
  await expect.poll(session, { timeout: 60_000 }).toBe(address);

  // Another device the passkey synced to: nothing of Mercury's is stored there, only the passkey.
  await page.evaluate(async () => {
    localStorage.clear();
    for (const d of await indexedDB.databases()) if (d.name) indexedDB.deleteDatabase(d.name);
  });
  await page.goto("/earn");
  await page.getByRole("button", { name: "More ways to sign in" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Sign in with a passkey/ }).click();
  await expect.poll(session, { timeout: 90_000 }).toBe(address).catch(async (e) => {
    console.log("Dialog said:", await page.getByRole("dialog").innerText().catch(() => "closed"));
    throw e;
  });
  await vaultFlow(page);
});

test("a passkey with no account behind it says what to do", async ({ page }) => {
  await virtualPasskey(page);
  await page.goto("/borrow");
  // A passkey left over from a sign-up that never reached the chain.
  await page.evaluate(() =>
    navigator.credentials.create({
      publicKey: {
        challenge: new Uint8Array(32),
        rp: { name: "Mercury" },
        user: { id: new Uint8Array(16), name: "left over", displayName: "left over" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      },
    }),
  );
  await page.getByRole("button", { name: "More ways to sign in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Sign in with a passkey/ }).click();
  await expect(dialog.getByRole("alert")).toContainText("sign-up that never finished", { timeout: 60_000 });
  await expect(dialog.getByRole("alert")).not.toContainText("on-chain");
});
