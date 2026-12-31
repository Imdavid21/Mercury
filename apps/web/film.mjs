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
const type = async (l, v) => { const r = await l.boundingBox(); note("type", { v, x: r.x + 40, y: r.y + r.height / 2 }); await l.click(); for (const c of v) { await l.pressSequentially(c); await p.waitForTimeout(130); } };
try {
  await p.goto(SITE + "/borrow"); await p.waitForTimeout(2500);
  const card = p.locator(".card").filter({ has: p.getByRole("heading", { name: "Your loan" }) });
  await card.getByRole("button", { name: "Start with a demo account" }).click(); await card.getByRole("button", { name: "Get test funds" }).click({ timeout: 90000 }); await done(/Test funds added/); await p.waitForTimeout(3000);
  await p.goto(SITE + "/borrow"); await p.waitForTimeout(3500); await card.scrollIntoViewIfNeeded(); await p.evaluate(() => { const c = [...document.querySelectorAll(".card")].find((x) => x.innerText.includes("Your loan")); window.scrollBy(0, c.getBoundingClientRect().top - 84); }); await p.waitForTimeout(600);
  note("card", await card.boundingBox()); await roll("borrow"); await p.waitForTimeout(700);
  await type(card.getByRole("textbox", { name: /^Amount in (?!USDC)/ }), "1000"); await p.waitForTimeout(500); await press(card.getByRole("button", { name: "Add", exact: true }), "add"); await done(/Posted 1,?000/); await p.waitForTimeout(1500);
  await type(card.getByRole("textbox", { name: "Amount in USDC" }), "500"); await p.waitForTimeout(500); await press(card.getByRole("button", { name: "Borrow USDC" }), "borrow"); await done(/Borrowed 500/); await p.waitForTimeout(2500); await cut();
  await p.goto(SITE + "/earn"); await p.waitForTimeout(3500); await p.getByRole("radio").filter({ hasText: "Core" }).first().click(); await p.waitForTimeout(800);
  const v = p.locator(".card").filter({ has: p.getByRole("heading", { name: /^Deposit into/ }) }); await p.evaluate(() => window.scrollTo(0, 230)); await p.waitForTimeout(600); note("vault", await v.boundingBox()); await roll("earn"); await p.waitForTimeout(700);
  await type(v.getByRole("textbox").first(), "1000"); await p.waitForTimeout(500); await press(v.getByRole("button", { name: /^Deposit/ }).last(), "deposit"); await p.getByRole("status").filter({ hasText: /Deposited|deposit/i }).first().waitFor({ timeout: 180000 }); await p.waitForTimeout(3000); await cut();
} catch (e) { console.log("FAILED", e.message); await p.screenshot({ path: `${OUT}/fail.png` }); }
for (const [k, h] of [["cut", "002ce13bd84c7fc409a39bb4c146626abb183cbbc8944dae7fb15792971ad2b8"], ["exit", "ea5a284fed250ac74078b754fe02db0125403e9e51aa275d28d7863645606254"]]) { try { const q = await ctx.newPage(); await q.goto(`https://stellar.expert/explorer/testnet/tx/${h}`, { timeout: 60000 }); await q.waitForTimeout(9000); await q.screenshot({ path: `${OUT}/tx-${k}.png`, fullPage: true }); fs.writeFileSync(`${OUT}/tx-${k}.txt`, await q.innerText("body")); await q.close(); } catch (e) { console.log("tx", k, e.message); } }
fs.writeFileSync(`${OUT}/log.json`, JSON.stringify(log)); await b.close();
