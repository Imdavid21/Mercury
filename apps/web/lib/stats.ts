import raw from "./stats.testnet.json";
import { TESTNET } from "./testnet";

export type StatAction = "deposit" | "withdraw" | "post" | "take_back" | "borrow" | "repay" | "lend" | "claim";
/** A total, and how much of it came from accounts Mercury runs itself. */
export interface Share {
  total: number;
  simulated: number;
}
export interface Slot {
  t: number;
  count: number;
  usd: number;
}

/** Use of the testnet contracts, counted from their events and committed as lib/stats.testnet.json. Times are in ms. */
export interface TestnetStats {
  generatedAt: number;
  /** The deployment these events belong to, as in deployments.testnet.json. */
  deployedAt: string;
  fromLedger: number;
  toLedger: number;
  accounts: Share;
  transactions: Share;
  volumeUsd: Share;
  byAction: { action: StatAction; count: number; usd: number }[];
  /** Transactions in each minute that had any. */
  byMinute: Slot[];
  byVenue: { name: string; address: string; count: number; usd: number }[];
  latest: { hash: string; t: number; action: string; usd: number; account: string }[];
}

/** The last count, or null when nothing has been counted. `old` is true when the contracts were redeployed since. */
export function getStats(from: TestnetStats = raw as TestnetStats, deployedAt = TESTNET.deployedAt): { stats: TestnetStats; old: boolean } | null {
  if (!from.generatedAt || !from.transactions.total) return null;
  return { stats: from, old: from.deployedAt !== deployedAt };
}

const LATEST = "https://raw.githubusercontent.com/Imdavid21/Mercury/stats/stats.testnet.json";

/** The newest count of these contracts. The bots' workflow writes one every few minutes; the committed file stands in. */
export async function latestStats() {
  if (process.env.MERCURY_OFFLINE) return getStats();
  const live = await fetch(LATEST, { next: { revalidate: 60 }, signal: AbortSignal.timeout(6_000) })
    .then((r) => (r.ok ? (r.json() as Promise<TestnetStats>) : null))
    .catch(() => null);
  return newer(live, raw as TestnetStats);
}

/** A count of the contracts in use now beats one of older contracts. After that, the later one wins. */
export function newer(live: TestnetStats | null, kept: TestnetStats, deployedAt = TESTNET.deployedAt) {
  const rank = (s: TestnetStats) => (s.deployedAt === deployedAt ? 1e15 : 0) + s.generatedAt;
  const ok = live && Array.isArray(live.byMinute) && Array.isArray(live.latest) && live.transactions?.total > 0;
  return getStats(ok && rank(live) > rank(kept) ? live : kept, deployedAt);
}

const ACTION: Record<StatAction, string> = {
  deposit: "Deposit in a vault",
  withdraw: "Withdraw",
  post: "Add collateral",
  take_back: "Take back collateral",
  borrow: "Borrow",
  repay: "Repay",
  lend: "Lend",
  claim: "Claim test tokens",
};
export const actionName = (a: string) => ACTION[a as StatAction] ?? a.replace(/_/g, " ");

const MINUTE = 60_000;
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440];

/** `step` is in minutes. */
export interface Span {
  step: number;
  cols: Slot[];
}

/** Minutes with nothing in them count as zero, and long spans are grouped so there are never more than `max` columns. */
export function columns(rows: Slot[], max = 60): Span {
  if (!rows.length) return { step: 1, cols: [] };
  const first = rows.reduce((t, r) => Math.min(t, r.t), Infinity);
  const last = rows.reduce((t, r) => Math.max(t, r.t), 0);
  const count = (step: number) => Math.floor(last / (step * MINUTE)) - Math.floor(first / (step * MINUTE)) + 1;
  const step = STEPS.find((s) => count(s) <= max) ?? Math.ceil((last - first) / MINUTE / (max - 1) / 1440) * 1440;
  const width = step * MINUTE;
  const start = Math.floor(first / width);
  const cols = Array.from({ length: count(step) }, (_, i) => ({ t: (start + i) * width, count: 0, usd: 0 }));
  for (const r of rows) {
    const c = cols[Math.floor(r.t / width) - start];
    c.count += r.count;
    c.usd += r.usd;
  }
  return { step, cols };
}

/** The hour up to the count, a minute at a time. Quiet minutes at either end stay on the chart. */
export function lastHour(rows: Slot[], until: number): Span {
  const to = Math.floor(until / MINUTE) * MINUTE;
  const from = to - 59 * MINUTE;
  const inside = rows.filter((r) => r.t >= from && r.t <= to);
  if (!inside.length) return { step: 1, cols: [] };
  return columns([{ t: from, count: 0, usd: 0 }, ...inside, { t: to, count: 0, usd: 0 }]);
}

/** The busiest hour, a minute at a time. */
export function busiestHour(rows: Slot[]): Span {
  const sorted = [...rows].sort((a, b) => a.t - b.t);
  let best = 0;
  let from = 0;
  let sum = 0;
  let lo = 0;
  for (const r of sorted) {
    sum += r.count;
    while (sorted[lo].t <= r.t - 60 * MINUTE) sum -= sorted[lo++].count;
    if (sum > best) [best, from] = [sum, sorted[lo].t];
  }
  return columns(sorted.filter((r) => r.t >= from && r.t < from + 60 * MINUTE));
}

/** The top of an axis: the next round number, always even so its middle is whole. */
export function axisTop(value: number) {
  if (value <= 2) return 2;
  const unit = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 4, 6, 8, 10].find((k) => k * unit >= value) ?? 10) * unit;
}
