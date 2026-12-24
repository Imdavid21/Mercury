import { describe as group, expect, it } from "vitest";
import { describe as say, poolMoves } from "./activity";

const ME = `G${"A".repeat(55)}`;
const POOL = `C${"B".repeat(55)}`;
const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

group("activity", () => {
  it("signs amounts from the account's side", () => {
    expect(say("borrow", 10, "USDC")).toMatchObject({ what: "Borrowed", amount: 10 });
    expect(say("repay", 10, "USDC")).toMatchObject({ amount: -10 });
    expect(say("deposit", 25, "USDC", "Core")).toMatchObject({ where: "Core vault", amount: -25 });
    expect(say("post", 100, "USDY")).toMatchObject({ amount: -100, symbol: "USDY" });
    expect(say("rebalance", 1, "USDC", "Core")).toBeNull();
  });
  it("keeps only real USDC moving to or from a listed pool", () => {
    const op = (over: object, ok = true) => ({
      id: "1", created_at: "2026-12-24T00:00:00Z", transaction_hash: "ab", transaction_successful: ok,
      asset_balance_changes: [{ asset_code: "USDC", asset_issuer: ISSUER, from: ME, to: POOL, amount: "12.5", ...over }],
    });
    const names = new Map([[POOL, "Fixed v2.1"]]);
    expect(poolMoves(op({}), ME, names)).toMatchObject([{ what: "Supplied", where: "Fixed v2.1", amount: -12.5 }]);
    expect(poolMoves(op({ from: POOL, to: ME }), ME, names)).toMatchObject([{ what: "Withdrew", amount: 12.5 }]);
    expect(poolMoves(op({ asset_issuer: "GFAKE" }), ME, names)).toEqual([]);
    expect(poolMoves(op({ to: `C${"C".repeat(55)}` }), ME, names)).toEqual([]);
    expect(poolMoves(op({}, false), ME, names)).toEqual([]);
  });
});
