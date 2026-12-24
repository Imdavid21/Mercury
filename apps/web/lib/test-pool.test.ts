import { expect, it } from "vitest";
import { entry, lockFor, roomFor, type PoolAccount } from "./test-pool";

const a: PoolAccount = { cash: 1000, xlm: 1000, lent: 0, locked: 0, debt: 0, power: 0.078375 };

it("locks enough XLM for the loan and never asks for more than the account has room for", () => {
  const room = roomFor(a);
  expect(lockFor(a, room)).toBeCloseTo(1000, 6);
  expect(lockFor(a, 10)).toBeGreaterThan(10 / a.power);
  expect(lockFor({ ...a, locked: 1000 }, 10)).toBe(0);
  expect(roomFor({ ...a, debt: 1000 })).toBe(0);
});
it("reads a position map in either shape", () => {
  expect(entry([[1, 5n]], 1)).toBe(5n);
  expect(entry({ "1": 5n }, 1)).toBe(5n);
  expect(entry(undefined, 0)).toBe(0n);
});
