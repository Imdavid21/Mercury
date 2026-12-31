// Records the live site being used, frame by frame, for the demo film. Not part of the app.
import { chromium } from "@playwright/test";
import fs from "fs";
const OUT = "../../film-out".replace("../../", process.cwd().endsWith("web") ? "../../" : "./"); fs.mkdirSync(OUT, { recursive: true });
const SITE = "https://mercury-ten-brown.vercel.app";
const b = await chromium.launch({ args: ["--force-color-profile=srgb"] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2, colorScheme: "dark" });
const p = await ctx.newPage(); const log = []; const note = (k, d = {}) => { log.push({ t: Date.now(), k, ...d }); console.log(k, JSON.stringify(d)); };
let dir = null, n = 0; const cdp = await ctx.newCDPSession(p);
cdp.on("Page.screencastFrame", async (f) => { if (dir) { fs.writeFileSync(`${dir}/${String(n++).padStart(5, "0")}_${Math.round(f.metadata.timestamp * 1000)}.jpg`, Buffer.from(f.data, "base64")); } await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => 0); });
const roll = async (name) => { dir = `${OUT}/${name}`; fs.mkdirSync(dir, { recursive: true }); n = 0; await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 2560, maxHeight: 1440, everyNthFrame: 1 }); note("roll", { name }); };
const cut = async () => { await p.waitForTimeout(900); await cdp.send("Page.stopScreencast"); dir = null; note("cut"); };
const press = async (l, what) => { await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox(); note("press", { what, x: r.x + r.width / 2, y: r.y + r.height / 2 }); await l.click(); };
const done = async (text) => { await p.getByRole("status").filter({ hasText: text }).first().waitFor({ timeout: 180000 }); note("done", { text: String(text) }); };
const type = async (l, v) => { const r = await l.boundingBox(); note("type", { v, x: r.x + 40, y: r.y + r.height / 2 }); await l.click(); await l.fill(""); await p.waitForTimeout(250); for (const c of v) { await l.pressSequentially(c); await p.waitForTimeout(130); } };
try {
  await p.goto(SITE + "/borrow"); await p.waitForTimeout(2500);
  const card = p.locator(".card").filter({ has: p.getByRole("heading", { name: "Your loan" }) });
  await card.getByRole("button", { name: "Start with a demo account" }).click(); await card.getByRole("button", { name: "Get test funds" }).click({ timeout: 90000 }); await done(/Test funds added/); await p.waitForTimeout(3000);
  await p.goto(SITE + "/borrow"); await p.waitForTimeout(3500); await card.scrollIntoViewIfNeeded(); await p.evaluate(() => { const c = [...document.querySelectorAll(".card")].find((x) => x.innerText.includes("Your loan")); window.scrollBy(0, c.getBoundingClientRect().top - 84); }); await p.waitForTimeout(600);
  await p.goto(SITE + "/earn"); await p.waitForTimeout(3500); await p.locator("[data-vault=Core]").click(); await p.waitForTimeout(800);
  const v = p.locator(".card").filter({ has: p.getByRole("heading", { name: /^Deposit into/ }) }); await p.evaluate(() => window.scrollTo(0, 230)); await p.waitForTimeout(600); note("vault", await v.boundingBox()); await roll("earn"); await p.waitForTimeout(700);
  await type(v.getByPlaceholder("Amount"), "500"); await p.waitForTimeout(500); await press(v.getByRole("button", { name: "Deposit", exact: true }), "deposit"); await done(/Deposited 500/); await p.waitForTimeout(3000); await cut();
  await p.goto(SITE + "/borrow"); await p.waitForTimeout(3500); await p.evaluate(() => { const c = [...document.querySelectorAll(".card")].find((x) => x.innerText.includes("Your loan")); window.scrollBy(0, c.getBoundingClientRect().top - 84); }); await p.waitForTimeout(600);
  await roll("borrow"); await p.waitForTimeout(700);
  await type(card.getByRole("textbox", { name: /^Amount in (?!USDC)/ }), "1000"); await p.waitForTimeout(500); await press(card.getByRole("button", { name: "Add", exact: true }), "add"); await done(/Posted 1,?000/); await p.waitForTimeout(1200);
  await type(card.getByRole("textbox", { name: "Amount in USDC" }), "500"); await p.waitForTimeout(500); await press(card.getByRole("button", { name: "Borrow USDC" }), "borrow"); await done(/Borrowed 500/); await p.waitForTimeout(2500); await cut();
  const glide = async (to, ms) => { const from = await p.evaluate(() => scrollY); const n = Math.round(ms / 16); await p.evaluate(({ from, to, ms }) => new Promise((ok) => { const t0 = performance.now(); const f = (t) => { const u = Math.min(1, (t - t0) / ms), e = u * u * u * (u * (6 * u - 15) + 10); scrollTo({ top: from + (to - from) * e, behavior: "instant" }); u < 1 ? requestAnimationFrame(f) : ok(); }; requestAnimationFrame(f); }), { from, to, ms }); };
  await p.goto(SITE + "/"); await p.waitForTimeout(3000); await p.getByRole("radio", { name: "Mainnet", exact: true }).click(); await p.waitForTimeout(4000); await p.screenshot({ path: `${OUT}/home.png`, fullPage: true });
  const row = p.locator('a[href^="/markets/"]').first(); const y = await row.evaluate((e) => e.getBoundingClientRect().top + scrollY);
  await p.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y - 480); await p.waitForTimeout(800); await roll("markets"); await p.waitForTimeout(400); await glide(y - 330, 1500); await p.waitForTimeout(1500); await cut();
  await p.goto(SITE + "/markets/CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS"); await p.waitForTimeout(2500); note("page", { url: p.url() }); await p.screenshot({ path: `${OUT}/yb.png`, fullPage: true });
  await p.goto(SITE + "/docs/methodology"); await p.waitForTimeout(2500); const rp = p.getByRole("region", { name: "YieldBlox replay" }); await rp.scrollIntoViewIfNeeded(); await p.waitForTimeout(1200); await rp.screenshot({ path: `${OUT}/replay.png` });
} catch (e) { console.log("FAILED", e.message); await p.screenshot({ path: `${OUT}/fail.png` }); }
fs.writeFileSync(`${OUT}/log.json`, JSON.stringify(log)); await b.close();
