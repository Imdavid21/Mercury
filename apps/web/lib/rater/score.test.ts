import { describe, expect, it } from "vitest";
import { classify } from "./classify";
import { gradeFromScore, priceAgeScore, rate } from "./score";
import type { MarketInputs } from "./types";

function inputs(over: Partial<MarketInputs> = {}): MarketInputs {
  return {
    pool: "CPOOL",
    poolName: "Test",
    protocol: "Blend v2",
    asset: "CUSDC",
    assetSymbol: "USDC",
    status: 1,
    admin: "CADMIN",
    oracle: "CORACLE",
    readAt: 1_797_000_000,
    market: {
      suppliedUsd: 5_000_000,
      borrowedUsd: 3_000_000,
      supplied: 5_000_000,
      borrowed: 3_000_000,
      utilization: 0.6,
      maxUtilization: 0.95,
      supplyApy: 0.08,
      borrowApy: 0.12,
    },
    pool_totals: { suppliedUsd: 12_000_000, borrowedUsd: 4_000_000 },
    backstop: { valueUsd: 1_200_000, q4wShare: 0.05 },
    collateral: [
      { asset: "CUSDC", symbol: "USDC", cls: "stable", cFactor: 0.95, suppliedUsd: 5_000_000, priceAge: 60 },
      { asset: "CXLM", symbol: "XLM", cls: "major", cFactor: 0.75, suppliedUsd: 6_000_000, priceAge: 120 },
    ],
    ...over,
  };
}

describe("grade scale", () => {
  it("maps scores to grades at the documented bounds", () => {
    expect(gradeFromScore(90)).toBe("AAA");
    expect(gradeFromScore(89)).toBe("AA");
    expect(gradeFromScore(70)).toBe("A");
    expect(gradeFromScore(60)).toBe("BBB");
    expect(gradeFromScore(50)).toBe("BB");
    expect(gradeFromScore(40)).toBe("B");
    expect(gradeFromScore(39)).toBe("CCC");
  });
});

describe("rate", () => {
  it("gives a healthy blue chip pool an investment grade", () => {
    const r = rate(inputs());
    expect(r.gradeIndex).toBeGreaterThanOrEqual(5); // A or better
    expect(r.caps).toHaveLength(0);
    expect(r.factors.map((f) => f.key)).toContain("security");
  });

  it("grades a frozen pool D whatever its other factors", () => {
    const r = rate(inputs({ status: 5 }));
    expect(r.grade).toBe("D");
    expect(r.score).toBe(0);
  });

  it("caps a pool on ice at B", () => {
    const r = rate(inputs({ status: 3 }));
    expect(r.grade).toBe("B");
    expect(r.score).toBeLessThanOrEqual(49);
  });

  it("caps a pool with unpriced collateral at B", () => {
    const base = inputs();
    const r = rate({
      ...base,
      collateral: [...base.collateral, { asset: "CX", symbol: "USTRY", cls: "rwa", cFactor: 0.9, suppliedUsd: 1_000_000, priceAge: null }],
    });
    expect(r.grade).toBe("B");
    expect(r.caps[0].reason).toContain("USTRY");
  });

  it("caps backstop cover under 1% at BBB and under 0.25% at BB", () => {
    expect(rate(inputs({ backstop: { valueUsd: 30_000, q4wShare: 0 } })).gradeIndex).toBeLessThanOrEqual(4);
    expect(rate(inputs({ backstop: { valueUsd: 5_000, q4wShare: 0 } })).gradeIndex).toBeLessThanOrEqual(3);
  });

  it("caps a market with very little USDC supplied at B", () => {
    const base = inputs();
    const r = rate(inputs({ market: { ...base.market, suppliedUsd: 6_800, supplied: 6_800 } }));
    expect(r.grade).toBe("B");
    expect(r.caps.some((c) => c.grade === "B")).toBe(true);
  });

  it("scores high utilization lower than low utilization", () => {
    const calm = rate(inputs());
    const hot = rate(inputs({ market: { ...inputs().market, utilization: 0.93 } }));
    expect(hot.factors.find((f) => f.key === "liquidity")!.score!).toBeLessThan(
      calm.factors.find((f) => f.key === "liquidity")!.score!,
    );
  });
});

describe("helpers", () => {
  it("scores price freshness in steps", () => {
    expect(priceAgeScore(60)).toBe(100);
    expect(priceAgeScore(3000)).toBe(80);
    expect(priceAgeScore(null)).toBe(0);
  });
  it("classifies common Stellar assets", () => {
    expect(classify("USDC")).toBe("stable");
    expect(classify("XLM")).toBe("major");
    expect(classify("USTRY")).toBe("rwa");
    expect(classify("BLND")).toBe("governance");
    expect(classify("FOO")).toBe("unknown");
  });
});

describe("v0.3 calibration", () => {
  const big = (over: Partial<MarketInputs> = {}) => inputs({ market: { ...inputs().market, suppliedUsd: 13_400_000, borrowedUsd: 11_800_000, utilization: 0.88 }, backstop: { valueUsd: 450_000, q4wShare: 0.1 }, pool_totals: { suppliedUsd: 40_000_000, borrowedUsd: 15_000_000 }, ...over });

  it("rates a large, busy, audited Blend pool investment grade", () => {
    const r = rate(big());
    expect(r.gradeIndex).toBeGreaterThanOrEqual(4); // BBB or better
  });

  it("holds an exploited pool at BBB for a year", () => {
    const r = rate(big({ pool: "CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS", poolName: "YieldBlox" }));
    expect(r.gradeIndex).toBeLessThanOrEqual(4);
    expect(r.caps.some((c) => /Exploited/.test(c.reason))).toBe(true);
  });

  it("gates small markets by size", () => {
    expect(rate(inputs({ market: { ...inputs().market, suppliedUsd: 12_000 } })).grade).toBe("B");
    expect(rate(inputs({ market: { ...inputs().market, suppliedUsd: 120_000 } })).gradeIndex).toBeLessThanOrEqual(3);
    expect(rate(inputs({ market: { ...inputs().market, suppliedUsd: 600_000 } })).gradeIndex).toBeLessThanOrEqual(4);
  });

  it("caps an unaudited fork at BB", () => {
    const r = rate(inputs({ protocol: "BLNT V3" }));
    expect(r.gradeIndex).toBeLessThanOrEqual(3);
  });

  it("caps protocols it cannot fully read at BB", () => {
    const r = rate(inputs({ protocol: "Slender", fullData: false, hasBackstop: false }));
    expect(r.gradeIndex).toBeLessThanOrEqual(3);
  });
});

describe("testnet", () => {
  it("does not size-gate test pools", () => {
    const r = rate(inputs({ network: "testnet", market: { ...inputs().market, suppliedUsd: 900 } }));
    expect(r.caps.some((c) => /needed to rate/.test(c.reason))).toBe(false);
    expect(r.factors.find((f) => f.key === "scale")?.measured).toBe(false);
  });
});
