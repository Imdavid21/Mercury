import { expect, type Page } from "@playwright/test";

/** Wait for a step's success message. On failure, print what the page said instead. */
export async function done(page: Page, text: RegExp, timeout = 180_000) {
  const status = page.getByRole("status").filter({ hasText: text }).first();
  try {
    await expect(status).toBeVisible({ timeout });
  } catch (e) {
    const said = await page.locator("main").innerText().catch(() => "");
    console.log(`Page text when waiting for ${text}:\n${said.slice(0, 2500)}`);
    throw e;
  }
}

const loan = (page: Page) => page.locator(".card").filter({ has: page.getByRole("heading", { name: "Your loan" }) });

/** Claim funds, post, borrow, repay in part and take some collateral back, on the Borrow page. */
export async function borrowFlow(page: Page) {
  const card = loan(page);
  await card.getByRole("button", { name: "Get test funds" }).click({ timeout: 60_000 });
  await done(page, /Test funds added/);

  await card.getByRole("textbox", { name: /^Amount in t/ }).fill("100");
  await card.getByRole("button", { name: "Add", exact: true }).click();
  await done(page, /Posted 100/);

  await card.getByRole("tab", { name: "Borrow", exact: true }).click();
  await card.getByRole("textbox", { name: "Amount in USDC" }).fill("10");
  await card.getByRole("button", { name: "Borrow USDC" }).click();
  await done(page, /Borrowed 10/);
  await expect(card.getByText("Safe", { exact: true })).toBeVisible({ timeout: 60_000 });

  await card.getByRole("tab", { name: "Repay", exact: true }).click();
  await card.getByRole("textbox", { name: "Amount in USDC" }).fill("5");
  await card.getByRole("button", { name: "Repay", exact: true }).click();
  await done(page, /Repaid 5/);

  await card.getByRole("tab", { name: "Collateral", exact: true }).click();
  await card.getByRole("textbox", { name: /^Amount in t/ }).fill("10");
  await card.getByRole("button", { name: "Take back", exact: true }).click();
  await done(page, /Took back 10/);
}

/** Deposit into a vault and take part of it out again, on the Earn page. */
export async function vaultFlow(page: Page) {
  await page.goto("/earn");
  // The page has a second amount field, for lending to the desk.
  const card = page.locator(".card").filter({ has: page.getByRole("heading", { name: "Deposit", exact: true }) });
  const amount = card.getByPlaceholder("Amount");
  await expect(amount).toBeVisible({ timeout: 60_000 });
  await amount.fill("25");
  await card.getByRole("button", { name: "Deposit", exact: true }).click();
  await done(page, /Deposited 25(\.00)? USDC/);
  await amount.fill("5");
  await card.getByRole("button", { name: "Withdraw", exact: true }).click();
  await done(page, /Withdrew 5(\.00)? USDC/);
}
