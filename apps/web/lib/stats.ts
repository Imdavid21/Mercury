import raw from "./stats.testnet.json";
import { TESTNET } from "./testnet";

export type StatAction = "deposit" | "withdraw" | "post" | "take_back" | "borrow" | "repay" | "lend" | "claim";
/** A total, and how much of it came from accounts Mercury runs itself. */
export interface Share {
  total: number;
  simulated: number;
}
export interface HourStat {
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
  byHour: HourStat[];
  byVenue: { name: string; address: string; count: number; usd: number }[];
  latest: { hash: string; t: number; action: string; usd: number; account: string }[];
}

/** The last count, or null when nothing has been counted. `old` is true when the contracts were redeployed since. */
export function getStats(from: TestnetStats = raw as TestnetStats, deployedAt = TESTNET.deployedAt): { stats: TestnetStats; old: boolean } | null {
  if (!from.generatedAt || !from.transactions.total) return null;
  return { stats: from, old: from.deployedAt !== deployedAt };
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

const HOUR = 3_600_000;
const STEPS = [1, 2, 3, 6, 12, 24];

/** Hours with nothing in them count as zero, and long spans are grouped so there are never more than `max` columns. */
export function columns(byHour: HourStat[], max = 48): { step: number; cols: HourStat[] } {
  if (!byHour.length) return { step: 1, cols: [] };
  const first = Math.min(...byHour.map((h) => h.t));
  const last = Math.max(...byHour.map((h) => h.t));
  const count = (step: number) => Math.floor(last / (step * HOUR)) - Math.floor(first / (step * HOUR)) + 1;
  const step = STEPS.find((s) => count(s) <= max) ?? Math.ceil((last - first) / HOUR / (max - 1) / 24) * 24;
  const width = step * HOUR;
  const start = Math.floor(first / width);
  const cols = Array.from({ length: count(step) }, (_, i) => ({ t: (start + i) * width, count: 0, usd: 0 }));
  for (const h of byHour) {
    const c = cols[Math.floor(h.t / width) - start];
    c.count += h.count;
    c.usd += h.usd;
  }
  return { step, cols };
}

/** The top of an axis: the next round number, always even so its middle is whole. */
export function axisTop(value: number) {
  if (value <= 2) return 2;
  const unit = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 4, 6, 8, 10].find((k) => k * unit >= value) ?? 10) * unit;
}
