import { expect, test } from "@playwright/test";

test("market data API returns every market with its inputs", async ({ request }) => {
  const res = await request.get("/api/markets");
  expect(res.ok()).toBe(true);
  const body = await res.json();
  expect(body.methodology).toMatch(/^\d+\.\d+$/);
  expect(body.markets.length).toBeGreaterThanOrEqual(10);
  for (const m of body.markets) {
    expect(m.pool).toMatch(/^C[A-Z0-9]{55}$/);
    expect(m.score).toBeGreaterThanOrEqual(0);
    expect(m.score).toBeLessThanOrEqual(100);
  }
});

test("keeper published a round in the last 90 minutes", async ({ request }) => {
  test.skip(!process.env.E2E_BASE_URL, "only a deployed site runs the keeper");
  const body = await (await request.get("/api/keeper")).json();
  expect(body.configured).toBe(true);
  const minutes = (Date.now() / 1000 - body.lastRoundAt) / 60;
  expect(minutes, `last round ${minutes.toFixed(0)} minutes ago`).toBeLessThan(90);
});

test("error reports are accepted and bad ones refused", async ({ request }) => {
  const ok = await request.post("/api/report", { data: { kind: "e2e", message: "e2e probe, ignore", page: "/e2e" } });
  expect(ok.status()).toBe(204);
  const bad = await request.post("/api/report", { data: "not json", headers: { "content-type": "text/plain" } });
  expect(bad.status()).toBe(400);
});

test("security headers are set", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["content-security-policy"]).toContain("default-src 'self'");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("mainnet deposits can be quoted for every live market and nowhere else", async ({ request }) => {
  const api = await (await request.get("/api/markets")).json();
  test.skip(api.source !== "live", "mainnet did not answer");
  // Any funded account that holds USDC will do: a quote is a simulation, nothing is signed or sent.
  const holders = await (await request.get("https://horizon.stellar.org/accounts?asset=USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&limit=100&order=desc")).json();
  const usdc = (r: { balances: { asset_code?: string; balance: string }[] }) => Number(r.balances.find((b) => b.asset_code === "USDC")?.balance ?? 0);
  const account = holders._embedded.records.find((r: { balances: [] }) => usdc(r) > 11).id;
  const post = (data: object) => request.post("/api/execute", { data });

  for (const m of api.markets.filter((x: { acceptsDeposits: boolean }) => x.acceptsDeposits)) {
    const q = await post({ op: "quote", pool: m.pool, account, action: "supply", amount: "10000000" });
    expect(q.ok(), `${m.name}: ${await q.text()}`).toBe(true);
    expect((await q.json()).xdr.length).toBeGreaterThan(200);
    const p = await post({ op: "position", pool: m.pool, account });
    expect(Number((await p.json()).wallet), m.name).toBeGreaterThan(10e7);
  }
  const shut = api.markets.find((x: { acceptsDeposits: boolean }) => !x.acceptsDeposits);
  expect((await post({ op: "quote", pool: shut.pool, account, action: "supply", amount: "10000000" })).status()).toBe(409);
  expect((await post({ op: "submit", xdr: "AAAA" })).status()).toBe(400);
});
