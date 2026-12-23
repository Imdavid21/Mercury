import { describe, expect, it } from "vitest";
import { yieldbloxBefore } from "./replay";
import { gradeIndex, rate } from "./score";

describe("YieldBlox, the day before", () => {
  it("is held at B by the thin-market rule", () => {
    const r = rate(yieldbloxBefore());
    expect(r.grade).toBe("B");
    expect(r.caps.some((c) => c.grade === "B" && /USTRY/.test(c.reason) && /DEX/.test(c.reason))).toBe(true);
    expect(r.standards?.find((s) => s.key === "oracle")?.status).toBe("fail");
  });

  it("would have rated investment grade on the same inputs without the rule", () => {
    const pool = yieldbloxBefore();
    // The same pool with USTRY priced from an exchange feed: nothing else in the method objects.
    const ustry = pool.collateral.find((c) => c.symbol === "USTRY")!;
    ustry.priceSource = { kind: "exchanges", label: "Reflector, exchange feed" };
    expect(gradeIndex(rate(pool).grade)).toBeGreaterThanOrEqual(gradeIndex("BBB"));
  });

  it("does not depend on what the public record leaves out", () => {
    for (const cFactor of [0.5, 0.75, 0.9, 0.95]) {
      for (const utilization of [0.1, 0.5, 0.9]) {
        for (const backstop of [0, 100_000, 5_000_000]) {
          for (const supplied of [0, 13_000, 500_000]) {
            const pool = yieldbloxBefore({ backstop: { valueUsd: backstop, q4wShare: 0 } });
            pool.market.utilization = utilization;
            pool.market.borrowedUsd = pool.market.suppliedUsd * utilization;
            const ustry = pool.collateral.find((c) => c.symbol === "USTRY")!;
            ustry.cFactor = cFactor;
            ustry.suppliedUsd = supplied;
            expect(gradeIndex(rate(pool).grade)).toBeLessThanOrEqual(gradeIndex("B"));
          }
        }
      }
    }
  });

  it("stops applying once the asset can no longer back a loan", () => {
    const pool = yieldbloxBefore();
    pool.collateral.find((c) => c.symbol === "USTRY")!.cFactor = 0;
    expect(rate(pool).caps.some((c) => /USTRY/.test(c.reason))).toBe(false);
  });
});
