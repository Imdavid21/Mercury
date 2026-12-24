import { Address, Keypair, xdr } from "@stellar/stellar-sdk";
import { freshServer } from "./fresh-rpc";
import { payFees } from "./passkey-fees";
import { PASSKEY, TESTNET, TESTNET_PASSPHRASE, deskAssets, deskId, poolId, sessionGuard, usdcId, vaultId, VAULTS } from "./testnet";

/**
 * Approve once, then no prompts for an hour.
 *
 * The passkey adds one rule to the account: this browser's temporary key may act for it until a given ledger. The
 * session guard contract holds that key to Mercury's own contracts and the test tokens they use, and refuses any
 * call that names somebody else's address. So the key can move money between the account and Mercury, and nowhere
 * else. The key stays in this browser. Ending a session deletes it, and the chain stops accepting it in any case
 * once the hour is over.
 */
const KEY = "mercury:passkey-session";
const ASK = "mercury:ask-every-time";
/** An hour of five second ledgers. */
const LEDGERS = 720;
/** Stop using a session a little early, so one never runs out between signing and landing. */
const MARGIN = 120_000;

export interface PasskeySession {
  account: string;
  secret: string;
  ruleId: number;
  guard: string;
  /** When to stop using it, by this browser's clock. The chain goes by ledgers. */
  endsAt: number;
}

export const sessionContracts = () => [deskId(), ...VAULTS.map((v) => vaultId(v.label)), poolId(), usdcId(), TESTNET.contracts["Test XLM"], ...Object.values(deskAssets())].filter((c, i, all) => !!c && all.indexOf(c) === i);

export { sessionGuard };

const storage = () => (typeof window === "undefined" ? null : window.localStorage);
const changed = () => window.dispatchEvent(new Event("mercury:passkey-session"));

/** The open session for this account, or null. One made for an earlier deployment does not count. */
export function openSession(account: string, now = Date.now()): PasskeySession | null {
  try {
    const s = JSON.parse(storage()?.getItem(KEY) ?? "null") as PasskeySession | null;
    return s && s.account === account && s.guard === sessionGuard() && s.endsAt > now ? s : null;
  } catch {
    return null;
  }
}

function keep(s: PasskeySession | null) {
  try {
    if (s) storage()?.setItem(KEY, JSON.stringify(s));
    else storage()?.removeItem(KEY);
  } catch {
    // storage can be unavailable; the passkey is then asked each time
  }
  changed();
}
export const endSession = () => keep(null);

export function askEveryTime() {
  try {
    return storage()?.getItem(ASK) === "1";
  } catch {
    return false;
  }
}
export function setAskEveryTime(on: boolean) {
  try {
    storage()?.setItem(ASK, on ? "1" : "");
  } catch {
    // nothing to remember it with
  }
  if (on) endSession();
  else changed();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyKit = any;

/** Ask the passkey once, and open a session with its answer. */
export async function startSession(kit: AnyKit, account: string): Promise<PasskeySession> {
  const guard = sessionGuard();
  if (!guard) throw new Error("This deployment has no session guard.");
  const { Ed25519Signer } = await import("smart-account-kit");
  const key = Keypair.random();
  const now = Date.now();
  const { sequence } = await (await freshServer()).getLatestLedger();
  const allowed = xdr.ScVal.scvVec(sessionContracts().map((c) => Address.fromString(c).toScVal()));
  const tx = await kit.rules.add({ tag: "Default" }, "Mercury session", [new Ed25519Signer(key, guard).signer], new Map([[guard, allowed]]), Number(sequence) + LEDGERS);
  const rule = typeof tx.result?.unwrap === "function" ? tx.result.unwrap() : tx.result;
  if (typeof rule?.id !== "number") throw new Error("The account did not say which rule it made.");
  const r = await kit.signAndSubmitAdmin(tx);
  if (!r?.success) throw new Error(r?.error ?? "The session could not be opened.");
  const s = { account, secret: key.secret(), ruleId: rule.id, guard, endsAt: now + LEDGERS * 5_000 - MARGIN };
  keep(s);
  return s;
}

/** How many calls one approval covers: the call itself and every one under it. */
export function countCalls(i: xdr.SorobanAuthorizedInvocation): number {
  return 1 + i.subInvocations.reduce((n, x) => n + countCalls(x), 0);
}

/** Sign one prepared call with the session's key and send it. Nobody is asked. */
export async function sendWithSession(s: PasskeySession, tx: AnyKit, feeSecret: string, onSigned?: () => void): Promise<string> {
  const { Ed25519Signer, KNOWN_AUTH_DIGEST_SCHEMES, signAuthEntryWithSigners } = await import("smart-account-kit");
  const { sequence } = await (await freshServer()).getLatestLedger();
  const signer = Ed25519Signer.fromSecret(s.secret, s.guard);
  const op = tx.built.operations[0];
  const entries: xdr.SorobanAuthorizationEntry[] = tx.simulationData.result.auth;
  const auth = await Promise.all(
    entries.map((e) =>
      signAuthEntryWithSigners(e.toXdr("base64"), [signer], {
        networkPassphrase: TESTNET_PASSPHRASE,
        authDigestScheme: KNOWN_AUTH_DIGEST_SCHEMES[PASSKEY.accountWasmHash],
        contextRuleIds: Array(countCalls(e.rootInvocation)).fill(s.ruleId),
        expiration: Number(sequence) + 60,
      }),
    ),
  );
  onSigned?.();
  return payFees(feeSecret, op.func.toXdr("base64"), auth);
}

/** True when the account turned the session's key away, as opposed to the call itself failing. */
export const sessionRefused = (e: unknown) => /Error\(Auth,/.test(String((e as Error)?.message ?? e));
