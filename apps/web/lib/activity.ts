import type { rpc } from "@stellar/stellar-sdk";
import { freshServer } from "./fresh-rpc";
import { fromUnits7, money } from "./format";
import { TESTNET, VAULTS, deskAssets, deskId, poolId, usdcId, vaultId } from "./testnet";

export interface Activity {
  id: string;
  at: number;
  what: string;
  where: string;
  /** Signed, from the account's side: money coming in is positive. */
  amount: number;
  symbol: string;
  tx: string;
  net: "mainnet" | "testnet";
}

const DAY = 86_400;

/**
 * Everything an account did on Mercury's testnet contracts, read from the events those contracts emit. The network
 * keeps events for about a week, and nothing is stored by Mercury.
 */
export async function testnetActivity(who: string): Promise<Activity[]> {
  const { Address, scValToNative, xdr } = await import("@stellar/stellar-sdk");
  const server = await freshServer();
  const desk = deskId();
  const vaults = new Map(VAULTS.map((v) => [vaultId(v.label), v.name] as const));
  const contracts = [desk, ...vaults.keys()].filter(Boolean);
  if (!contracts.length) return [];
  const symbols = new Map(Object.entries(deskAssets()).map(([s, id]) => [id, s]));

  const me = new Address(who).toScVal().toXDR("base64");
  const pool = poolId();
  const filters = [
    { type: "contract" as const, contractIds: contracts, topics: [["*", me], ["*", me, "*"]] },
    // Blend names the asset first and the account second.
    ...(pool ? [{ type: "contract" as const, contractIds: [pool], topics: [["*", "*", me]] }] : []),
  ];
  const tip = (await server.getLatestLedger()).sequence;
  // Nothing happened before these contracts existed, and nothing older than a week is kept.
  const age = TESTNET.deployedAt ? Date.now() / 1000 - Date.parse(TESTNET.deployedAt) / 1000 + 3_600 : 7 * DAY;
  let start = Math.max(1, tip - Math.ceil(Math.min(age, 7 * DAY) / 4.5));
  const events: rpc.Api.EventResponse[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 30; page++) {
    let res: rpc.Api.GetEventsResponse;
    try {
      res = await server.getEvents(cursor ? { filters, cursor, limit: 200 } : { filters, startLedger: start, limit: 200 });
    } catch (e) {
      // The node names the oldest ledger it still has. Start there.
      const oldest = /ledger range:?\s*(\d+)\s*-\s*\d+/i.exec((e as Error).message ?? "")?.[1];
      if (cursor || !oldest || Number(oldest) + 1 <= start) throw e;
      start = Number(oldest) + 1;
      continue;
    }
    events.push(...res.events);
    if (!res.cursor || res.cursor === cursor) break;
    cursor = res.cursor;
  }

  const out: Activity[] = [];
  for (const ev of events) {
    try {
      const name = String(scValToNative(ev.topic[0]));
      const value = scValToNative(xdr.ScVal.fromXDR(ev.value.toXDR())) as bigint | bigint[];
      const n = fromUnits7(Array.isArray(value) ? value[0] : value);
      const contract = String(ev.contractId ?? "");
      const vault = vaults.get(contract);
      const asset = ev.topic[2] ? (symbols.get(String(scValToNative(ev.topic[2]))) ?? "Collateral") : "USDC";
      const row = contract === pool ? describePool(name, n, String(scValToNative(ev.topic[1])) === usdcId() ? "USDC" : "XLM") : describe(name, n, asset, vault);
      if (row) out.push({ id: ev.id, at: Math.floor(Date.parse(ev.ledgerClosedAt) / 1000), tx: ev.txHash, net: "testnet", ...row });
    } catch {
      // an event that does not decode is not one of ours
    }
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
}

/** One event of the testnet pool in words. */
export function describePool(name: string, n: number, symbol: string): Pick<Activity, "what" | "where" | "amount" | "symbol"> | null {
  const row: Record<string, [string, number]> = {
    supply: ["Lent", -n],
    withdraw: ["Withdrew", n],
    supply_collateral: ["Added collateral", -n],
    withdraw_collateral: ["Took back collateral", n],
    borrow: ["Borrowed", n],
    repay: ["Repaid", -n],
  };
  const r = row[name];
  return r ? { what: r[0], where: "Testnet pool", amount: r[1], symbol } : null;
}

/** One contract event in words. */
export function describe(name: string, n: number, asset: string, vault?: string): Pick<Activity, "what" | "where" | "amount" | "symbol"> | null {
  if (vault) {
    if (name === "deposit") return { what: "Deposited", where: `${vault} vault`, amount: -n, symbol: "USDC" };
    if (name === "withdraw") return { what: "Withdrew", where: `${vault} vault`, amount: n, symbol: "USDC" };
    return null;
  }
  const row: Record<string, [string, string, number, string]> = {
    post: ["Added collateral", "Your loan", -n, asset],
    unpost: ["Took back collateral", "Your loan", n, asset],
    borrow: ["Borrowed", "Your loan", n, "USDC"],
    repay: ["Repaid", "Your loan", -n, "USDC"],
    lend: ["Lent", "Borrowing desk", -n, "USDC"],
    redeem: ["Withdrew", "Borrowing desk", n, "USDC"],
    liquidate: ["Liquidated", `${money(n)} USDC repaid by someone else`, 0, asset],
  };
  const r = row[name];
  return r ? { what: r[0], where: r[1], amount: r[2], symbol: r[3] } : null;
}

const HORIZON = "https://horizon.stellar.org";
const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

interface HorizonOp {
  id: string;
  created_at: string;
  transaction_hash: string;
  transaction_successful: boolean;
  asset_balance_changes?: { asset_code?: string; asset_issuer?: string; from?: string; to?: string; amount: string }[];
}

/** USDC an account moved in or out of the pools on Mercury's board, whichever site it used, from Stellar's own history. */
export async function mainnetActivity(who: string, pools: { id: string; name: string }[]): Promise<Activity[]> {
  const names = new Map(pools.map((p) => [p.id, p.name]));
  const out: Activity[] = [];
  let url: string | null = `${HORIZON}/accounts/${who}/operations?order=desc&limit=200`;
  for (let page = 0; page < 5 && url; page++) {
    const res: Response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error("Stellar's history did not answer.");
    const body = (await res.json()) as { _embedded: { records: HorizonOp[] }; _links: { next?: { href: string } } };
    const records = body._embedded.records;
    for (const op of records) out.push(...poolMoves(op, who, names));
    url = records.length === 200 ? (body._links.next?.href ?? null) : null;
  }
  return out;
}

export function poolMoves(op: HorizonOp, who: string, names: Map<string, string>): Activity[] {
  if (!op.transaction_successful) return [];
  return (op.asset_balance_changes ?? []).flatMap((c, k) => {
    if (c.asset_code !== "USDC" || c.asset_issuer !== ISSUER) return [];
    const into = c.from === who && c.to ? names.get(c.to) : undefined;
    const from = c.to === who && c.from ? names.get(c.from) : undefined;
    if (!into && !from) return [];
    return [{ id: `${op.id}-${k}`, at: Math.floor(Date.parse(op.created_at) / 1000), what: into ? "Supplied" : "Withdrew", where: (into ?? from)!, amount: Number(c.amount) * (into ? -1 : 1), symbol: "USDC", tx: op.transaction_hash, net: "mainnet" as const }];
  });
}
