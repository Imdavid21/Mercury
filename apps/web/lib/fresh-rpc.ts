import type { rpc } from "@stellar/stellar-sdk";
import { TESTNET_RPC } from "./testnet";

/**
 * The public testnet RPC is several machines behind one address, and some run a ledger or two late. Right after a
 * transaction lands, a late one would still report the old balance, or refuse the next step because it has not
 * seen the last. So this server remembers the newest ledger one of our transactions landed in, and asks again
 * until an answer is at least that new.
 */
let seen = 0;
const TRIES = 15;

export function keepFresh<T extends rpc.Server>(server: T): T {
  // The methods wrapped are the ones every read, simulation and account lookup goes through.
  const s = server as unknown as Record<string, (...a: unknown[]) => Promise<{ latestLedger: number; ledger?: number; status?: string }>>;
  for (const name of ["simulateTransaction", "_getLedgerEntries"]) {
    const ask = s[name].bind(server);
    s[name] = async (...a) => {
      for (let i = 1; ; i++) {
        const r = await ask(...a);
        if (i >= TRIES || Number(r.latestLedger) >= seen) return r;
        await new Promise((ok) => setTimeout(ok, 700));
      }
    };
  }
  const land = s.getTransaction.bind(server);
  s.getTransaction = async (...a) => {
    const r = await land(...a);
    if (r.ledger && r.status !== "NOT_FOUND") seen = Math.max(seen, r.ledger);
    return r;
  };
  return server;
}

let shared: Promise<rpc.Server> | null = null;
/** One server for the whole page, so every panel shares what has been seen. */
export function freshServer(): Promise<rpc.Server> {
  shared ??= import("@stellar/stellar-sdk").then(({ rpc: r }) => keepFresh(new r.Server(TESTNET_RPC)));
  return shared;
}
