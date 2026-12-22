export const fmtUsd = (n: number) => {
  if (!Number.isFinite(n)) return "n/a";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
};

export const fmtPct = (n: number, digits = 2) => (Number.isFinite(n) ? `${(n * 100).toFixed(digits)}%` : "n/a");

export const fmtAgo = (unix: number) => {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - unix);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

export const shortId = (id: string) => (id.length > 12 ? `${id.slice(0, 5)}…${id.slice(-5)}` : id);

export const explorer = (id: string) => `https://stellar.expert/explorer/public/contract/${id}`;

/** Two-decimal amount for balances and positions: 1,234.50 */
export const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Token amounts onchain have 7 decimals. */
export const fromUnits7 = (v: bigint | number | undefined | null) => (v === undefined || v === null ? 0 : Number(v) / 1e7);
