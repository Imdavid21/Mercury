import deployments from "./deployments.testnet.json";

type Deployments = {
  deployed: boolean;
  deployedAt?: string;
  keeper?: string | null;
  contracts: Record<string, string>;
  transactions: { label: string; hash: string }[];
  accounts?: Record<string, string>;
  desk?: { assets: Record<string, string> } | null;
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
export const deskAssets = () => TESTNET.desk?.assets ?? {};

export const txUrl = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const contractUrl = (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`;

/** OpenZeppelin smart account values Stellar publishes for testnet, used by passkey sign-in. */
export const PASSKEY = {
  accountWasmHash: "1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a",
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  relayerUrl: "https://smart-account-relayer-proxy.sdf-ecosystem.workers.dev",
};
