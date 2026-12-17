export const METHODOLOGY_VERSION = "0.3";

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
}
