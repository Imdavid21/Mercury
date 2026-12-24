import { Keypair, Operation, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { freshServer } from "./fresh-rpc";
import { TESTNET_PASSPHRASE } from "./testnet";

const FAILED = "The transaction failed on Stellar testnet. Nothing was moved.";

/**
 * Put a call the passkey has already authorized into a transaction, pay its fee from `secret`, and send it.
 * The fee account cannot change the call: the passkey's signature covers it. A failed transaction does not use the
 * signature up, so one that fails is simulated afresh and sent once more without asking the person again.
 */
export async function payFees(secret: string, func: string, auth: string[]): Promise<string> {
  try {
    return await send(secret, func, auth);
  } catch (e) {
    if ((e as Error).message !== FAILED) throw e;
    return send(secret, func, auth);
  }
}

async function send(secret: string, func: string, auth: string[]): Promise<string> {
  const kp = Keypair.fromSecret(secret);
  const server = await freshServer();
  const account = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: "1000000", networkPassphrase: TESTNET_PASSPHRASE })
    .addOperation(
      Operation.invokeHostFunction({
        func: xdr.HostFunction.fromXDR(func, "base64"),
        auth: auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64")),
      }),
    )
    .setTimeout(120)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  // Headroom: the ledger moves on between simulating and landing, and interest makes the work a little different.
  const r = sim.transactionData.build().resources;
  sim.transactionData.setResources(Math.ceil(Number(r.instructions) * 1.25), Math.ceil(Number(r.diskReadBytes) * 1.1), Math.ceil(Number(r.writeBytes) * 1.1));
  sim.transactionData.setResourceFee(Math.ceil(Number(sim.minResourceFee) * 1.4));
  sim.minResourceFee = String(Math.ceil(Number(sim.minResourceFee) * 1.4));
  const ready = rpc.assembleTransaction(tx, sim).build();
  ready.sign(kp);
  const sent = await server.sendTransaction(ready);
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") throw new Error("Stellar testnet did not accept the transaction. Try again in a moment.");
  // Wait here until it lands, so a slow ledger is not mistaken for a failed sign-up.
  const res = await server.pollTransaction(sent.hash, { attempts: 45, sleepStrategy: () => 1000 });
  if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
    console.warn(`[mercury] ${sent.hash} failed: ${res.resultXdr.toXdr("base64")}`);
    throw new Error(FAILED);
  }
  return sent.hash;
}
