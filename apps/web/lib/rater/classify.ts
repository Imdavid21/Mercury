import type { AssetClass } from "./types";

/** Dollar stablecoins that hold a price of 1.00 and pay no yield through the price. */
const STABLE = new Set(["USDC", "PYUSD", "USDT", "USDT0", "USDE", "SUSDE", "USDGLO", "USDX", "MGUSD", "YLDS"]);
/** Stablecoins in another currency. Against USDC debt they carry that currency's exchange rate. */
const FX = new Set(["EURC", "AUDD", "MXNE", "BRLE", "ARST", "EUROB", "NGNC", "KES", "TRYB"]);
const MAJOR = new Set(["XLM", "BTC", "WBTC", "ETH", "WETH", "SOL"]);
const RWA = new Set([
  "USTRY", "USDY", "CETES", "TESOURO", "GILTS", "KTB", "BENJI", "IBENJI", "SAFO", "SWEEP", "JQQQ", "OUSG", "JTRSY", "DEJTRSY", "DEJAAA", "SPKCC",
  // Coinshift USD Private Credit, a NAV-based credit fund, and Avant's staked avUSD, a senior tranche token.
  "USPC", "IUSPC", "SAVUSD", "HINC",
]);
const GOVERNANCE = new Set(["BLND", "AQUA", "SHX", "VELO", "YBX"]);

export function classify(symbol: string): AssetClass {
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (STABLE.has(s)) return "stable";
  if (FX.has(s)) return "fx";
  if (MAJOR.has(s)) return "major";
  if (RWA.has(s)) return "rwa";
  if (GOVERNANCE.has(s)) return "governance";
  return "unknown";
}

export const CLASS_LABEL: Record<AssetClass, string> = {
  stable: "USD stablecoin",
  fx: "Non-USD stablecoin",
  major: "Major crypto",
  rwa: "Tokenized fund or bond",
  governance: "Governance token",
  unknown: "Unclassified",
};
