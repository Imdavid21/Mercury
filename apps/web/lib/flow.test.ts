import { describe, expect, it } from "vitest";
import { deskNext, vaultNext, type DeskState } from "./flow";

const base: DeskState = { signedIn: true, asset: 0, usdc: 0, posted: 0, debt: 0, limit: 0 };

describe("desk flow", () => {
  it("walks a new person through the whole loan", () => {
    expect(deskNext({ ...base, signedIn: false }).step).toBe("signin");
    expect(deskNext(base).step).toBe("claim");
    expect(deskNext({ ...base, asset: 1000 })).toEqual({ step: "post", amount: 1000 });
    expect(deskNext({ ...base, posted: 1000, limit: 750 })).toEqual({ step: "borrow", amount: 750 });
    expect(deskNext({ ...base, posted: 1000, limit: 750, debt: 750, usdc: 750 })).toEqual({ step: "repay", amount: 750 });
    expect(deskNext({ ...base, posted: 1000, limit: 750 }).step).toBe("borrow");
  });

  it("offers the collateral back once the loan is repaid and nothing else is open", () => {
    expect(deskNext({ ...base, posted: 1000, limit: 0 })).toEqual({ step: "withdraw", amount: 1000 });
  });

  it("repays only what the wallet holds", () => {
    expect(deskNext({ ...base, posted: 1000, limit: 750, debt: 750, usdc: 200 })).toEqual({ step: "repay", amount: 200 });
  });

  it("stops asking when there is debt and no USDC to repay with", () => {
    expect(deskNext({ ...base, posted: 1000, limit: 750, debt: 750, usdc: 0 }).step).toBe("done");
  });

  it("never suggests more than 7 decimals", () => {
    expect(deskNext({ ...base, asset: 0.12345678 }).amount).toBe(0.1234567);
  });
});

describe("vault flow", () => {
  it("goes sign in, claim, deposit, withdraw", () => {
    expect(vaultNext({ signedIn: false, usdc: 0, deposited: 0 }).step).toBe("signin");
    expect(vaultNext({ signedIn: true, usdc: 0, deposited: 0 }).step).toBe("claim");
    expect(vaultNext({ signedIn: true, usdc: 1000, deposited: 0 })).toEqual({ step: "deposit", amount: 1000 });
    expect(vaultNext({ signedIn: true, usdc: 0, deposited: 500 })).toEqual({ step: "withdraw", amount: 500 });
  });
});
