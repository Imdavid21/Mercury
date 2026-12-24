import deployments from "./deployments.testnet.json";

type Deployments = {
  deployed: boolean;
  deployedAt?: string;
  keeper?: string | null;
  contracts: Record<string, string>;
  transactions: { label: string; hash: string }[];
  accounts?: Record<string, string>;
  desk?: { assets: Record<string, string> } | null;
  /** Settings of this deployment, in seconds. */
  params?: { upgradeDelay: number; vaultMaxRatingAge: number; deskMaxRatingAge: number };
  /** SHA-256 of each deployed WASM. */
  wasm?: Record<string, string>;
  source?: string;
};

export const TESTNET = deployments as Deployments;
export const TESTNET_RPC = "https://soroban-testnet.stellar.org";
export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";

export const VAULTS = [
  { key: "prime", label: "Prime vault", name: "Prime", floor: "A" },
  { key: "core", label: "Core vault", name: "Core", floor: "BBB" },
  { key: "yield", label: "Yield vault", name: "Yield", floor: "BB" },
] as const;

export const vaultId = (label: string) => TESTNET.contracts[label];
export const usdcId = () => TESTNET.contracts["Test USDC"];
export const poolId = () => TESTNET.contracts["Blend pool"];
export const deskId = () => TESTNET.contracts["Collateral desk"];
/** Holds a passkey account's temporary key to Mercury's own contracts. Absent from deployments made before it. */
export const sessionGuard = (): string | undefined => TESTNET.contracts["Session guard"];
export const deskAssets = () => TESTNET.desk?.assets ?? {};
/** Tokens "Get test funds" hands out, in the order they land. */
export const fundSymbols = () => ["USDC", ...Object.keys(deskAssets())];

export const txUrl = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const contractUrl = (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`;

/**
 * OpenZeppelin smart account (stellar-accounts v0.8.0) and its WebAuthn verifier on testnet, as published with
 * smart-account-kit. v0.8.0 is the build that carries the fix for GHSA-jpg9-m7w4-c7wc.
 */
export const PASSKEY = {
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
};
