import { expect, it } from "vitest";
import raw from "./stats.testnet.json";
import { actionName, axisTop, columns, getStats, type TestnetStats } from "./stats";

const file = raw as TestnetStats;
const H = 3_600_000;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

it("never commits a bot share larger than the total, and the hours add up", () => {
  for (const s of [file.accounts, file.transactions, file.volumeUsd]) {
    expect(s.simulated).toBeGreaterThanOrEqual(0);
    expect(s.simulated).toBeLessThanOrEqual(s.total);
  }
  const { cols } = columns(file.byHour);
  expect(sum(cols.map((c) => c.count))).toBe(sum(file.byHour.map((h) => h.count)));
});

it("says nothing was counted until something was", () => {
  const empty = { ...file, generatedAt: 0, transactions: { total: 0, simulated: 0 } };
  expect(getStats(empty)).toBeNull();
  const some = { ...file, generatedAt: 1, deployedAt: "a", transactions: { total: 3, simulated: 2 } };
  expect(getStats(some, "a")?.old).toBe(false);
  expect(getStats(some, "b")?.old).toBe(true);
});

it("fills quiet hours with zero and groups long spans", () => {
  const short = columns([{ t: 100 * H, count: 2, usd: 5 }, { t: 103 * H, count: 1, usd: 1 }]);
  expect(short.step).toBe(1);
  expect(short.cols.map((c) => c.count)).toEqual([2, 0, 0, 1]);
  const week = columns(Array.from({ length: 168 }, (_, i) => ({ t: (1000 + i) * H, count: 1, usd: 2 })));
  expect(week.cols.length).toBeLessThanOrEqual(48);
  expect(sum(week.cols.map((c) => c.count))).toBe(168);
  const year = columns([{ t: 0, count: 1, usd: 0 }, { t: 9_000 * H, count: 1, usd: 0 }]);
  expect(year.cols.length).toBeLessThanOrEqual(49);
  expect(sum(year.cols.map((c) => c.count))).toBe(2);
});

it("keeps every column under the axis", () => {
  for (const v of [0, 1, 3, 9, 10, 11, 99, 1234, 50_001]) {
    expect(axisTop(v)).toBeGreaterThanOrEqual(v);
    expect(axisTop(v) % 2).toBe(0);
  }
  expect(actionName("take_back")).toBe("Take back collateral");
});
