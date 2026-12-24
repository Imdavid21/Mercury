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
