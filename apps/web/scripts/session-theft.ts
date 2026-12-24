/**
 * What a stolen session key can do. Reads { session, fee } as JSON from stdin, as a thief would have copied them out
 * of a browser, and tries to move the account's USDC with it. Used by e2e/passkey.spec.ts against testnet.
 */
import { readFileSync } from "node:fs";
import { Keypair, contract } from "@stellar/stellar-sdk";
import { sendWithSession } from "../lib/passkey-session";
import { TESTNET_PASSPHRASE, TESTNET_RPC, deskId, usdcId } from "../lib/testnet";

const { session, fee } = JSON.parse(readFileSync(0, "utf8"));

async function main() {
  const client = await contract.Client.from({ contractId: usdcId(), networkPassphrase: TESTNET_PASSPHRASE, rpcUrl: TESTNET_RPC, publicKey: Keypair.fromSecret(fee).publicKey() });
  const call = (client as unknown as Record<string, (a: object) => Promise<unknown>>).transfer;
  const send = async (to: string) => sendWithSession(session, await call({ from: session.account, to, amount: 1n }), fee);
  // The same key and the same token. Into Mercury works, so the refusal below is about who receives it.
  const hash = await send(deskId());
  const stranger = await send(Keypair.random().publicKey()).then(
    () => "sent",
    (e: Error) => (/Error\(Auth|Error\(Contract, #8\)/.test(e.message) ? "refused" : `failed for another reason: ${e.message.slice(0, 400)}`),
  );
  console.log(JSON.stringify({ hash, stranger }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
