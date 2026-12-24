import "server-only";
import { Account, Address, BASE_FEE, Contract, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { mainnetRpcs } from "./rater/read";
import type { MarketInputs, MarketRating } from "./rater/types";

/**
 * Live routes: mainnet markets where a USDC deposit would go through right now.
 *
 * A pool's status flag says it is open. It does not say a deposit works: the pool can be at its supply cap, price
 * from a stale oracle, or take USDC only through a wrapper. So each open market is asked. The deposit is simulated
 * against the current ledger from an account that holds USDC, and only a market that accepts it becomes a route.
 * Nothing is signed or sent.
 */
const HORIZON = process.env.STELLAR_MAINNET_HORIZON ?? "https://horizon.stellar.org";
const USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
export const USDC = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
const UNIT = 10_000_000n;
const PROBE = 10n * UNIT;

/** Blend request types. Plain supply earns interest and cannot be seized for a loan, unlike supplied collateral. */
export const REQUEST = { supply: 0, withdraw: 1 } as const;

const field = (name: string, val: xdr.ScVal) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val });

/** The one contract call behind every route: the pool's own `submit`. Mercury has no contract in between. */
export function submitCall(pool: string, who: string, kind: keyof typeof REQUEST, amount: bigint) {
  const me = new Address(who).toScVal();
  const request = xdr.ScVal.scvMap([
    field("address", new Address(USDC).toScVal()),
    field("amount", nativeToScVal(amount, { type: "i128" })),
    field("request_type", xdr.ScVal.scvU32(REQUEST[kind])),
  ]);
  return new Contract(pool).call("submit", me, me, me, xdr.ScVal.scvVec([request]));
}

export const isOpen = (i: MarketInputs) => i.status === 0 || i.status === 1;

/** An ordinary account that holds enough USDC to simulate with. Read from Horizon and kept for an hour. */
let holder: { at: number; id: string } | null = null;
async function usdcHolder(): Promise<string> {
  if (holder && Date.now() - holder.at < 3_600_000) return holder.id;
  const res = await fetch(`${HORIZON}/accounts?asset=USDC:${USDC_ISSUER}&limit=100&order=desc`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Horizon answered ${res.status}`);
  const rows = ((await res.json()) as { _embedded: { records: { id: string; balances: { asset_code?: string; asset_issuer?: string; balance: string; is_authorized?: boolean }[] }[] } })._embedded.records;
  const found = rows.find((r) => r.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER && b.is_authorized !== false && Number(b.balance) >= 11));
  if (!found) throw new Error("No USDC holder found to simulate with");
  holder = { at: Date.now(), id: found.id };
  return found.id;
}

export interface Probe {
  ready: boolean;
  /** Why the pool refused, when it did. */
  reason?: string;
}

async function probe(rpcUrl: string, pool: string, who: string): Promise<Probe> {
  const tx = new TransactionBuilder(new Account(who, "0"), { fee: BASE_FEE, networkPassphrase: Networks.PUBLIC })
    .addOperation(submitCall(pool, who, "supply", PROBE))
    .setTimeout(60)
    .build();
  const sim = await new rpc.Server(rpcUrl).simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) return { ready: false, reason: sim.error.split("\n")[0].slice(0, 140) };
  // The pool answers with the account's positions. A route is only ready when the supply shows up in them.
  const out = sim.result ? (scValToNative(sim.result.retval) as { supply?: Record<string, bigint> }) : undefined;
  return out?.supply && Object.keys(out.supply).length ? { ready: true } : { ready: false, reason: "The pool accepted the call but credited nothing" };
}

export interface Routes {
  at: number;
  /** Probe result per market id, for markets that are open. */
  probes: Record<string, Probe>;
}

export async function readRoutes(markets: MarketRating[]): Promise<Routes> {
  const urls = await mainnetRpcs();
  const who = await usdcHolder();
  const open = markets.filter((m) => isOpen(m.inputs) && m.inputs.asset === USDC);
  const probes: Record<string, Probe> = {};
  await Promise.all(
    open.map(async (m, k) => {
      for (let t = 0; t < urls.length; t++) {
        try {
          probes[m.id] = await probe(urls[(k + t) % urls.length], m.inputs.pool, who);
          return;
        } catch {
          // this endpoint did not answer; ask the next one
        }
      }
    }),
  );
  return { at: Math.floor(Date.now() / 1000), probes };
}
