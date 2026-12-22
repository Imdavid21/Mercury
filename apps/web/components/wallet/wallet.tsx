"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { PASSKEY, TESTNET_PASSPHRASE, TESTNET_RPC } from "@/lib/testnet";

type Kind = "passkey" | "wallet";
export interface Session {
  kind: Kind;
  address: string;
}

interface WalletCtx {
  session: Session | null;
  busy: boolean;
  error: string | null;
  /**
   * Whether passkey accounts can be made from this site. They need the Stellar relayer, which pays their fees and
   * only answers browsers on sites it has approved. "blocked" means it does not answer this one.
   */
  passkeys: "unknown" | "ok" | "blocked";
  dialogOpen: boolean;
  openDialog: () => void;
  closeDialog: () => void;
  createPasskey: () => Promise<void>;
  usePasskey: () => Promise<void>;
  useWallet: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Sign and submit one contract call as the signed-in account. Returns the transaction hash. */
  call: (contractId: string, method: string, args: Record<string, unknown>) => Promise<string>;
  /** Read-only contract call. */
  read: <T>(contractId: string, method: string, args: Record<string, unknown>) => Promise<T>;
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

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [passkeys, setPasskeys] = useState<"unknown" | "ok" | "blocked">("unknown");
  const probing = useRef<Promise<"ok" | "blocked"> | null>(null);

  /** One request to the relayer per visit: any answer means it accepts this site, a network or CORS failure means it does not. */
  const probePasskeys = useCallback(() => {
    probing.current ??= fetch(PASSKEY.relayerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Client-Name": "smart-account-kit", "X-Client-Version": "probe" },
      body: "{}",
      signal: AbortSignal.timeout(8000),
    })
      .then(() => "ok" as const)
      .catch(() => "blocked" as const)
      .then((r) => {
        setPasskeys(r);
        return r;
      });
    return probing.current;
  }, []);

  // Ask once, shortly after the page settles, so the sign-in dialog already knows what to offer when it opens.
  useEffect(() => {
    const t = window.setTimeout(() => void probePasskeys(), 1200);
    return () => window.clearTimeout(t);
  }, [probePasskeys]);
  const passkeyKit = useRef<AnyKit>(null);
  const restoring = useRef<Promise<unknown> | null>(null);
  const clients = useRef(new Map<string, unknown>());

  const loadPasskeyKit = useCallback(async () => {
    if (passkeyKit.current) return passkeyKit.current;
    const { SmartAccountKit, IndexedDBStorage } = await import("smart-account-kit");
    passkeyKit.current = new SmartAccountKit({
      rpcUrl: TESTNET_RPC,
      networkPassphrase: TESTNET_PASSPHRASE,
      accountWasmHash: PASSKEY.accountWasmHash,
      webauthnVerifierAddress: PASSKEY.webauthnVerifierAddress,
      relayerUrl: PASSKEY.relayerUrl,
      storage: new IndexedDBStorage(),
      rpName: "Mercury",
      timeoutInSeconds: 60,
    });
    return passkeyKit.current;
  }, []);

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

  const PASSKEYS_OFF = "Passkey accounts are not available on this site yet. Use a Stellar wallet instead.";

  const createPasskey = () =>
    guard(async () => {
      // Check first, so a passkey is never made on the device for an account that cannot be created.
      if ((await probePasskeys()) === "blocked") throw new Error(PASSKEYS_OFF);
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
      remember({ kind: "passkey", address: r.contractId });
    });

  const usePasskey = () =>
    guard(async () => {
      if ((await probePasskeys()) === "blocked") throw new Error(PASSKEYS_OFF);
      const kit = await loadPasskeyKit();
      const r = await kit.connectWallet({ prompt: true });
      if (!r?.contractId) throw new Error("No Mercury account was found for that passkey. Create one instead.");
      remember({ kind: "passkey", address: r.contractId });
    });

  const useWalletFn = () =>
    guard(async () => {
      const kit = await loadWalletsKit();
      const { address } = await kit.authModal();
      // New testnet accounts need XLM for fees; the testnet faucet provides it.
      const res = await fetch(`https://friendbot.stellar.org/?addr=${address}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
      void res;
      remember({ kind: "wallet", address });
    });

  const signOut = async () => {
    if (session?.kind === "passkey" && passkeyKit.current) await passkeyKit.current.disconnect().catch(() => undefined);
    if (session?.kind === "wallet") {
      const kit = await loadWalletsKit().catch(() => null);
      await kit?.disconnect().catch(() => undefined);
    }
    remember(null);
  };

  const clientFor = useCallback(async (contractId: string, publicKey?: string) => {
    const key = `${contractId}:${publicKey ?? ""}`;
    if (clients.current.has(key)) return clients.current.get(key) as AnyKit;
    const { contract } = await import("@stellar/stellar-sdk");
    const client = await contract.Client.from({
      contractId,
      networkPassphrase: TESTNET_PASSPHRASE,
      rpcUrl: TESTNET_RPC,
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

  const call = useCallback(
    async (contractId: string, method: string, args: Record<string, unknown>) => {
      if (!session) throw new Error("Sign in first.");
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
        const client = await clientFor(contractId, kit.deployerPublicKey);
        const tx = await client[method](args);
        const r = await kit.signAndSubmit(tx);
        if (!r?.success) throw new Error(r?.error ?? "The transaction failed.");
        return r.hash as string;
      }
      const kit = await loadWalletsKit();
      const client = await clientFor(contractId, session.address);
      const tx = await client[method](args);
      const sent = await tx.signAndSend({
        signTransaction: async (xdr: string) => {
          const { signedTxXdr } = await kit.signTransaction(xdr, {
            networkPassphrase: TESTNET_PASSPHRASE,
            address: session.address,
          });
          return { signedTxXdr, signerAddress: session.address };
        },
      });
      return (sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash ?? "") as string;
    },
    [session, clientFor, loadPasskeyKit, loadWalletsKit],
  );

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
        void probePasskeys();
      },
      closeDialog: () => setDialogOpen(false),
      createPasskey,
      usePasskey,
      useWallet: useWalletFn,
      signOut,
      call,
      read,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session, busy, error, passkeys, dialogOpen, call, read],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
