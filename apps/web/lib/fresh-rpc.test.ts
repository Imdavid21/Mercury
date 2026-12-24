import type { rpc } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import { keepFresh } from "./fresh-rpc";

it("asks again until the node has seen our last transaction", async () => {
  let ledger = 9;
  const node = {
    getTransaction: async () => ({ status: "SUCCESS", ledger: 11, latestLedger: 11 }),
    simulateTransaction: async () => ({ latestLedger: ledger++ }),
    _getLedgerEntries: async () => ({ latestLedger: 50 }),
  };
  const s = keepFresh(node as unknown as rpc.Server) as unknown as typeof node;
  expect((await s.simulateTransaction()).latestLedger).toBe(9);
  await s.getTransaction();
  expect((await s.simulateTransaction()).latestLedger).toBe(11);
  expect((await s._getLedgerEntries()).latestLedger).toBe(50);
});
