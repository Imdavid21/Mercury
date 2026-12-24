"use client";

import { freshServer, keepFresh } from "@/lib/fresh-rpc";
import type { Stage } from "@/components/progress";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { PASSKEY, TESTNET, TESTNET_PASSPHRASE, TESTNET_RPC } from "@/lib/testnet";

type Kind = "demo" | "passkey" | "wallet";
export interface Session {
  kind: Kind;
  address: string;
}

export const SESSION_LABEL: Record<Kind, string> = {
  demo: "Demo account",
  passkey: "Passkey account",
  wallet: "Stellar wallet",
};

interface WalletCtx {
  session: Session | null;
  busy: boolean;
  error: string | null;
  /** "blocked" when this browser cannot make passkeys at all. */
  passkeys: "unknown" | "ok" | "blocked";
  dialogOpen: boolean;
  openDialog: () => void;
  closeDialog: () => void;
  /** A testnet account kept in this browser. No wallet, no extension, no prompt. */
  startDemo: () => Promise<void>;
  createPasskey: () => Promise<void>;
  usePasskey: () => Promise<void>;
  /** Sign in with the passkey made in this browser, or make one when there is none. */
  continuePasskey: () => Promise<void>;
  useWallet: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Sign and submit one contract call as the signed-in account. Returns the transaction hash. */
  call: (contractId: string, method: string, args: Record<string, unknown>, onStage?: (s: Stage) => void) => Promise<string>;
  /** Read-only contract call. */
  read: <T>(contractId: string, method: string, args: Record<string, unknown>) => Promise<T>;
  /** Add 1,000 test USDC and 1,000 of each collateral token. Reports how many have landed, or null when they come together. */
  fund: (onLanded?: (landed: number | null) => void) => Promise<string>;
  /** Claim 1,000 of one test token from its own faucet. */
  claim: (token: string) => Promise<string>;
  /** Which drawing of the account's picture to show, and a way to draw another. */
  roll: number;
  reroll: () => void;
}

const Ctx = createContext<WalletCtx | null>(null);

export function useWallet() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useWallet outside WalletProvider");
  return c;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyKit = any;

const SESSION_KEY = "mercury:session";
/** Testnet secret of the demo account. It holds test tokens only and never leaves this browser. */
const DEMO_KEY = "mercury:demo-key";
/** Testnet secret of the account that pays network fees for a passkey account. It has no say over the account. */
const FEE_KEY = "mercury:fee-key";

/** Which drawing of the account picture this browser chose. */
const ROLL_KEY = "mercury:picture";
/** Set once this browser has made a passkey account. */
const HAS_PASSKEY = "mercury:has-passkey";

const store = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // storage can be unavailable; the value then lasts for this visit only
    }
  },
};

