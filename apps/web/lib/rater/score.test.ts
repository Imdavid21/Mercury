import { describe, expect, it } from "vitest";
import { classify } from "./classify";
import { coverScore, gradeFromScore, isThin, path, priceAgeScore, rate, sourceQuality, stress, thinFloor } from "./score";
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
    // A euro stablecoin is not a dollar: against USDC debt it carries the exchange rate.
    expect(classify("EURC")).toBe("fx");
    expect(classify("AQUA")).toBe("governance");
    expect(classify("USDY")).toBe("rwa");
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

describe("v0.4: where prices come from", () => {
  const ustry = (over: object = {}) => ({ asset: "CX", symbol: "USTRY", cls: "rwa" as const, cFactor: 0.9, suppliedUsd: 2_000_000, priceAge: 300, ...over });

  it("trusts an exchange feed or a median more than a DEX feed or an unknown one", () => {
    const q = (kind: "exchanges" | "median" | "dex" | "unknown") => sourceQuality(ustry({ priceSource: { kind, label: kind }, dexVolumeUsd: 5_000_000 }));
    expect(q("exchanges")).toBe(1);
    expect(q("median")).toBe(1);
    expect(q("dex")).toBeLessThan(1);
    expect(q("unknown")).toBeLessThan(q("dex"));
  });

  it("calls a DEX-priced asset thin below $50K a day, or 2% of the borrowing it backs", () => {
    const dex = { kind: "dex" as const, label: "Reflector, Stellar DEX feed" };
    expect(isThin(ustry({ priceSource: dex, dexVolumeUsd: 24 }))).toBe(true);
    expect(isThin(ustry({ priceSource: dex, dexVolumeUsd: 60_000 }))).toBe(false);
    expect(thinFloor(ustry({ suppliedUsd: 100_000_000 }))).toBe(1_800_000);
    expect(isThin(ustry({ priceSource: dex, dexVolumeUsd: 60_000, suppliedUsd: 100_000_000 }))).toBe(true);
  });

  it("never calls an asset thin on a guess", () => {
    const dex = { kind: "dex" as const, label: "Reflector, Stellar DEX feed" };
    expect(isThin(ustry({ priceSource: dex, dexVolumeUsd: null }))).toBe(false);
    expect(isThin(ustry({ priceSource: { kind: "exchanges", label: "x" }, dexVolumeUsd: 0 }))).toBe(false);
    expect(isThin({ ...ustry({ priceSource: dex, dexVolumeUsd: 0 }), symbol: "XLM" })).toBe(false);
  });

  it("caps a thin DEX-priced listing at B even when nobody has supplied it yet", () => {
    const base = inputs();
    const r = rate({ ...base, collateral: [...base.collateral, ustry({ suppliedUsd: 0, priceSource: { kind: "dex", label: "Reflector, Stellar DEX feed" }, dexVolumeUsd: 24 })] });
    expect(r.grade).toBe("B");
  });

  it("takes points off tokenized collateral nobody trades", () => {
    const base = inputs();
    const col = (dexVolumeUsd: number | null) =>
      rate({ ...base, collateral: [...base.collateral, ustry({ priceSource: { kind: "median", label: "m" }, dexVolumeUsd })] }).factors.find((f) => f.key === "collateral")!.score!;
    expect(col(0)).toBeLessThan(col(500_000));
    expect(col(null)).toBe(col(500_000));
  });
});

describe("v0.4: who controls the pool", () => {
  const sec = (kind: "locked" | "single" | "multisig" | "dao" | "contract" | "unknown") =>
    rate(inputs({ control: { kind, label: kind } })).factors.find((f) => f.key === "security")!.score!;

  it("takes 10 points for a single key and none for a multisig, a DAO or a locked admin", () => {
    expect(sec("multisig")).toBe(sec("locked"));
    expect(sec("dao")).toBe(sec("multisig"));
    expect(sec("multisig") - sec("single")).toBe(10);
    expect(sec("contract")).toBeLessThan(sec("multisig"));
  });

  it("falls back to the address type for records read before v0.4", () => {
    const g = rate(inputs({ admin: "GSOMEKEY" })).factors.find((f) => f.key === "security")!;
    expect(g.lines.find((l) => l.label === "Who can change the pool")?.value).toBe("Single account");
  });
});

