import { describe, expect, it } from "vitest";
import { addUp, readEvent, type Done } from "./chain-stats";

const who = "GABC";
describe("readEvent", () => {
  it.each([
    ["vault", ["deposit", who], [5n, 9n], "deposit", null],
    ["vault", ["withdraw", who], [5n, 9n], "withdraw", null],
    ["desk", ["lend", who], [5n, 9n], "lend", null],
    ["desk", ["redeem", who], [5n, 9n], "withdraw", null],
    ["desk", ["post", who, "CFUND"], 5n, "post", "CFUND"],
    ["desk", ["unpost", who, "CFUND"], 5n, "take_back", "CFUND"],
    ["desk", ["borrow", who], 5n, "borrow", null],
    ["desk", ["repay", who], 5n, "repay", null],
    ["desk", ["liquidate", who, "CFUND"], [5n, 9n], "repay", null],
    ["pool", ["supply", "CUSDC", who], [5n, 4n], "lend", "CUSDC"],
    ["pool", ["withdraw", "CUSDC", who], [5n, 4n], "withdraw", "CUSDC"],
    ["pool", ["supply_collateral", "CXLM", who], [5n, 4n], "post", "CXLM"],
    ["pool", ["withdraw_collateral", "CXLM", who], [5n, 4n], "take_back", "CXLM"],
    ["pool", ["borrow", "CUSDC", who], [5n, 4n], "borrow", "CUSDC"],
    ["pool", ["repay", "CUSDC", who], [5n, 4n], "repay", "CUSDC"],
    ["token", ["claim", who], 5n, "claim", null],
  ] as const)("%s %j", (venue, topics, value, action, asset) => {
    expect(readEvent(venue, [...topics], value)).toEqual({ action, account: who, asset, units: 5n });
  });

  it("leaves out what no account did", () => {
    expect(readEvent("vault", ["rebalance"], [1n, 2n])).toBeNull();
    expect(readEvent("vault", ["transfer", who, "GDEF"], 5n)).toBeNull();
    expect(readEvent("pool", ["set_reserve", "CUSDC"], 0)).toBeNull();
    expect(readEvent("vault", ["constructor", who], 5n)).toBeNull();
  });
});

describe("addUp", () => {
  const row = (o: Partial<Done>): Done => ({ id: "1", hash: "a", t: 3_600_000, venue: "V", action: "deposit", account: "bot", usd: 10, ...o });
  const s = addUp(
    [row({}), row({ id: "2", action: "borrow", usd: 5 }), row({ id: "3", hash: "b", action: "claim", usd: 1000 }), row({ id: "4", hash: "c", t: 7_200_001, account: "person", usd: 1 })],
    new Set(["bot"]),
    [{ name: "Vault", address: "V" }],
    { generatedAt: 0, deployedAt: "", fromLedger: 1, toLedger: 2 },
  );
  it("keeps simulated use apart, counts a transaction once and leaves claims out of volume", () => {
    expect(s.accounts).toEqual({ total: 2, simulated: 1 });
    expect(s.transactions).toEqual({ total: 3, simulated: 2 });
    expect(s.volumeUsd).toEqual({ total: 16, simulated: 15 });
    expect(s.byAction.find((a) => a.action === "claim")).toEqual({ action: "claim", count: 1, usd: 0 });
    expect(s.byMinute).toEqual([{ t: 3_600_000, count: 2, usd: 15 }, { t: 7_200_000, count: 1, usd: 1 }]);
    expect(s.latest[0].hash).toBe("c");
  });
});
