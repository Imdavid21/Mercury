import { describe, expect, it } from "vitest";
import { PROFILES, type AssetProfile } from "./profiles";
import { LTV_BPS, rateAsset } from "./score";

const base = PROFILES.find((p) => p.symbol === "USDY")!;
const with_ = (o: Partial<AssetProfile>): AssetProfile => ({ ...base, ...o });

describe("asset ratings", () => {
  it("grades a registered treasury fund AAA", () => {
    expect(rateAsset(PROFILES.find((p) => p.symbol === "BENJI")!).grade).toBe("AAA");
  });
  it("caps a non-dollar asset at A", () => {
    const r = rateAsset(with_({ currency: "MXN", wrapper: "registered-fund", redemption: "instant" }));
    expect(r.gradeIndex).toBeLessThanOrEqual(5);
    expect(r.caps[0].reason).toMatch(/MXN/);
  });
  it("caps a single price source at BBB", () => {
    expect(rateAsset(with_({ priceSources: ["Issuer NAV"] })).gradeIndex).toBeLessThanOrEqual(4);
  });
  it("caps assets with under $1M on Stellar at BB", () => {
    expect(rateAsset(with_({ stellarUsd: 400_000 })).gradeIndex).toBeLessThanOrEqual(3);
  });
  it("marks permissioned tokens ineligible as collateral", () => {
    expect(rateAsset(PROFILES.find((p) => p.symbol === "BENJI")!).eligible).toBe(false);
  });
  it("maps grades to the desk contract's loan-to-value table", () => {
    const r = rateAsset(base);
    expect(r.ltv).toBe(LTV_BPS[r.gradeIndex] / 10_000);
  });
});
