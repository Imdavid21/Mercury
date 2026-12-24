/** What happened on Mercury's testnet contracts, added up from the events those contracts emit. */

export const ACTIONS = ["deposit", "withdraw", "post", "take_back", "borrow", "repay", "lend", "claim"] as const;
export type Action = (typeof ACTIONS)[number];
export type Venue = "vault" | "desk" | "pool" | "token";

export interface Stats {
  generatedAt: number;
  deployedAt: string;
  fromLedger: number;
  toLedger: number;
  accounts: { total: number; simulated: number };
  /** Transactions, each counted once however many things it did. */
  transactions: { total: number; simulated: number };
  /** Every amount moved, added up. Faucet claims are left out. */
  volumeUsd: { total: number; simulated: number };
  byAction: { action: Action; count: number; usd: number }[];
  /** Minutes with nothing in them are left out. */
  byMinute: { t: number; count: number; usd: number }[];
  byVenue: { name: string; address: string; count: number; usd: number }[];
  latest: { hash: string; t: number; action: string; usd: number; account: string }[];
}

const NAMES: Record<Venue, Record<string, Action>> = {
  vault: { deposit: "deposit", withdraw: "withdraw" },
  // Someone who pays down another account's loan is repaying it, whatever they receive for it.
  desk: { lend: "lend", redeem: "withdraw", post: "post", unpost: "take_back", borrow: "borrow", repay: "repay", liquidate: "repay" },
  pool: { supply: "lend", withdraw: "withdraw", supply_collateral: "post", withdraw_collateral: "take_back", borrow: "borrow", repay: "repay" },
  token: { claim: "claim" },
};

export interface Read {
  action: Action;
  account: string;
  /** The token that moved. Null means the venue's own USDC. */
  asset: string | null;
  /** Units with 7 decimals. */
  units: bigint;
}

/** One contract event as an action, or null when it is not something an account did. */
export function readEvent(venue: Venue, topics: unknown[], value: unknown): Read | null {
  const name = String(topics[0]);
  const action = Object.hasOwn(NAMES[venue], name) ? NAMES[venue][name] : undefined;
  if (!action) return null;
  // Blend names the asset first and the account second. Everything else names the account first.
  const account = venue === "pool" ? topics[2] : topics[1];
  const asset = venue === "pool" ? topics[1] : name === "post" || name === "unpost" ? topics[2] : null;
  // Some events carry (amount, shares). The amount always comes first.
  const units = Array.isArray(value) ? value[0] : value;
  if (typeof account !== "string" || typeof units !== "bigint" || units < 0n) return null;
  if (asset !== null && typeof asset !== "string") return null;
  return { action, account, asset, units };
}

export interface Done {
  /** The event's id, which sorts in chain order. */
  id: string;
  hash: string;
  t: number;
  venue: string;
  action: Action;
  account: string;
  usd: number;
}

const MINUTE = 60_000;
const cents = (n: number) => Math.round(n * 100) / 100;

export function addUp(
  done: Done[],
  simulated: ReadonlySet<string>,
  venues: { name: string; address: string }[],
  meta: Pick<Stats, "generatedAt" | "deployedAt" | "fromLedger" | "toLedger">,
): Stats {
  const usd = (rows: Done[]) => cents(rows.reduce((n, r) => n + (r.action === "claim" ? 0 : r.usd), 0));
  const txs = (rows: Done[]) => new Set(rows.map((r) => r.hash)).size;
  const people = (rows: Done[]) => new Set(rows.map((r) => r.account)).size;
  const made = done.filter((d) => simulated.has(d.account));
  const minutes = Map.groupBy(done, (d) => Math.floor(d.t / MINUTE) * MINUTE);
  return {
    ...meta,
    accounts: { total: people(done), simulated: people(made) },
    transactions: { total: txs(done), simulated: txs(made) },
    volumeUsd: { total: usd(done), simulated: usd(made) },
    byAction: ACTIONS.map((action) => {
      const rows = done.filter((d) => d.action === action);
      return { action, count: rows.length, usd: usd(rows) };
    }),
    byMinute: [...minutes].sort(([a], [b]) => a - b).map(([t, rows]) => ({ t, count: txs(rows), usd: usd(rows) })),
    byVenue: venues.map(({ name, address }) => {
      const rows = done.filter((d) => d.venue === address);
      return { name, address, count: rows.length, usd: usd(rows) };
    }),
    latest: [...done]
      .sort((a, b) => b.t - a.t || (a.id < b.id ? 1 : -1))
      .slice(0, 20)
      .map((d) => ({ hash: d.hash, t: d.t, action: d.action, usd: d.action === "claim" ? 0 : cents(d.usd), account: d.account })),
  };
}
