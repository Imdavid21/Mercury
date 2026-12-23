import { addr, struct } from "@/lib/chain/soroban";
import { TESTNET, TESTNET_RPC } from "@/lib/testnet";
import { Account, BASE_FEE, Contract, Networks, TransactionBuilder, rpc, scValToNative } from "@stellar/stellar-sdk";

/** Simulation needs a source account but never checks it exists, so a fixed placeholder does. */
const PLACEHOLDER = "GANXGJV2RNOFMOSQ2DTI3RKDBAVERXUVFC27KW3RLVQCLB3RYNO3AAI4";

async function ask<T>(contract: string, fn: string, args: Parameters<Contract["call"]>[1][] = []): Promise<T> {
  const tx = new TransactionBuilder(new Account(PLACEHOLDER, "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contract).call(fn, ...args))
    .setTimeout(60)
    .build();
  const sim = await new rpc.Server(TESTNET_RPC).simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn}: ${sim.error.slice(0, 120)}`);
  return (sim.result ? scValToNative(sim.result.retval) : undefined) as T;
}

/**
 * When the rater last published, in unix seconds, read from the ratings contract itself and never cached.
 * The keeper's schedule and its health check both hang on this number, so a cached copy would raise false alarms.
 * Null when nothing has been published or the contract cannot be read.
 */
export async function lastRoundAt(): Promise<number | null> {
  const ratings = TESTNET.contracts["Mercury Ratings"];
  if (!ratings) return null;
  try {
    const latest = Number(await ask<bigint | number>(ratings, "latest"));
    return latest > 0 ? latest : null;
  } catch {
    // A ratings contract from before `latest` existed: fall back to the testnet pool's own record.
    try {
      const pool = TESTNET.contracts["Blend pool"];
      const usdc = TESTNET.contracts["Test USDC"];
      if (!pool || !usdc) return null;
      const r = await ask<{ timestamp: bigint | number } | undefined>(ratings, "get", [struct({ asset: addr(usdc), pool: addr(pool) })]);
      return r ? Number(r.timestamp) : null;
    } catch {
      return null;
    }
  }
}
