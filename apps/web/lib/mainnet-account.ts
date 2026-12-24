"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useWallet } from "@/components/wallet/wallet";

/**
 * The Stellar wallet used for real USDC. Someone signed in with a wallet already has one, so it is used as is.
 * Passkey and demo accounts exist on testnet only, so they connect a wallet once and it is remembered here.
 */
export const WHY_WALLET =
  "Passkey and demo accounts live on testnet, so they cannot hold real USDC. Opening one on mainnet costs real XLM that Mercury would have to pay from a key on its server, and Mercury keeps no such key. Connect a Stellar wallet once and it is remembered.";
const KEY = "mercury:mainnet";
const PUBLIC = "Public Global Stellar Network ; September 2015";
const listeners = new Set<() => void>();
let memory: string | null = null;

const get = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return memory;
  }
};
const put = (a: string | null) => {
  memory = a;
  try {
    if (a) localStorage.setItem(KEY, a);
    else localStorage.removeItem(KEY);
  } catch {
    // kept in memory for this visit
  }
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
};

export async function mainnetKit() {
  const [{ StellarWalletsKit }, { defaultModules }] = await Promise.all([import("@creit.tech/stellar-wallets-kit/sdk"), import("@creit.tech/stellar-wallets-kit/modules/utils")]);
  StellarWalletsKit.init({ modules: defaultModules(), network: PUBLIC as Parameters<typeof StellarWalletsKit.init>[0]["network"] });
  return StellarWalletsKit;
}

export function useMainnetAccount() {
  const { session } = useWallet();
  const picked = useSyncExternalStore(subscribe, get, () => null);
  const account = picked || (session?.kind === "wallet" ? session.address : null);
  const connect = useCallback(async () => {
    const { address } = await (await mainnetKit()).authModal();
    put(address);
    return address;
  }, []);
  /** True when the person is signed in with an account that cannot exist on mainnet. */
  const testnetOnly = session?.kind === "passkey" || session?.kind === "demo";
  return { account, connect, forget: () => put(null), testnetOnly };
}
