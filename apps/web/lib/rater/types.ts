export const METHODOLOGY_VERSION = "0.4";

export const GRADES = ["D", "CCC", "B", "BB", "BBB", "A", "AA", "AAA"] as const;
export type Grade = (typeof GRADES)[number];

export type AssetClass = "stable" | "fx" | "major" | "rwa" | "governance" | "unknown";

export type FactorKey =
  | "oracle"
  | "collateral"
  | "backstop"
  | "liquidity"
  | "security"
  | "scale";

/** Everything the score is computed from. Hashed and published with the grade. */
export interface MarketInputs {
  pool: string;
  poolName: string;
  protocol: string;
  /** Which Stellar network the market lives on. */
  network?: "mainnet" | "testnet";
  asset: string;
  assetSymbol: string;
  /** Blend pool status: 0/1 active, 2/3 on ice, 4/5 frozen, 6 setup. */
  status: number;
  admin: string;
  oracle: string;
  /** Unix seconds when the inputs were read. */
  readAt: number;
  market: {
    suppliedUsd: number;
    borrowedUsd: number;
    supplied: number;
    borrowed: number;
    utilization: number;
    maxUtilization: number;
    supplyApy: number;
    borrowApy: number;
  };
  pool_totals: {
    suppliedUsd: number;
    borrowedUsd: number;
  };
  backstop: {
    valueUsd: number;
    q4wShare: number;
  };
  /** False for protocols with no first-loss backstop at all. */
  hasBackstop?: boolean;
  /** False when the protocol has a backstop that Mercury cannot read yet. */
  backstopRead?: boolean;
  /** False when Mercury cannot yet read this protocol's oracle and collateral. */
  fullData?: boolean;
  /** Borrowing switched off for this market: lenders carry no borrower credit risk. */
  supplyOnly?: boolean;
  /** What the pool's oracle contract is, read from chain. */
  oracleInfo?: OracleInfo;
  /** Who holds the admin role, read from chain. */
  control?: Control;
  /** False when the protocol's own documentation does not list this market as official. */
  official?: boolean;
  collateral: CollateralInput[];
}

export interface CollateralInput {
  asset: string;
  symbol: string;
  cls: AssetClass;
  cFactor: number;
  suppliedUsd: number;
  /** Seconds since the pool oracle last priced this asset. Null if unpriced. */
  priceAge: number | null;
  /** Where the pool's oracle takes this asset's price from, read from the oracle contract. */
  priceSource?: PriceSource;
  /** Classic asset behind the token, as CODE:ISSUER. Absent for contract-only tokens. */
  classic?: string;
  /** USD traded per day on the Stellar DEX against USDC and XLM, averaged over 7 days. Null when unread. */
  dexVolumeUsd?: number | null;
}

/** How a price reaches the pool. "dex" is the kind the thin-market rule checks. */
export type PriceSourceKind = "exchanges" | "median" | "fx" | "dex" | "fixed" | "test" | "unknown";

export interface PriceSource {
  kind: PriceSourceKind;
  /** Plain name of the feed, such as "Reflector, Stellar DEX feed". */
  label: string;
  /** Feed contract, when there is one. */
  feed?: string;
  /** Largest move between two readings the oracle accepts, in percent. 0 means no check. */
  maxDev?: number;
}

export interface OracleInfo {
  kind: "blend-aggregator" | "templar-proxy" | "feed" | "test" | "unknown";
  label: string;
  /** Oldest price the oracle will hand to the pool, in seconds. */
  maxAge?: number;
  /** Fewest independent sources behind any price, where the oracle states it. */
  minSources?: number;
}

/** Who can change the pool, resolved from the admin address down to keys. */
export interface Control {
  kind: "locked" | "single" | "multisig" | "dao" | "contract" | "unknown";
  /** One line a reader can act on, such as "4 of 7 multisig". */
  label: string;
  detail?: string;
  threshold?: number;
  signers?: number;
  /** Delay between a decision and its execution, in seconds. */
  timelock?: number;
}

export type CheckStatus = "pass" | "partial" | "fail" | "unknown";

/** One line of the SDF security standards check for a market. */
export interface StandardCheck {
  key: "buffer" | "oracle" | "stress" | "concentration" | "roles" | "audits" | "incidents";
  title: string;
  status: CheckStatus;
  evidence: string;
}

export interface FactorResult {
  key: FactorKey;
  name: string;
  weight: number;
  /** 0 to 100, or null when v0.1 does not measure it. */
  score: number | null;
  measured: boolean;
  lines: { label: string; value: string }[];
  note: string;
}

export interface Cap {
  grade: Grade;
  reason: string;
  /** What would lift the cap, in one sentence a pool operator can act on. */
  fix?: string;
}

export interface MarketRating {
  /** Carried over from the last good read because its reader failed this round. */
  stale?: true;
  id: string;
  inputs: MarketInputs;
  factors: FactorResult[];
  caps: Cap[];
  rawScore: number;
  score: number;
  grade: Grade;
  gradeIndex: number;
  methodology: string;
  inputsHash: string;
  /** How the market measures up to SDF's DeFi security standards. Derived from the inputs. */
  standards?: StandardCheck[];
  /** Largest sudden fall in volatile collateral the first-loss capital absorbs, 0 to 1. Null when not applicable. */
  stress?: Stress | null;
}

export interface Stress {
  /** Fall in non-stable collateral at which worst-case losses equal the backstop. 1 means it never does. */
  breakEven: number;
  /** Worst-case loss at a 50% fall, USD. */
  lossAtHalf: number;
  /** USD of first-loss capital counted. */
  buffer: number;
}
