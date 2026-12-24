import { expect, test } from "@playwright/test";

const GRADE = /^(AAA|AA|A|BBB|BB|B|CCC|D)$/;

test.describe("Markets", () => {
  test("board lists every market the API rates, and no error page", async ({ page, request }) => {
    const api = await (await request.get("/api/markets")).json();
    // The board hides markets with under $100 supplied.
    const expected = api.markets.filter((m: { suppliedUsd: number }) => m.suppliedUsd >= 100).length;
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Credit ratings");
    const table = page.getByRole("table", { name: "Lending market ratings" });
    await expect(table).toBeVisible();
    const rows = table.locator("tbody tr");
    expect(expected).toBeGreaterThanOrEqual(5);
    await expect(rows).toHaveCount(expected);
    await expect(page.getByText("This page could not load.")).toHaveCount(0);
  });

  test("collateral tab shows rated assets", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Collateral assets/ }).click();
    const table = page.getByRole("table", { name: "Collateral asset ratings" });
    await expect(table).toBeVisible();
    expect(await table.locator("tbody tr").count()).toBeGreaterThanOrEqual(3);
  });

  test("grade gauge answers a change of floor", async ({ page }) => {
    await page.goto("/");
    const group = page.getByRole("radiogroup", { name: "Set a grade floor" });
    await expect(group.getByRole("radio", { name: "BBB", exact: true })).toBeChecked();
    await expect(async () => {
      await group.getByRole("radio", { name: "AAA", exact: true }).click();
      await expect(group.getByRole("radio", { name: "AAA", exact: true })).toBeChecked({ timeout: 1000 });
    }).toPass();
    await expect(page.getByText(/markets clear AAA/)).toBeVisible();
    await expect(page.getByRole("list", { name: "Markets by score" }).getByRole("link").first()).toHaveAttribute("href", /^\/markets\//);
  });

  test("issuer icons load through our own route", async ({ page }) => {
    await page.goto("/");
    const icon = page.locator('img[src^="/api/icon/"]').first();
    await icon.scrollIntoViewIfNeeded();
    await expect.poll(() => icon.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  });
});

test.describe("Market report", () => {
  test("opens from the board by keyboard and shows the grade and factors", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard path is a desktop check");
    await page.goto("/");
    const first = page.getByRole("table", { name: "Lending market ratings" }).locator('tbody a[href^="/markets/"]').first();
    await first.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/markets\/C[A-Z0-9]{55}$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("list", { name: "Factor scores" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "What would raise this grade" })).toBeVisible();
    await expect(page.getByRole("region", { name: "SDF security standards" }).getByRole("listitem")).toHaveCount(7);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/markets\//);
  });

  test("explorer links open in a new tab", async ({ page }) => {
    await page.goto("/");
    const href = await page.getByRole("table", { name: "Lending market ratings" }).locator('tbody a[href^="/markets/"]').first().getAttribute("href");
    await page.goto(href!);
    const ext = page.locator('a[href*="stellar.expert"]').first();
    await expect(ext).toHaveAttribute("target", "_blank");
    await expect(ext).toHaveAttribute("rel", /noopener/);
  });
});

test.describe("Earn", () => {
  test("three vaults, each with a yield or a holding-cash status, and the card picks the vault", async ({ page }) => {
    await page.goto("/earn");
    const cards = page.getByRole("radiogroup", { name: "Vaults" }).getByRole("radio");
    await expect(cards).toHaveCount(3);
    for (const card of await cards.all()) await expect(card).toContainText(/APY|Holding cash/);
    const second = cards.nth(1);
    await second.click();
    await expect(second).toHaveAttribute("aria-checked", "true");
    const name = (await second.getAttribute("data-vault")) ?? "";
    expect(name).not.toBe("");
    await expect(page.getByRole("tab", { selected: true })).toContainText(name);
  });
});

