/** Test tokens on testnet that stand in for real tokenized assets, with the reference prices their mock feeds carry. */
export const DESK_ASSETS = [
  { symbol: "USDY", price: 1.1 },
  { symbol: "deJAAA", price: 1.05 },
  { symbol: "CETES", price: 0.064 },
] as const;

export const ONE14 = 100_000_000_000_000n;
export const price14 = (p: number) => BigInt(Math.round(p * 1e6)) * (ONE14 / 1_000_000n);
