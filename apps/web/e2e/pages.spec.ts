import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const stats = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../lib/stats.testnet.json"), "utf8"));

const GRADE = /^(AAA|AA|A|BBB|BB|B|CCC|D)$/;

test.describe("Markets", () => {
  test("board lists exactly the markets that take a deposit now, each with a way to do it", async ({ page, request }) => {
    const api = await (await request.get("/api/markets")).json();
    const live = api.markets.filter((m: { acceptsDeposits: boolean | null }) => m.acceptsDeposits);
    test.skip(api.source !== "live" || !live.length, "mainnet did not answer");
    await page.goto("/");
    const table = page.getByRole("table", { name: "Lending market ratings" });
    await expect(table.locator("tbody tr")).toHaveCount(live.length);
    await expect(table.getByRole("button", { name: "Supply", exact: true })).toHaveCount(live.length);
    await expect(async () => {
      await table.getByRole("button", { name: "Supply", exact: true }).first().click();
      await expect(page.getByRole("dialog").getByRole("button", { name: "Connect a mainnet wallet" })).toBeVisible({ timeout: 2000 });
    }).toPass();
    // Opening the panel must not also open the row's report.
    await expect(page).toHaveURL(/\/$/);
  });

  test("collateral tab shows rated assets", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Collateral assets/ }).click();
    const table = page.getByRole("table", { name: "Collateral asset ratings" });
    await expect(table).toBeVisible();
    expect(await table.locator("tbody tr").count()).toBeGreaterThanOrEqual(3);
  });

  test("hero draws", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Money,\s*made liquid\./);
    await expect.poll(() => page.locator("canvas").first().evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(300);
  });

  test("the hero names the protocols and leads straight to the markets", async ({ page }) => {
    await page.goto("/");
    const logos = page.getByRole("region", { name: "Mercury" }).getByRole("list", { name: "Protocols Mercury reads" });
    expect(await logos.getByRole("listitem").count()).toBeGreaterThanOrEqual(5);
    await expect(page.getByRole("heading", { name: /^(Live|Open) markets$/ })).toBeVisible();
    await expect(page.getByText("Would you lend here?")).toHaveCount(0);
  });

  test("issuer icons load through our own route", async ({ page }) => {
    await page.goto("/");
    const icon = page.locator('img[src^="/api/icon/"]').first();
    // Phones show two icons a row, both kept in the repo, so there the route is asked directly.
    if ((page.viewportSize()?.width ?? 0) < 768) {
      const res = await page.request.get((await icon.getAttribute("src"))!);
      expect(res.ok()).toBe(true);
      expect(res.headers()["content-type"]).toMatch(/^image\//);
      return;
    }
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
  test("three vaults and the borrowers, and the card picks what the panel does", async ({ page }) => {
    await page.goto("/earn");
    const cards = page.getByRole("radiogroup", { name: "Vaults" }).getByRole("radio");
    await expect(cards).toHaveCount(4);
    for (const card of await cards.all()) await expect(card).toContainText(/APY|Holding cash/);
    // Best yield first by default; Safest puts the highest floor on top.
    const apys = await cards.evaluateAll((els) => els.map((e) => parseFloat(/([\d.]+)%/.exec((e as HTMLElement).innerText)?.[1] ?? "0")));
    expect(apys).toEqual([...apys].sort((a, b) => b - a));
    await expect(async () => {
      await page.getByRole("tab", { name: "Safest" }).click();
      await expect(cards.first()).toHaveAttribute("data-vault", "Prime", { timeout: 2000 });
    }).toPass();
    const second = cards.nth(1);
    await second.click();
    await expect(second).toHaveAttribute("aria-checked", "true");
    const name = (await second.getAttribute("data-vault")) ?? "";
    expect(name).not.toBe("");
    await expect(page.locator("[data-selected-vault]")).toHaveText(name);
    // One panel at a time: lending to borrowers replaces the vault panel.
    await page.locator("[data-vault=Desk]").click();
    await expect(page.getByRole("heading", { name: "Lend to borrowers" })).toBeVisible();
    await expect(page.locator("[data-selected-vault]")).toHaveCount(0);
  });
});

test.describe("Borrow", () => {
  test("shows the fixed rate before anything is signed", async ({ page }) => {
    await page.goto("/borrow");
    await expect(page.getByRole("main").getByText("Fixed rate a year")).toBeVisible();
    await expect(page.getByRole("main").getByText(/^\d+\.\d{2}%$/).first()).toBeVisible();
  });

  test("page is served from the cache", async ({ request }) => {
    const res = await request.get("/borrow");
    expect(res.headers()["cache-control"] ?? "").not.toContain("no-store");
  });
});

test.describe("Network switch", () => {
  test("each page opens on its own network and the switch changes the view", async ({ page, isMobile }) => {
    const flip = async (to: "Mainnet" | "Testnet") =>
      isMobile ? page.getByRole("switch", { name: `Switch to ${to}` }).click() : page.getByRole("radio", { name: to, exact: true }).click();
    await page.goto("/borrow");
    await expect(page.getByRole("heading", { name: "Your loan" })).toBeVisible();
    await expect(async () => {
      await flip("Mainnet");
      await expect(page.getByText("Loans are not on mainnet yet.")).toBeVisible({ timeout: 2000 });
    }).toPass();
    await page.getByRole("button", { name: "Borrow on testnet" }).click();
    await expect(page.getByRole("heading", { name: "Your loan" })).toBeVisible();
    await page.goto("/");
    await expect(async () => {
      await flip("Testnet");
      await expect(page.getByRole("heading", { name: "Test markets" })).toBeVisible({ timeout: 2000 });
    }).toPass();
  });

  test("an info note opens inside the screen and closes with Escape", async ({ page }) => {
    await page.goto("/borrow");
    const note = page.getByRole("note");
    await expect(async () => {
      await page.getByRole("button", { name: "How loans work" }).click();
      await expect(note).toBeVisible({ timeout: 2000 });
    }).toPass();
    const box = (await note.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.keyboard.press("Escape");
    await expect(note).toHaveCount(0);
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
    await expect(dialog.getByRole("button", { name: /^Sign in with a passkey/ })).toBeEnabled();
    await expect(dialog.getByRole("button", { name: /Connect a Stellar wallet/ })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
});

test.describe("Navigation", () => {
  test("old addresses redirect", async ({ page }) => {
    await page.goto("/desk");
    await expect(page).toHaveURL(/\/borrow$/);
    await page.goto("/account");
    await expect(page).toHaveURL(/\/portfolio$/);
    await page.goto("/vaults");
    await expect(page).toHaveURL(/\/earn$/);
  });

  test("unknown address shows the 404 page", async ({ page }) => {
    const res = await page.goto("/no-such-page");
    expect(res?.status()).toBe(404);
    await expect(page).toHaveTitle(/Not found/);
  });

  test("docs open from the footer and lead to every page", async ({ page }) => {
    await page.goto("/borrow");
    await expect(page.getByRole("banner").getByRole("link", { name: "Methodology" })).toHaveCount(0);
    await page.getByRole("contentinfo").getByRole("link", { name: "Docs" }).click();
    await expect(page).toHaveURL(/\/docs$/);
    const nav = page.getByRole("navigation", { name: "Docs" });
    for (const [name, path] of [["Earn and Borrow", "earn-and-borrow"], ["Stats", "stats"], ["Data API", "api"], ["Ratings contract", "contract"], ["Source", "source"], ["Risk", "risk"], ["Methodology", "methodology"]]) {
      await nav.getByRole("link", { name }).click();
      await expect(page).toHaveURL(new RegExp(`/docs/${path}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    }
    await expect(page.getByRole("table", { name: "Scoring factors and weights" })).toBeVisible();
    await page.goto("/methodology");
    await expect(page).toHaveURL(/\/docs\/methodology$/);
  });
});

test.describe("Stats", () => {
  test("shows what is rated on mainnet, and says how much testnet use is ours", async ({ page }) => {
    await page.goto("/stat");
    await expect(page).toHaveURL(/\/docs\/stats$/);
    const rated = page.locator("#main").getByRole("table", { name: "Markets by grade" });
    await expect(rated.locator("tbody tr")).toHaveCount(8);
    if (!stats.transactions.total) {
      await expect(page.locator("#main").getByText("Nothing has been counted yet.")).toBeVisible();
      return;
    }
    // The count moves while the bots run, so hold it to being whole and saying which part is ours.
    const said = await page.locator("#main").getByText(/^[\d,]+ of [\d,]+ accounts are our own test bots\.$/).innerText();
    const [ours, all] = (said.match(/[\d,]+/g) ?? []).map((x) => Number(x.replaceAll(",", "")));
    expect(ours).toBeGreaterThanOrEqual(stats.accounts.simulated);
    expect(all).toBeGreaterThanOrEqual(ours);
    await expect(page.locator("#main").getByRole("list", { name: "Latest transactions" }).getByRole("link").first()).toHaveAttribute("href", /stellar\.expert\/explorer\/testnet\/tx\/[0-9a-f]{64}$/);
    await expect(page.locator("#main").getByRole("table", { name: /^Use (a minute|an hour|a day|every)/ })).toBeVisible();
  });

  test("what testnet holds comes from the contracts", async ({ page }) => {
    test.setTimeout(120_000);
    const base = process.env.E2E_BASE_URL ?? "";
    test.skip(process.env.MERCURY_OFFLINE === "1" || /localhost:31/.test(base), "needs testnet");
    // The page is rebuilt at most once a minute, so one missed read can take a minute to clear.
    await expect(async () => {
      await page.goto("/docs/stats");
      const held = page.locator('#main dl[aria-label="Held on testnet"] dd.figure');
      const figures = await held.allInnerTexts();
      expect(figures).toHaveLength(4);
      for (const f of figures) expect(f).toMatch(/^\$[1-9]/);
      console.log("held on testnet", figures.join(" "));
    }).toPass({ timeout: 80_000, intervals: [5_000] });
  });

  test("the short addresses lead here", async ({ page }) => {
    for (const path of ["/stats", "/docs/stat"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/docs\/stats$/);
    }
  });
});

test.describe("Layout", () => {
  for (const path of ["/", "/borrow", "/earn", "/docs", "/docs/methodology", "/docs/earn-and-borrow", "/docs/stats", "/docs/api", "/docs/contract", "/docs/source", "/docs/risk", "/portfolio"]) {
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

test.describe("On a phone", () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, "phone layout"));

  test("no page is wider than the screen", async ({ page }) => {
    for (const path of ["/", "/earn", "/borrow", "/portfolio", "/docs", "/docs/stats", "/assets/USDY"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth) - page.viewportSize()!.width, path).toBeLessThanOrEqual(0);
    }
  });

  test("market names are whole, and Supply stays inside the table", async ({ page }) => {
    await page.goto("/");
    const table = page.getByRole("table", { name: "Lending market ratings" });
    for (const name of await table.locator("tbody b").all()) expect(await name.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    const edge = (await table.boundingBox())!;
    for (const b of await table.getByRole("button", { name: "Supply", exact: true }).all()) {
      const box = (await b.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(edge.x + edge.width - 12);
    }
  });

  test("the deposit panel sits right under the vault list", async ({ page }) => {
    await page.goto("/earn");
    const list = (await page.getByRole("radiogroup", { name: "Vaults" }).boundingBox())!;
    const panel = (await page.getByRole("heading", { name: /^(Deposit into|Lend to borrowers)/ }).boundingBox())!;
    expect(list.height).toBeLessThan(360);
    expect(panel.y - (list.y + list.height)).toBeLessThan(80);
  });
});
