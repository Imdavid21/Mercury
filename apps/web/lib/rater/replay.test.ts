import { describe, expect, it } from "vitest";
import { replaySweep, yieldbloxBefore } from "./replay";
import { gradeIndex, rate } from "./score";

describe("the thin-market rule, on a worked example", () => {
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
    const sweep = replaySweep();
    expect(sweep.cases).toBe(108);
    // With the rule the grade is B whatever the unknown inputs were.
    expect(sweep.withRule).toEqual(["B", "B"]);
    // Without it the same pools grade higher in every case, and investment grade in most.
    expect(gradeIndex(sweep.without[0])).toBeGreaterThan(gradeIndex("B"));
    expect(gradeIndex(sweep.without[1])).toBeGreaterThanOrEqual(gradeIndex("A"));
  });

  it("stops applying once the asset can no longer back a loan", () => {
    const pool = yieldbloxBefore();
    pool.collateral.find((c) => c.symbol === "USTRY")!.cFactor = 0;
    expect(rate(pool).caps.some((c) => /USTRY/.test(c.reason))).toBe(false);
  });
});
