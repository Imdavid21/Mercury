import "server-only";
import { unstable_cache } from "next/cache";
import { rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { GRADES, type Grade } from "@/lib/rater/types";
import { TESTNET, TESTNET_RPC } from "@/lib/testnet";

/**
 * Grade history read back from the Mercury Ratings contract. Every publish emits ("rating", pool, asset) with
 * (grade, score, version), so the chain itself is the record. Soroban RPC keeps about a week of events.
 */

export interface Point {
  at: number; // unix seconds
  grade: Grade;
  score: number;
}

export interface Action {
  pool: string;
  at: number;
  kind: "upgrade" | "downgrade" | "assigned";
  from: Grade | null;
  to: Grade;
  score: number;
  tx: string;
}

export interface History {
  series: Record<string, Point[]>;
  actions: Action[];
  since: number | null;
  /** Time of the newest publication: when the keeper last ran a round. */
  latest: number | null;
}

const EMPTY: History = { series: {}, actions: [], since: null, latest: null };
let cached: { at: number; h: History } | null = null;
/** Shared across server instances, so the event pages are read once per five minutes, not per request. */
const shared = unstable_cache(() => read(), ["ratings-history"], { revalidate: 300 });
export let lastHistoryError: string | null = null;
let inflight: Promise<History> | null = null;

async function read(): Promise<History> {
  const contract = TESTNET.contracts["Mercury Ratings"];
  if (!contract) return EMPTY;
  const s = new rpc.Server(TESTNET_RPC);
  const tip = (await s.getLatestLedger()).sequence;
  // About 3.5 days at 5 seconds a ledger; retried from the oldest ledger the node still holds.
  let start = Math.max(1, tip - 60_000);
  const topic = [xdr.ScVal.scvSymbol("rating").toXDR("base64"), "*", "*"];
  const events: rpc.Api.EventResponse[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 40; page++) {
    let res: rpc.Api.GetEventsResponse;
    try {
      res = await s.getEvents(
        cursor
          ? { filters: [{ type: "contract", contractIds: [contract], topics: [topic] }], cursor, limit: 200 }
          : { filters: [{ type: "contract", contractIds: [contract], topics: [topic] }], startLedger: start, limit: 200 },
      );
    } catch (e) {
      const m = /ledger range:?\s*(\d+)\s*-\s*\d+/i.exec((e as Error).message ?? "");
      if (!cursor && m) {
        start = Number(m[1]) + 1;
        page--;
        continue;
      }
      throw e;
    }
    events.push(...res.events);
    // RPC scans a bounded ledger window per request, so a short or empty page can still have more after it.
    if (!res.cursor || res.cursor === cursor) break;
    cursor = res.cursor;
  }

  const series: Record<string, Point[]> = {};
  const txOf: Record<string, string[]> = {};
  for (const ev of events) {
    try {
      const pool = scValToNative(ev.topic[1]) as string;
      const [grade, score] = scValToNative(ev.value) as [number, number, unknown];
      const at = Math.floor(Date.parse(ev.ledgerClosedAt) / 1000);
      (series[pool] ??= []).push({ at, grade: GRADES[grade] ?? "D", score: Number(score) });
      (txOf[pool] ??= []).push(ev.txHash);
    } catch {
      // skip an event that does not decode
    }
  }

  const actions: Action[] = [];
  for (const [pool, pts] of Object.entries(series)) {
    pts.forEach((p, i) => {
      const prev = i ? pts[i - 1] : null;
      if (prev && prev.grade === p.grade) return;
      const kind = !prev ? "assigned" : GRADES.indexOf(p.grade) > GRADES.indexOf(prev.grade) ? "upgrade" : "downgrade";
      actions.push({ pool, at: p.at, kind, from: prev?.grade ?? null, to: p.grade, score: p.score, tx: txOf[pool][i] });
    });
  }
  actions.sort((a, b) => b.at - a.at);
  const since = events.length ? Math.floor(Date.parse(events[0].ledgerClosedAt) / 1000) : null;
  const latest = events.length ? Math.floor(Date.parse(events[events.length - 1].ledgerClosedAt) / 1000) : null;
  return { series, actions, since, latest };
}

/** Cached for five minutes; an RPC failure returns the last good history, or none. */
export async function getHistory(): Promise<History> {
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.h;
  inflight ??= shared()
    .then((h) => {
      cached = { at: Date.now(), h };
      lastHistoryError = null;
      return h;
    })
    .catch((e) => {
      lastHistoryError = (e as Error)?.message ?? String(e);
      return cached?.h ?? EMPTY;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
