import "server-only";
import { Address, BASE_FEE, Networks, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { viewOn } from "./chain/mainnet";
import { mainnetRpcs } from "./rater/read";
import { REQUEST, USDC, submitCall } from "./routes";

/**
 * Deposits into and withdrawals from mainnet pools, signed by the visitor's own wallet.
 *
 * The server builds and simulates the pool's `submit` call, the wallet signs it, and the server hands the signed
 * transaction to the network. It holds no key and cannot change what was signed. It only builds and forwards calls
 * to pools on Mercury's board.
 */
export class Refused extends Error {}

const RATE = 10n ** 12n; // Blend v2 b_rate decimals
/** Above any balance: the pool pays out what the account has and no more. */
const ALL = 10n ** 18n;

async function anyRpc<T>(fn: (url: string) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const url of (await mainnetRpcs()).slice(0, 4)) {
    try {
      return await fn(url);
    } catch (e) {
      if (e instanceof Refused) throw e;
      last = e;
    }
  }
  throw last;
}

/** USDC in the wallet and USDC supplied to the pool, both in stroops. */
export async function position(pool: string, who: string) {
  const me = new Address(who).toScVal();
  return anyRpc(async (url) => {
    const [wallet, reserve, pos] = await Promise.all([
      viewOn<bigint>(url, USDC, "balance", [me]).catch(() => 0n),
      viewOn<{ config: { index: number }; data: { b_rate: bigint } }>(url, pool, "get_reserve", [new Address(USDC).toScVal()]),
      viewOn<{ supply: Record<string, bigint> }>(url, pool, "get_positions", [me]),
    ]);
    const held = pos.supply?.[String(reserve.config.index)] ?? 0n;
    return { wallet, supplied: (held * reserve.data.b_rate) / RATE };
  });
}

const WHY: Record<string, string> = {
  "1205": "This pool would not allow that change to your loan.",
  "1206": "The pool is not taking this kind of request right now.",
  "1207": "The pool does not have that much USDC free to withdraw right now. Try a smaller amount.",
  "1210": "The pool's price for USDC is out of date. Try again in a few minutes.",
  "1220": "The pool has reached its supply limit for USDC.",
};

function explain(error: string) {
  const code = /Error\(Contract, #(\d+)\)/.exec(error)?.[1];
  if (code && WHY[code]) return WHY[code];
  if (/#10\b|#13\b|balance|trustline/i.test(error)) return "This wallet does not hold enough USDC.";
  return "The pool refused this transaction when it was simulated, so nothing was sent.";
}

export async function quote(pool: string, who: string, action: keyof typeof REQUEST, amount: bigint | "all") {
  return anyRpc(async (url) => {
    const s = new rpc.Server(url);
    const account = await s.getAccount(who).catch((e) => {
      if (/not found/i.test(String(e?.message))) throw new Refused("This account does not exist on Stellar mainnet yet. It needs XLM and USDC first.");
      throw e;
    });
    const tx = new TransactionBuilder(account, { fee: String(Number(BASE_FEE) * 50), networkPassphrase: Networks.PUBLIC })
      .addOperation(submitCall(pool, who, action, amount === "all" ? ALL : amount))
      .setTimeout(300)
      .build();
    const sim = await s.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Refused(explain(sim.error));
    const ready = rpc.assembleTransaction(tx, sim).build();
    return { xdr: ready.toXDR(), feeXlm: Number(ready.fee) / 1e7 };
  });
}

/** The pool a transaction calls, when it is a single `submit` and nothing else. */
export function calledPool(xdr: string): string | null {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.PUBLIC);
  if (!("operations" in tx) || tx.operations.length !== 1) return null;
  const op = JSON.parse(JSON.stringify(tx.toEnvelope())) as unknown;
  const call = find(op, "invoke_contract") as { contract_address?: string; function_name?: string } | undefined;
  return call?.function_name === "submit" ? (call.contract_address ?? null) : null;
}

function find(node: unknown, key: string): unknown {
  if (!node || typeof node !== "object") return undefined;
  if (key in node) return (node as Record<string, unknown>)[key];
  for (const v of Object.values(node)) {
    const hit = find(v, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

export async function submit(xdr: string) {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.PUBLIC);
  // One endpoint per attempt; sending the same signed transaction twice is harmless, it can only land once.
  const { url, hash } = await anyRpc(async (u) => {
    const sent = await new rpc.Server(u).sendTransaction(tx);
    if (sent.status === "ERROR") throw new Refused("The network rejected the transaction. Nothing was moved. Get a fresh quote and try again.");
    if (sent.status === "TRY_AGAIN_LATER") throw new Error("busy");
    return { url: u, hash: sent.hash };
  });
  const res = await new rpc.Server(url).pollTransaction(hash, { attempts: 40, sleepStrategy: () => 1000 }).catch(() => null);
  if (res?.status === rpc.Api.GetTransactionStatus.FAILED) throw new Refused(`The transaction failed onchain and nothing was moved except the network fee. Hash ${hash.slice(0, 12)}.`);
  return { hash, confirmed: res?.status === rpc.Api.GetTransactionStatus.SUCCESS };
}

