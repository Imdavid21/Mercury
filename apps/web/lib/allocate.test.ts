import { describe, expect, it } from "vitest";
import { plan, TIERS } from "./allocate";
import { GRADES, type Grade, type MarketRating } from "./rater/types";

function m(id: string, grade: Grade, apy: number, supplied = 10_000_000): MarketRating {
  return {
    id,
    grade,
    gradeIndex: GRADES.indexOf(grade),
    score: 70,
    rawScore: 70,
    caps: [],
    factors: [],
    methodology: "0.1",
    inputsHash: "",
    inputs: { market: { supplyApy: apy, supplied } } as MarketRating["inputs"],
  };
}

describe("plan", () => {
  const prime = TIERS[0];
  const core = TIERS[1];

  it("only uses markets at or above the floor", () => {
    const p = plan(prime, [m("a", "AA", 0.05), m("b", "BBB", 0.12)], 100_000);
    expect(p.eligible.map((x) => x.id)).toEqual(["a"]);
    expect(p.slices.map((s) => s.market.id)).toEqual(["a"]);
  });

  it("caps each market and keeps the buffer idle", () => {
    const p = plan(core, [m("a", "A", 0.09), m("b", "A", 0.07), m("c", "BBB", 0.05)], 100_000);
    for (const s of p.slices) expect(s.share).toBeLessThanOrEqual(0.4 + 1e-9);
    expect(p.idle).toBeGreaterThanOrEqual(5_000 - 1e-6);
    expect(p.slices[0].market.id).toBe("a");
  });

  it("respects the share of a small market", () => {
    const p = plan(core, [m("small", "A", 0.2, 10_000)], 100_000);
    const s = p.slices[0];
    expect(s.amount / (10_000 + s.amount)).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it("prefers the higher grade on a near tie", () => {
    const p = plan(core, [m("lower", "BBB", 0.081), m("higher", "AA", 0.08)], 100_000);
    expect(p.slices[0].market.id).toBe("higher");
  });
});