describe("v0.4: first-loss capital and stress", () => {
  it("anchors cover on the 5% benchmark", () => {
    expect(coverScore(0.01)).toBe(40);
    expect(coverScore(0.05)).toBe(80);
    expect(coverScore(0.1)).toBe(100);
  });

  it("finds the fall at which worst-case losses equal the backstop", () => {
    // $3M borrowed against XLM at 0.75: collateral at the limit is $4M. A fall of s leaves 4(1 - s), so the
    // loss is 4s - 1. With $200K of backstop the break-even is s = 0.30.
    const i = inputs({ pool_totals: { suppliedUsd: 12_000_000, borrowedUsd: 3_000_000 }, backstop: { valueUsd: 200_000, q4wShare: 0 } });
    const st = stress(i)!;
    expect(st.breakEven).toBeCloseTo(0.3, 3);
    expect(st.lossAtHalf).toBeCloseTo(1_000_000, 0);
  });

  it("has no buffer where the protocol has no first-loss capital", () => {
    const i = inputs({ hasBackstop: false, pool_totals: { suppliedUsd: 12_000_000, borrowedUsd: 3_000_000 } });
    expect(stress(i)!.breakEven).toBeCloseTo(0.25, 3);
    expect(rate(i).caps.some((c) => /No backstop/.test(c.reason))).toBe(true);
  });

  it("is not computed when only stablecoins back borrowing", () => {
    const base = inputs();
    expect(stress({ ...base, collateral: base.collateral.filter((c) => c.cls === "stable") })).toBeNull();
  });
});

describe("v0.4: what the protocol says about itself", () => {
  it("holds a market its own protocol has not listed as official at BB", () => {
    const r = rate(inputs({ protocol: "Templar Precept", official: false, hasBackstop: false, control: { kind: "multisig", label: "2 of 3 multisig" } }));
    expect(r.gradeIndex).toBeLessThanOrEqual(3);
    expect(r.caps.some((c) => /not listed this market as official/.test(c.reason))).toBe(true);
  });
});

describe("v0.4: SDF standards check", () => {
  it("covers the seven areas for every market", () => {
    const r = rate(inputs({ control: { kind: "multisig", label: "4 of 7 multisig" } }));
    expect(r.standards!.map((s) => s.key)).toEqual(["buffer", "oracle", "stress", "concentration", "roles", "audits", "incidents"]);
    expect(r.standards!.find((s) => s.key === "roles")!.status).toBe("pass");
    expect(r.standards!.find((s) => s.key === "buffer")!.status).toBe("pass");
  });

  it("fails privileged roles for a single key and first-loss capital where there is none", () => {
    const r = rate(inputs({ control: { kind: "single", label: "Single key" }, hasBackstop: false }));
    expect(r.standards!.find((s) => s.key === "roles")!.status).toBe("fail");
    expect(r.standards!.find((s) => s.key === "buffer")!.status).toBe("fail");
  });

  it("says unknown instead of guessing for protocols it cannot read", () => {
    const r = rate(inputs({ protocol: "Slender", fullData: false, backstopRead: false }));
    expect(r.standards!.find((s) => s.key === "oracle")!.status).toBe("unknown");
    expect(r.standards!.find((s) => s.key === "buffer")!.status).toBe("unknown");
  });
});

describe("v0.4: the way to a better grade", () => {
  it("tells a pool with a thin backstop how many dollars it is short", () => {
    // $20K of cover against $4M of borrowing is 0.5%: under 1%, so the cap is BBB and the gap is $20K.
    const r = rate(inputs({ backstop: { valueUsd: 20_000, q4wShare: 0 } }));
    const cap = r.caps.find((c) => /Backstop covers/.test(c.reason))!;
    expect(cap.grade).toBe("BBB");
    expect(cap.fix).toContain("$20.0K more");
  });

  it("gives every cap a fix", () => {
    const r = rate(inputs({ status: 3, official: false, hasBackstop: false, market: { ...inputs().market, suppliedUsd: 10_000 } }));
    expect(r.caps.length).toBeGreaterThan(2);
    for (const c of r.caps) expect(c.fix, c.reason).toBeTruthy();
  });

  it("lists binding caps first, tightest first, then the score, then caps that wait", () => {
    const r = rate(inputs({ status: 3, official: false }));
    const steps = path(r);
    expect(steps[0]).toMatchObject({ kind: "cap", grade: "B", binding: true });
    expect(steps[0].title).toMatch(/on ice/);
    expect(steps[1]).toMatchObject({ kind: "cap", grade: "BB", binding: true });
    expect(steps.findIndex((s) => s.kind === "score")).toBe(2);
    // A cap at the grade the score already earns does not lower it, but it would stop it rising.
    const low = rate(inputs({ official: false, backstop: { valueUsd: 0, q4wShare: 0 }, market: { ...inputs().market, utilization: 0.99 }, pool_totals: { suppliedUsd: 12_000_000, borrowedUsd: 11_900_000 } }));
    const waiting = path(low).filter((s) => s.kind === "cap" && !s.binding);
    for (const w of waiting) expect(["BB", "BBB", "A", "AA"]).toContain(w.grade);
    expect(path(low).every((s, k, all) => k === 0 || !(s.binding && !all[k - 1].binding))).toBe(true);
  });

  it("names the points still needed for the next grade when the score is short of AAA", () => {
    const r = rate(inputs());
    const step = path(r).find((s) => s.kind === "score");
    if (r.rawScore < 90) expect(step?.title).toMatch(/more points? of weighted score for/);
    else expect(step).toBeUndefined();
  });
});