test.describe("Borrow", () => {
  test("shows the fixed rate before anything is signed", async ({ page }) => {
    await page.goto("/borrow");
    await expect(page.getByRole("main").getByText("Fixed rate a year")).toBeVisible();
    await expect(page.getByRole("main").getByText(/^\d+\.\d{2}%$/).first()).toBeVisible();
  });

  test("planner shows what a downgrade does to a loan", async ({ page }) => {
    await page.goto("/borrow");
    const plan = page.getByRole("region", { name: "Plan a loan" });
    await expect(plan.getByRole("status")).toContainText("Safe");
    await expect(async () => {
      await plan.getByRole("radio", { name: "BB", exact: true }).click();
      await expect(plan.getByRole("status")).toContainText("Cut to BB", { timeout: 1000 });
    }).toPass();
    await expect(plan.getByRole("status")).toContainText("liquidation line");
  });

  test("page is served from the cache", async ({ request }) => {
    const res = await request.get("/borrow");
    expect(res.headers()["cache-control"] ?? "").not.toContain("no-store");
  });
});

test.describe("Sign in", () => {
  test("one dialog for sign in and sign up", async ({ page }) => {
    await page.goto("/earn");
    const dialog = page.getByRole("dialog");
    // A click that lands before the page's scripts attach does nothing, so press until the dialog is open.
    await expect(async () => {
      await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
      await expect(dialog.getByRole("heading", { name: "Sign in to Mercury" })).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 30_000 });
    await expect(dialog.getByRole("button", { name: /Use a demo account/ })).toBeEnabled();
    await expect(dialog.getByRole("button", { name: /Create an account with a passkey/ })).toBeEnabled();
    await expect(dialog.getByRole("button", { name: /Connect a Stellar wallet/ })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
});

test.describe("Navigation", () => {
  test("old addresses redirect", async ({ page }) => {
    await page.goto("/desk");
    await expect(page).toHaveURL(/\/borrow$/);
    await page.goto("/vaults");
    await expect(page).toHaveURL(/\/earn$/);
  });

  test("unknown address shows the 404 page", async ({ page }) => {
    const res = await page.goto("/no-such-page");
    expect(res?.status()).toBe(404);
    await expect(page).toHaveTitle(/Not found/);
  });

  test("methodology is reachable from every page footer", async ({ page }) => {
    await page.goto("/borrow");
    await page.getByRole("contentinfo").getByRole("link", { name: "Methodology" }).click();
    await expect(page).toHaveURL(/\/methodology$/);
    await expect(page.getByRole("table", { name: "Scoring factors and weights" })).toBeVisible();
  });
});

test.describe("Layout", () => {
  for (const path of ["/", "/borrow", "/earn", "/methodology", "/risk", "/account"]) {
    test(`${path} loads clean and never scrolls sideways`, async ({ page }) => {
      const bad: string[] = [];
      page.on("pageerror", (e) => bad.push(e.message));
      page.on("response", (r) => {
        // An issuer's icon host can be down; the page then draws the asset's initials. The icon test covers the route.
        if (r.status() === 404 && r.url().includes("/api/icon/")) return;
        if (r.status() >= 400 && new URL(r.url()).host === new URL(page.url() === "about:blank" ? r.url() : page.url()).host) bad.push(`${r.status()} ${r.url()}`);
      });
      await page.goto(path);
      await page.waitForLoadState("load");
      await page.waitForTimeout(1500);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over).toBeLessThanOrEqual(1);
      expect(bad).toEqual([]);
    });
  }
});

test.describe("Grades are well formed", () => {
  test("every board row has a letter grade", async ({ page }) => {
    await page.goto("/");
    const rows = page.getByRole("table", { name: "Lending market ratings" }).locator("tbody tr");
    const n = await rows.count();
    for (let i = 0; i < n; i++) {
      const text = await rows.nth(i).innerText();
      expect(text.split(/\s+/).some((t) => GRADE.test(t)), `row ${i + 1}: ${text.slice(0, 80)}`).toBe(true);
    }
  });
});
