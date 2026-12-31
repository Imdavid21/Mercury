// Records the live site being used, frame by frame, for the demo film. Not part of the app.
import { chromium } from "@playwright/test";
import fs from "fs";
const OUT = "../../film-out".replace("../../", process.cwd().endsWith("web") ? "../../" : "./"); fs.mkdirSync(OUT, { recursive: true });
const SITE = "https://mercury-ten-brown.vercel.app";
const b = await chromium.launch({ args: ["--force-color-profile=srgb"] });
const ctx = await b.newContext({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1, colorScheme: "dark" });
const p = await ctx.newPage(); await p.addInitScript(() => { const z = () => document.documentElement && (document.documentElement.style.zoom = "2"); z(); document.addEventListener("DOMContentLoaded", z); }); const log = []; const note = (k, d = {}) => { log.push({ t: Date.now(), k, ...d }); console.log(k, JSON.stringify(d)); };
let dir = null, n = 0; const cdp = await ctx.newCDPSession(p);
cdp.on("Page.screencastFrame", async (f) => { if (dir) { fs.writeFileSync(`${dir}/${String(n++).padStart(5, "0")}_${Math.round(f.metadata.timestamp * 1000)}.jpg`, Buffer.from(f.data, "base64")); } await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => 0); });
const roll = async (name) => { dir = `${OUT}/${name}`; fs.mkdirSync(dir, { recursive: true }); n = 0; await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 2560, maxHeight: 1440, everyNthFrame: 1 }); note("roll", { name }); };
const cut = async () => { await p.waitForTimeout(900); await cdp.send("Page.stopScreencast"); dir = null; note("cut"); };
const press = async (l, what) => { await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox(); note("press", { what, x: r.x + r.width / 2, y: r.y + r.height / 2 }); await l.click(); };
const done = async (text) => { await p.getByRole("status").filter({ hasText: text }).first().waitFor({ timeout: 180000 }); note("done", { text: String(text) }); };
const type = async (l, v) => { const r = await l.boundingBox(); note("type", { v, x: r.x + 40, y: r.y + r.height / 2 }); await l.click(); await l.fill(""); await p.waitForTimeout(250); for (const c of v) { await l.pressSequentially(c); await p.waitForTimeout(130); } };
try {
  await p.goto(SITE + "/"); await p.waitForTimeout(5000); const h = await p.locator('a[href^="/markets/"]').first().getAttribute("href"); note("top", { h });
  const q = await (await b.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2, colorScheme: "dark" })).newPage();
  await q.goto(SITE + "/"); await q.waitForTimeout(5000); await q.screenshot({ path: `${OUT}/home.png`, fullPage: true });
  await q.goto(SITE + h); await q.waitForTimeout(6000); await q.evaluate(() => window.scrollTo(0, 0)); await q.waitForTimeout(500); await q.screenshot({ path: `${OUT}/report.png`, fullPage: true }); note("report", { t: (await q.innerText("body")).slice(0, 900) });
} catch (e) { console.log("FAILED", e.message); await p.screenshot({ path: `${OUT}/fail.png` }); }
fs.writeFileSync(`${OUT}/log.json`, JSON.stringify(log)); await b.close();
