import { Keypair, Memo, Operation, TransactionBuilder, hash } from "@stellar/stellar-sdk";
import { freshServer } from "./fresh-rpc";
import { TESTNET_PASSPHRASE } from "./testnet";

/**
 * A new device knows the passkey and nothing else. The kit can check an account against the transaction that made
 * it, but has to be told which one that was. So at sign-up Mercury leaves a note on chain: a tiny payment to an
 * address worked out from the passkey's public id, with that transaction's hash as its memo. The note is a pointer
 * and proves nothing. The kit still checks the transaction, the account and the passkey's signature itself.
 */
const HORIZON = "https://horizon-testnet.stellar.org";
const mailbox = (credentialHex: string) => Keypair.fromRawEd25519Seed(hash(new TextEncoder().encode(`mercury:birth:${credentialHex}`))).publicKey();

export const toHex = (credentialId: string) =>
  Array.from(atob(credentialId.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");

export async function leaveBirthNote(secret: string, credentialId: string, txHash: string) {
  const kp = Keypair.fromSecret(secret);
  const server = await freshServer();
  const to = mailbox(toHex(credentialId));
  const tx = new TransactionBuilder(await server.getAccount(kp.publicKey()), { fee: "10000", networkPassphrase: TESTNET_PASSPHRASE })
    .addOperation(Operation.createAccount({ destination: to, startingBalance: "1" }))
    .addMemo(Memo.hash(txHash))
    .setTimeout(60)
    .build();
  tx.sign(kp);
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error("The account note was not accepted.");
  const r = await server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (r.status !== "SUCCESS") throw new Error("The account note did not land.");
}

const json = async (url: string) => {
  const r = await fetch(url, { headers: { accept: "application/json" } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("Stellar's testnet history did not answer. Try again in a moment.");
  return r.json();
};

/** The transaction that made the account behind a passkey, or null when no note was left. */
export async function readBirthNote(credentialHex: string): Promise<{ hash: string; ledger: number } | null> {
  const page = await json(`${HORIZON}/accounts/${mailbox(credentialHex)}/transactions?order=asc&limit=1`);
  const note = page?._embedded?.records?.[0];
  if (note?.memo_type !== "hash") return null;
  const id = Array.from(atob(note.memo), (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  const born = await json(`${HORIZON}/transactions/${id}`);
  return born?.successful ? { hash: id, ledger: born.ledger } : null;
}
