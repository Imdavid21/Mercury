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

/** Claim funds, post, borrow, repay in part, take some collateral back, then close the loan in one go. */
export async function borrowFlow(page: Page) {
  const card = loan(page);
  await card.getByRole("button", { name: "Get test funds" }).click({ timeout: 60_000 });
  await done(page, /Test funds added/);

  await card.getByRole("textbox", { name: /^Amount in (?!USDC)/ }).fill("100");
  await card.getByRole("button", { name: "Add", exact: true }).click();
  await done(page, /Posted 100/);

  // The menu inside the amount box changes the asset, and back.
  await card.getByRole("tab", { name: "Collateral", exact: true }).click();
  await card.getByRole("button", { name: /^Collateral: / }).click();
  await page.getByRole("menuitemradio", { name: /CETES/ }).click();
  await expect(card.getByRole("textbox", { name: "Amount in CETES" })).toBeVisible();
  await card.getByRole("button", { name: /^Collateral: / }).click();
  await page.getByRole("menuitemradio", { name: /USDY/ }).click();

  await card.getByRole("tab", { name: "Borrow", exact: true }).click();
  await card.getByRole("textbox", { name: "Amount in USDC" }).fill("10");
  await card.getByRole("button", { name: "Borrow USDC" }).click();
  await done(page, /Borrowed 10/);
  await expect(card.getByText("Safe", { exact: true }).first()).toBeVisible({ timeout: 60_000 });

  await card.getByRole("tab", { name: "Repay", exact: true }).click();
  await card.getByRole("textbox", { name: "Amount in USDC" }).fill("5");
  await card.getByRole("button", { name: "Repay", exact: true }).click();
  await done(page, /Repaid 5/);

  await card.getByRole("tab", { name: "Collateral", exact: true }).click();
  await card.getByRole("textbox", { name: /^Amount in (?!USDC)/ }).fill("10");
  await card.getByRole("button", { name: "Take back", exact: true }).click();
  await done(page, /Took back 10/);

  // Everything out with one button: the rest of the debt, then all the collateral.
  await card.getByRole("button", { name: "Repay and take back all collateral" }).click();
  await done(page, /Loan closed, all collateral back/);
  await expect(card.getByText("No loan", { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(card.getByRole("button", { name: /take back all collateral/i })).toHaveCount(0);
}

/** Repay with the Max button until nothing is owed, then take the collateral back. */
export async function repayMaxFlow(page: Page) {
  const card = loan(page);
  await card.getByRole("tab", { name: "Collateral", exact: true }).click();
  await card.getByRole("textbox", { name: /^Amount in (?!USDC)/ }).fill("50");
  await card.getByRole("button", { name: "Add", exact: true }).click();
  await done(page, /Posted 50/);
  await card.getByRole("tab", { name: "Borrow", exact: true }).click();
  await card.getByRole("textbox", { name: "Amount in USDC" }).fill("7");
  await card.getByRole("button", { name: "Borrow USDC" }).click();
  await done(page, /Borrowed 7/);
  await card.getByRole("tab", { name: "Repay", exact: true }).click();
  await expect(card.getByText(/You owe 7/)).toBeVisible({ timeout: 60_000 });
  await card.getByRole("button", { name: "Max", exact: true }).click();
  await card.getByRole("button", { name: "Repay", exact: true }).click();
  await done(page, /Repaid 7/);
  await expect(card.getByText("Ready to borrow", { exact: true })).toBeVisible({ timeout: 60_000 });
  await card.getByRole("button", { name: "Take back all collateral", exact: true }).click();
  await done(page, /Took back all collateral/);
}

/** Deposit into a vault and take part of it out again, on the Earn page. */
export async function vaultFlow(page: Page) {
  await page.goto("/earn");
  await expect(async () => {
    await page.locator("[data-vault=Core]").click();
    await expect(page.locator("[data-selected-vault]")).toHaveText("Core", { timeout: 2000 });
  }).toPass();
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

/** Everything just done shows on the portfolio page, read back from the chain. */
export async function activityShown(page: Page) {
  await page.getByRole("navigation").getByRole("link", { name: "Portfolio" }).first().click();
  const list = page.getByRole("region", { name: "Activity" });
  for (const what of ["Withdrew", "Deposited", "Took back collateral", "Repaid", "Borrowed", "Added collateral"])
    await expect(list.getByText(what, { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await expect(list.getByRole("link").nth(1)).toHaveAttribute("href", /stellar\.expert\/explorer\/testnet\/tx\//);
}

/** Lend to the testnet pool from its own page, borrow from it, then repay and unlock. */
export async function poolFlow(page: Page) {
  await page.goto("/");
  await expect(async () => {
    await page.getByRole("radio", { name: "Testnet", exact: true }).click();
    await page.getByRole("link", { name: /Mercury Testnet Pool/ }).first().click({ timeout: 3000 });
    await expect(page).toHaveURL(/\/markets\/C/);
  }).toPass();
  const panel = page.getByRole("region", { name: "Use this pool" });
  const amount = panel.getByRole("textbox", { name: "Amount in USDC" });
  await expect(panel.getByText(/You have/)).toBeVisible({ timeout: 60_000 });
  await amount.fill("20");
  await panel.getByRole("button", { name: "Lend", exact: true }).click();
  await done(page, /Lent 20/);
  await expect(panel.getByText(/Lent here (20|19\.99)/)).toBeVisible({ timeout: 60_000 });

  await panel.getByRole("tab", { name: "Borrow", exact: true }).click();
  await panel.getByRole("button", { name: "Get test XLM to borrow against" }).click();
  await done(page, /Test XLM added/);
  await amount.fill("15");
  await panel.getByRole("button", { name: "Borrow USDC" }).click();
  await done(page, /Borrowed 15/);
  await panel.getByRole("button", { name: /^Repay 15.* and unlock XLM$/ }).click();
  await done(page, /Repaid, XLM unlocked/);
  await expect(panel.getByRole("button", { name: /and unlock XLM$/ })).toHaveCount(0);

  await panel.getByRole("tab", { name: "Lend", exact: true }).click();
  await panel.getByRole("button", { name: "Withdraw all" }).click();
  await done(page, /Withdrew everything/);
}
