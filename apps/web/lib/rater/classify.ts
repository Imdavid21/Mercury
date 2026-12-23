import type { AssetClass } from "./types";

const STABLE = new Set(["USDC", "EURC", "PYUSD", "USDT", "USDT0", "USDE", "SUSDE", "USDGLO", "USDX", "AUDD", "MGUSD", "YLDS", "USDY"]);
const FX = new Set(["MXNE", "BRLE", "ARST", "EUROB", "NGNC", "KES", "TRYB"]);
const MAJOR = new Set(["XLM", "BTC", "WBTC", "ETH", "WETH", "SOL", "AQUA"]);
const RWA = new Set([
  "USTRY", "CETES", "TESOURO", "GILTS", "KTB", "BENJI", "IBENJI", "SAFO", "SWEEP", "JQQQ", "OUSG", "JTRSY", "DEJTRSY", "DEJAAA", "SPKCC",
  // Coinshift USD Private Credit, a NAV-based credit fund, and Avant's staked avUSD, a senior tranche token.
  "USPC", "IUSPC", "SAVUSD", "HINC",
]);
const GOVERNANCE = new Set(["BLND", "SHX", "VELO", "YBX"]);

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
