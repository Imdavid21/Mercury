import "server-only";
import { Account, BASE_FEE, Contract, Networks, TransactionBuilder, rpc, scValToNative, type xdr } from "@stellar/stellar-sdk";

/** Simulation needs a source account but never checks it exists, so a fixed placeholder does. */
const PLACEHOLDER = "GANXGJV2RNOFMOSQ2DTI3RKDBAVERXUVFC27KW3RLVQCLB3RYNO3AAI4";

/** The contract answered and refused: a missing function, a trap, a bad argument. Retrying will not help. */
export class SimulationError extends Error {}

export async function viewOn<T = unknown>(rpcUrl: string, contract: string, fn: string, args: xdr.ScVal[] = []): Promise<T> {
  const s = new rpc.Server(rpcUrl);
  const tx = new TransactionBuilder(new Account(PLACEHOLDER, "0"), { fee: BASE_FEE, networkPassphrase: Networks.PUBLIC })
    .addOperation(new Contract(contract).call(fn, ...args))
    .setTimeout(60)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new SimulationError(`${fn}: ${sim.error.slice(0, 160)}`);
  return (sim.result ? scValToNative(sim.result.retval) : undefined) as T;
}
