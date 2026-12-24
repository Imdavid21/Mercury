import { expect, test } from "@playwright/test";
import { activityShown, poolFlow, borrowFlow, repayMaxFlow, vaultFlow } from "./flow";

/** What a judge does first: one click for an account, then every action on Borrow and Earn, on testnet. */
test("a demo account borrows, repays, deposits and withdraws", async ({ page }) => {
  await page.goto("/borrow");
  const start = page.getByRole("button", { name: "Start with a demo account" });
  await expect(async () => {
    if (await start.isEnabled()) await start.click({ timeout: 2000 });
    await expect(start).toHaveCount(0, { timeout: 45_000 });
  }).toPass({ timeout: 180_000 });
  await borrowFlow(page);
  await repayMaxFlow(page);
  await vaultFlow(page);
  await poolFlow(page);
  await activityShown(page);
});