/** Testnet's faucet creates the account with 10,000 XLM. An account that already exists is fine. */
async function friendbot(address: string) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${address}`, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (res?.ok) return;
  const body = res ? await res.text().catch(() => "") : "";
  if (res && /already|exist/i.test(body)) return;
  throw new Error("Stellar testnet's faucet did not answer. Try again in a moment.");
}

/** The hash of a transaction that landed and worked. The SDK also hands back ones that landed and failed. */
function landed(sent: AnyKit): string {
  if (sent.getTransactionResponse?.status === "FAILED") throw new Error("The transaction failed on Stellar testnet. Nothing was moved.");
  return sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash ?? "";
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [passkeys, setPasskeys] = useState<"unknown" | "ok" | "blocked">("unknown");

  // Passkeys need WebAuthn. Everything else they need is paid for from this browser, so no relayer has to approve the site.
  useEffect(() => {
    // Known only in the browser, so it is set after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPasskeys(typeof window.PublicKeyCredential === "function" ? "ok" : "blocked");
  }, []);
  const demoKey = useRef<string | null>(null);
  const passkeyKit = useRef<AnyKit>(null);
  const sending = useRef<(() => void) | null>(null);
  const restoring = useRef<Promise<unknown> | null>(null);
  const clients = useRef(new Map<string, unknown>());

  /**
   * A passkey account needs someone to pay network fees. On mainnet that is a relayer. On testnet Mercury makes a
   * fee account in this browser and fills it from the faucet. It pays fees and nothing else: every action still
   * needs the passkey.
   */
  const feeSecret = useCallback(async (fundIt: boolean) => {
    const { Keypair } = await import("@stellar/stellar-sdk");
    let secret = store.get(FEE_KEY);
    if (!secret) {
      secret = Keypair.random().secret();
      store.set(FEE_KEY, secret);
      fundIt = true;
    }
    if (fundIt) await friendbot(Keypair.fromSecret(secret).publicKey());
    return secret;
  }, []);

  /**
   * The passkey kit. An account's address comes from its passkey and nothing else, so a passkey synced to another
   * device opens the same account there. The kit's shared deployer only signs that address into being. It never
   * pays: this browser's own fee account sources and pays for every transaction.
   */
  const loadPasskeyKit = useCallback(async () => {
    if (passkeyKit.current) return passkeyKit.current;
    const { SmartAccountKit, IndexedDBStorage } = await import("smart-account-kit");
    const kit = new SmartAccountKit({
      rpcUrl: TESTNET_RPC,
      networkPassphrase: TESTNET_PASSPHRASE,
      accountWasmHash: PASSKEY.accountWasmHash,
      webauthnVerifierAddress: PASSKEY.webauthnVerifierAddress,
      storage: new IndexedDBStorage(),
      indexerUrl: false,
      rpName: "Mercury",
      timeoutInSeconds: 60,
    });
    keepFresh((kit as AnyKit).rpc);
    // A device that has never seen the account is pointed at the transaction that made it by a note on chain. The
    // kit then checks that transaction, the contract and the passkey for itself.
    (kit as AnyKit).indexer = {
      lookupWalletCandidates: async (credentialHex: string) => {
        const { readBirthNote } = await import("@/lib/passkey-birth");
        const born = await readBirthNote(credentialHex);
        const bytes = Uint8Array.from(credentialHex.match(/../g) ?? [], (h) => parseInt(h, 16));
        const contractId = (kit as AnyKit).credentials.deps.deriveContractAddress(bytes);
        const candidates = born
          ? [{ contractId, birthWasmHash: PASSKEY.accountWasmHash, creationTransactionHash: born.hash, creationLedger: born.ledger, derivedAddress: true, collision: false }]
          : [];
        return { schema: 2, complete: true, indexedThroughLedger: Number.MAX_SAFE_INTEGER, candidates };
      },
      getContractDetails: async () => null,
    };
    (kit as AnyKit).relayer = {
      isConfigured: true,
      send: async (func: string, auth: string[]) => {
        // The passkey has signed by the time the kit asks for the call to be sent.
        sending.current?.();
        try {
          const { payFees } = await import("@/lib/passkey-fees");
          return { success: true, hash: await payFees(await feeSecret(false), func, auth) };
        } catch (e) {
          return { success: false, error: (e as Error).message };
        }
      },
      sendXdr: async () => ({ success: false, error: "Not used" }),
    };
    passkeyKit.current = kit;
    return passkeyKit.current;
  }, [feeSecret]);

  const loadWalletsKit = useCallback(async () => {
    const [{ StellarWalletsKit }, { defaultModules }] = await Promise.all([
      import("@creit.tech/stellar-wallets-kit/sdk"),
      import("@creit.tech/stellar-wallets-kit/modules/utils"),
    ]);
    StellarWalletsKit.init({ modules: defaultModules(), network: TESTNET_PASSPHRASE as Parameters<typeof StellarWalletsKit.init>[0]["network"] });
    return StellarWalletsKit;
  }, []);

  const remember = (s: Session | null) => {
    setSession(s);
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      // storage can be unavailable; the session then lasts for this visit only
    }
  };

  // Restore a previous session quietly.
  useEffect(() => {
    let saved: Session | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null");
    } catch {
      saved = null;
    }
    if (!saved) return;
    if (saved.kind === "demo") {
      demoKey.current = store.get(DEMO_KEY);
      // The key and the session are both read from storage, so they are restored together after hydration.
      if (demoKey.current) setSession(saved);
      return;
    }
    if (saved.kind === "wallet") {
      // localStorage exists only in the browser, so the session is restored after hydration, not during render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSession(saved);
      return;
    }
    // Silent restore from the kit's stored session: no passkey prompt. Signing waits for it (see call).
    restoring.current = loadPasskeyKit()
      .then((kit) => kit.connectWallet())
      .then((r: { contractId?: string } | null) => {
        if (r?.contractId) setSession({ kind: "passkey", address: r.contractId });
      })
      .catch(() => undefined);
  }, [loadPasskeyKit]);

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setDialogOpen(false);
    } catch (e) {
      const msg = (e as Error)?.message ?? String(e);
      setError(/abort|cancel|NotAllowed/i.test(msg) ? "Sign-in was cancelled." : msg);
    } finally {
      setBusy(false);
    }
  };

  const NO_WEBAUTHN = "This browser cannot make passkeys. Use the demo account or a Stellar wallet instead.";

  const startDemo = () =>
    guard(async () => {
      const { Keypair } = await import("@stellar/stellar-sdk");
      let secret = store.get(DEMO_KEY);
      if (!secret) {
        secret = Keypair.random().secret();
        store.set(DEMO_KEY, secret);
      }
      const kp = Keypair.fromSecret(secret);
      await friendbot(kp.publicKey());
      demoKey.current = secret;
      remember({ kind: "demo", address: kp.publicKey() });
    });

  const createPasskey = () =>
    guard(async () => {
      if (typeof window.PublicKeyCredential !== "function") throw new Error(NO_WEBAUTHN);
      // The fee account is filled first, so a passkey is never made for an account that cannot be deployed.
      await feeSecret(true);
      const kit = await loadPasskeyKit();
      const r = await kit.createWallet("Mercury", `Mercury account ${new Date().toISOString().slice(0, 10)}`, {
        autoSubmit: true,
      });
      // The address is only a prediction until the account contract is deployed. If the deployment did not
      // land, the person has no account yet, so do not sign them in to one.
      if (!r?.submitResult?.success || !kit.isConnected) {
        const why = r?.submitResult?.error ? ` (${String(r.submitResult.error).slice(0, 160)})` : "";
        throw new Error(`Your passkey was made, but the account could not be created on Stellar testnet${why}. Try again in a moment.`);
      }
      // Lets another device find this account. Without it the account still works here, so a failure is not fatal.
      const { leaveBirthNote } = await import("@/lib/passkey-birth");
      const note = async () => leaveBirthNote(await feeSecret(false), r.credentialId, r.submitResult.hash);
      await note().catch(note).catch((e: Error) => console.warn(`[mercury] ${e.message}`));
      store.set(HAS_PASSKEY, "1");
      remember({ kind: "passkey", address: r.contractId });
    });

  const continuePasskey = () => (store.get(HAS_PASSKEY) ? signInWithPasskey() : createPasskey());

  const signInWithPasskey = () =>
    guard(async () => {
      if (typeof window.PublicKeyCredential !== "function") throw new Error(NO_WEBAUTHN);
      const kit = await loadPasskeyKit();
      let r: { contractId?: string } | null = null;
      try {
        r = await kit.connectWallet({ prompt: true });
      } catch (e) {
        const id = /not found on-chain for credential ([\w-]+)/.exec((e as Error)?.message ?? "")?.[1];
        if (!id) throw e;
        // The passkey is real but its account never reached the chain. If this browser made it, finish the job.
        const pending = (await kit.credentials.getPending().catch(() => [])) as { credentialId: string }[];
        if (pending.some((c) => c.credentialId === id)) {
          await feeSecret(true);
          const d = await kit.credentials.deploy(id, { autoSubmit: true }).catch(() => null);
          if (d?.submitResult?.success) r = { contractId: d.contractId };
        }
        if (!r) {
          store.set(HAS_PASSKEY, "");
          throw new Error("That passkey is left over from a sign-up that never finished, so there is no account behind it. Create a new one with a passkey.");
        }
      }
      if (!r?.contractId) throw new Error("No Mercury account was found for that passkey. Create one instead.");
      store.set(HAS_PASSKEY, "1");
      remember({ kind: "passkey", address: r.contractId });
    });

  const useWalletFn = () =>
    guard(async () => {
      const kit = await loadWalletsKit();
      const { address } = await kit.authModal();
      // New testnet accounts need XLM for fees; the testnet faucet provides it. A wallet that is already funded carries on.
      await friendbot(address).catch(() => undefined);
      remember({ kind: "wallet", address });
    });

  const signOut = async () => {
    void import("@/lib/passkey-session").then((m) => m.endSession());
    if (session?.kind === "passkey" && passkeyKit.current) await passkeyKit.current.disconnect().catch(() => undefined);
    if (session?.kind === "wallet") {
      const kit = await loadWalletsKit().catch(() => null);
      await kit?.disconnect().catch(() => undefined);
    }
    remember(null);
    // Signing out forgets the mainnet wallet too. The event tells panels already on screen.
    store.set("mercury:mainnet", "");
    window.dispatchEvent(new Event("storage"));
  };

  const clientFor = useCallback(async (contractId: string, publicKey?: string) => {
    const key = `${contractId}:${publicKey ?? ""}`;
    if (clients.current.has(key)) return clients.current.get(key) as AnyKit;
    const { contract } = await import("@stellar/stellar-sdk");
    const client = await contract.Client.from({
      contractId,
      networkPassphrase: TESTNET_PASSPHRASE,
      rpcUrl: TESTNET_RPC,
      server: await freshServer(),
      publicKey,
    });
    clients.current.set(key, client);
    return client as AnyKit;
  }, []);

  const read = useCallback(
    async <T,>(contractId: string, method: string, args: Record<string, unknown>) => {
      const client = await clientFor(contractId);
      const tx = await client[method](args);
      return tx.result as T;
    },
    [clientFor],
  );

  /** Sign and submit one call with a testnet key kept in this browser. */
  const callWithKey = useCallback(
    async (secret: string, contractId: string, method: string, args: Record<string, unknown>, onStage?: (s: Stage) => void) => {
      onStage?.("check");
      const { Keypair, contract } = await import("@stellar/stellar-sdk");
      const kp = Keypair.fromSecret(secret);
      const client = await clientFor(contractId, kp.publicKey());
      const tx = await client[method](args);
      const signer = contract.basicNodeSigner(kp, TESTNET_PASSPHRASE);
      onStage?.("sign");
      const sent = await tx.signAndSend({
        signTransaction: async (...a: Parameters<typeof signer.signTransaction>) => {
          const out = await signer.signTransaction(...a);
          onStage?.("send");
          return out;
        },
      });
      return landed(sent);
    },
    [clientFor],
  );

  const call = useCallback(
    async (contractId: string, method: string, args: Record<string, unknown>, onStage?: (s: Stage) => void) => {
      if (!session) throw new Error("Sign in first.");
      if (session.kind === "demo") {
        const secret = demoKey.current ?? store.get(DEMO_KEY);
        if (!secret) {
          remember(null);
          throw new Error("The demo account is no longer in this browser. Start a new one.");
        }
        return callWithKey(secret, contractId, method, args, onStage);
      }
      onStage?.("check");
      if (session.kind === "passkey") {
        const kit = await loadPasskeyKit();
        // The first action can come before the silent restore at page load has finished, so wait for it.
        await restoring.current;
        // If the kit still is not on this account, try the stored session once more without a prompt.
        // Only when that session is really gone (expired after 7 days, or cleared) does signing ask for the passkey.
        if (!kit.isConnected || kit.contractId !== session.address) {
          await kit.connectWallet().catch(() => null);
        }
        if (!kit.isConnected || kit.contractId !== session.address) {
          const r = await kit.connectWallet({ prompt: true }).catch(() => null);
          if (r?.contractId !== session.address) {
            remember(null);
            throw new Error("Your passkey session ended. Sign in again.");
          }
        }
        const { Keypair } = await import("@stellar/stellar-sdk");
        // The fee account sources the transaction. The passkey authorizes the call inside it.
        const client = await clientFor(contractId, Keypair.fromSecret(await feeSecret(false)).publicKey());
        const sessions = await import("@/lib/passkey-session");
        let open = sessions.openSession(session.address);
        if (!open && !sessions.askEveryTime() && sessions.sessionGuard()) {
          // One approval now, and none for the rest of the hour. If it cannot be opened, the passkey signs as usual.
          onStage?.("sign");
          open = await sessions.startSession(kit, session.address).catch((e: Error) => {
            if (/abort|cancel|NotAllowed/i.test(`${e.name} ${e.message}`)) throw e;
            console.warn(`[mercury] no session: ${e.message}`);
            return null;
          });
          onStage?.("check");
        }
        const tx = await client[method](args);
        if (open) {
          try {
            return await sessions.sendWithSession(open, tx, await feeSecret(false), () => onStage?.("send"));
          } catch (e) {
            if (!sessions.sessionRefused(e)) throw e;
            console.warn(`[mercury] session refused ${method}: ${(e as Error).message.slice(0, 300)}`);
            sessions.endSession();
          }
        }
        onStage?.("sign");
        sending.current = () => onStage?.("send");
        const r = await kit.signAndSubmit(tx).finally(() => (sending.current = null));
        if (!r?.success) throw new Error(r?.error ?? "The transaction failed.");
        return r.hash as string;
      }
      const kit = await loadWalletsKit();
      const client = await clientFor(contractId, session.address);
      const tx = await client[method](args);
      onStage?.("sign");
      const sent = await tx.signAndSend({
        signTransaction: async (xdr: string) => {
          const { signedTxXdr } = await kit.signTransaction(xdr, {
            networkPassphrase: TESTNET_PASSPHRASE,
            address: session.address,
          });
          onStage?.("send");
          return { signedTxXdr, signerAddress: session.address };
        },
      });
      return landed(sent);
    },
    [session, callWithKey, clientFor, feeSecret, loadPasskeyKit, loadWalletsKit],
  );

  const fund = useCallback(
    async (onLanded?: (landed: number | null) => void) => {
      if (!session) throw new Error("Sign in first.");
      const me = session.address;
      const tokens: [string, string][] = [
        ["USDC", TESTNET.contracts["Test USDC"]],
        ...Object.entries(TESTNET.desk?.assets ?? {}).map(([symbol, id]) => [`t${symbol}`, id] as [string, string]),
      ].filter((t): t is [string, string] => !!t[1]);

      // A wallet or a passkey would have to approve one claim per token, so the server sends them when it can.
      if (session.kind !== "demo") {
        onLanded?.(null);
        const res = await fetch("/api/faucet", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ to: me }),
          signal: AbortSignal.timeout(240_000),
        }).catch(() => null);
        const body = res ? ((await res.json().catch(() => ({}))) as { hash?: string; error?: string }) : {};
        if (res?.ok && body.hash) {
          // Seeing it land here means the balances read next include it.
          await (await freshServer()).pollTransaction(body.hash, { attempts: 20, sleepStrategy: () => 1000 }).catch(() => undefined);
          return body.hash;
        }
        // 503 means this server has no faucet key (a local run). Anything else is a real answer.
        if (res && res.status !== 503) throw new Error(body.error ?? "Test funds could not be sent. Try again shortly.");
      }

      // Every test token has a public faucet: 1,000 per account per hour, claimed by the account itself.
      // A passkey account would be asked to approve each claim, so its fee account claims and passes the tokens on.
      const helper = session.kind === "passkey" ? await feeSecret(false) : null;
      const { Keypair } = await import("@stellar/stellar-sdk");
      const claimant = helper ? Keypair.fromSecret(helper).publicKey() : me;
      let last = "";
      let waited = 0;
      for (const [i, [, id]] of tokens.entries()) {
        const wait = Number(await read<bigint | number>(id, "faucet_wait", { who: claimant }).catch(() => 0));
        if (wait > 0) {
          waited = Math.max(waited, wait);
          continue;
        }
        onLanded?.(i);
        if (helper) {
          await callWithKey(helper, id, "faucet", { to: claimant });
          last = await callWithKey(helper, id, "transfer", { from: claimant, to: me, amount: 1_000n * 10_000_000n });
        } else last = await call(id, "faucet", { to: me });
      }
      if (!last) throw new Error(`Test funds can be claimed once an hour. Try again in ${Math.max(1, Math.ceil(waited / 60))} minutes.`);
      return last;
    },
    [session, call, callWithKey, feeSecret, read],
  );

  const claim = useCallback(
    async (token: string) => {
      if (!session) throw new Error("Sign in first.");
      const me = session.address;
      // As with test funds, a passkey is not asked: its fee account claims and passes the tokens on.
      const helper = session.kind === "passkey" ? await feeSecret(false) : null;
      if (!helper) return call(token, "faucet", { to: me });
      const { Keypair } = await import("@stellar/stellar-sdk");
      const from = Keypair.fromSecret(helper).publicKey();
      await callWithKey(helper, token, "faucet", { to: from });
      return callWithKey(helper, token, "transfer", { from, to: me, amount: 1_000n * 10_000_000n });
    },
    [session, call, callWithKey, feeSecret],
  );

  // The picture's seed offset, kept per browser. It is only a drawing, so nothing onchain depends on it.
  const [roll, setRoll] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRoll(Number(store.get(ROLL_KEY)) || 0);
  }, []);
  const reroll = useCallback(() => {
    const next = 1 + Math.floor(Math.random() * 1e6);
    store.set(ROLL_KEY, String(next));
    setRoll(next);
  }, []);

  const value = useMemo<WalletCtx>(
    () => ({
      session,
      busy,
      error,
      passkeys,
      dialogOpen,
      openDialog: () => {
        setError(null);
        setDialogOpen(true);
      },
      closeDialog: () => setDialogOpen(false),
      startDemo,
      createPasskey,
      usePasskey: signInWithPasskey,
      continuePasskey,
      useWallet: useWalletFn,
      signOut,
      call,
      read,
      fund,
      claim,
      roll,
      reroll,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session, busy, error, passkeys, dialogOpen, call, read, fund, claim, roll, reroll],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
