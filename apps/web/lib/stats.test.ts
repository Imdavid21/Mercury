import { expect, it } from "vitest";
import raw from "./stats.testnet.json";
import { actionName, axisTop, busiestHour, columns, getStats, lastHour, newer, type TestnetStats } from "./stats";

const file = raw as TestnetStats;
const M = 60_000;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

it("never commits a bot share larger than the total, and the minutes add up", () => {
  for (const s of [file.accounts, file.transactions, file.volumeUsd]) {
    expect(s.simulated).toBeGreaterThanOrEqual(0);
    expect(s.simulated).toBeLessThanOrEqual(s.total);
  }
  const { cols } = columns(file.byMinute);
  expect(sum(cols.map((c) => c.count))).toBe(sum(file.byMinute.map((h) => h.count)));
});

it("says nothing was counted until something was", () => {
  const empty = { ...file, generatedAt: 0, transactions: { total: 0, simulated: 0 } };
  expect(getStats(empty)).toBeNull();
  const some = { ...file, generatedAt: 1, deployedAt: "a", transactions: { total: 3, simulated: 2 } };
  expect(getStats(some, "a")?.old).toBe(false);
  expect(getStats(some, "b")?.old).toBe(true);
});

it("fills quiet minutes with zero and groups long spans", () => {
  const short = columns([{ t: 100 * M, count: 2, usd: 5 }, { t: 103 * M, count: 1, usd: 1 }]);
  expect(short.step).toBe(1);
  expect(short.cols.map((c) => c.count)).toEqual([2, 0, 0, 1]);
  const week = columns(Array.from({ length: 10_080 }, (_, i) => ({ t: (1000 + i) * M, count: 1, usd: 2 })));
  expect(week.cols.length).toBeLessThanOrEqual(60);
  expect(sum(week.cols.map((c) => c.count))).toBe(10_080);
  const year = columns([{ t: 0, count: 1, usd: 0 }, { t: 540_000 * M, count: 1, usd: 0 }]);
  expect(year.cols.length).toBeLessThanOrEqual(61);
  expect(sum(year.cols.map((c) => c.count))).toBe(2);
});

it("finds the busiest hour and shows it by the minute", () => {
  const rows = [{ t: 0, count: 5, usd: 1 }, { t: 200 * M, count: 4, usd: 1 }, { t: 259 * M, count: 4, usd: 1 }, { t: 260 * M, count: 1, usd: 1 }];
  const { step, cols } = busiestHour(rows);
  expect(step).toBe(1);
  expect(cols.length).toBe(60);
  expect(sum(cols.map((c) => c.count))).toBe(8);
  expect(busiestHour([]).cols).toEqual([]);
});

it("shows the last hour in full, quiet minutes included", () => {
  const { step, cols } = lastHour([{ t: 10 * M, count: 9, usd: 9 }, { t: 100 * M, count: 2, usd: 1 }], 130 * M + 5);
  expect(step).toBe(1);
  expect(cols.length).toBe(60);
  expect(cols[0].t).toBe(71 * M);
  expect(sum(cols.map((c) => c.count))).toBe(2);
  expect(lastHour([{ t: 0, count: 1, usd: 1 }], 500 * M).cols).toEqual([]);
});

it("takes the newest count of the contracts in use", () => {
  const s = (generatedAt: number, deployedAt: string) => ({ ...file, generatedAt, deployedAt, transactions: { total: 5, simulated: 5 } });
  expect(newer(s(9, "now"), s(5, "now"), "now")?.stats.generatedAt).toBe(9);
  expect(newer(s(4, "now"), s(5, "now"), "now")?.stats.generatedAt).toBe(5);
  expect(newer(s(9, "before"), s(5, "now"), "now")?.stats.generatedAt).toBe(5);
  expect(newer(null, s(5, "now"), "now")?.stats.generatedAt).toBe(5);
  expect(newer({} as TestnetStats, s(5, "now"), "now")?.stats.generatedAt).toBe(5);
});

it("keeps every column under the axis", () => {
  for (const v of [0, 1, 3, 9, 10, 11, 99, 1234, 50_001]) {
    expect(axisTop(v)).toBeGreaterThanOrEqual(v);
    expect(axisTop(v) % 2).toBe(0);
  }
  expect(actionName("take_back")).toBe("Take back collateral");
});
