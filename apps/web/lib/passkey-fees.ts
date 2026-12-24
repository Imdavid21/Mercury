import { Keypair, Operation, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { TESTNET_PASSPHRASE, TESTNET_RPC } from "./testnet";

/**
 * Put a call the passkey has already authorized into a transaction, pay its fee from `secret`, and send it.
 * The fee account cannot change the call: the passkey's signature covers it.
 */
export async function payFees(secret: string, func: string, auth: string[]): Promise<string> {
  const kp = Keypair.fromSecret(secret);
  const server = new rpc.Server(TESTNET_RPC);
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
  const ready = await server.prepareTransaction(tx);
  ready.sign(kp);
  const sent = await server.sendTransaction(ready);
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") throw new Error("Stellar testnet did not accept the transaction. Try again in a moment.");
  // Wait here until it lands, so a slow ledger is not mistaken for a failed sign-up.
  const res = await server.pollTransaction(sent.hash, { attempts: 45, sleepStrategy: () => 1000 });
  if (res.status === rpc.Api.GetTransactionStatus.FAILED) throw new Error("The transaction failed on Stellar testnet. Nothing was moved.");
  return sent.hash;
}
