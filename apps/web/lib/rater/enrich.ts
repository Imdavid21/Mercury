import "server-only";
import { Address, Contract, rpc } from "@stellar/stellar-sdk";
import { viewOn } from "@/lib/chain/mainnet";
import {
  TEMPLAR_INFO,
  TEMPLAR_SOURCE,
  accountControl,
  aggregatorInfo,
  aggregatorSource,
  classicOf,
  contractControl,
  directFeed,
  instanceStorage,
  type AggregatorRead,
  type HorizonAccount,
} from "./oracles";
import type { Control, OracleInfo, PriceSource } from "./types";

/**
 * Evidence Mercury reads beyond the pool itself: what the oracle is made of, who holds the admin role, and how
 * much of a collateral asset actually trades. Every reader fails soft, because a missing answer must lower
 * confidence in a rating, never block it.
 */

const HORIZON = {
  mainnet: process.env.STELLAR_MAINNET_HORIZON ?? "https://horizon.stellar.org",
  testnet: process.env.STELLAR_TESTNET_HORIZON ?? "https://horizon-testnet.stellar.org",
};
const MAINNET_USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

async function timed<T>(p: Promise<T>, ms = 8000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}

async function getJson<T>(url: string): Promise<T | null> {
  const res = await timed(fetch(url, { cache: "no-store", headers: { accept: "application/json" } }));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return (await res.json()) as T;
}

// ---------- oracle ----------

export interface OracleRead {
  info: OracleInfo;
  source: (assetId: string) => PriceSource;
}

const UNKNOWN: OracleRead = {
  info: { kind: "unknown", label: "Custom oracle, sources not identified" },
  source: () => ({ kind: "unknown", label: "Source not identified" }),
};

export async function readOracle(rpcUrl: string, oracleId: string): Promise<OracleRead> {
  if (!oracleId) return UNKNOWN;
  const direct = directFeed(oracleId);
  if (direct) return { info: direct.info, source: () => direct.source };

  // Blend's oracle aggregator lists its feeds and which one prices each asset.
  try {
    const [oracles, configs, maxAge] = await timed(
      Promise.all([
        viewOn<AggregatorRead["oracles"]>(rpcUrl, oracleId, "oracles"),
        viewOn<AggregatorRead["configs"]>(rpcUrl, oracleId, "asset_configs"),
        viewOn<bigint | number>(rpcUrl, oracleId, "max_age").catch(() => undefined),
      ]),
    );
    if (Array.isArray(oracles) && configs && typeof configs === "object") {
      const read: AggregatorRead = { oracles, configs, maxAge: maxAge === undefined ? undefined : Number(maxAge) };
      return { info: aggregatorInfo(read), source: (assetId) => aggregatorSource(read, assetId) };
    }
  } catch {
    // not an aggregator
  }

  // Templar's adapter exposes the proxy it reads.
  try {
    const config = await timed(viewOn<{ parent_oracle?: string }>(rpcUrl, oracleId, "config"));
    if (config?.parent_oracle) return { info: TEMPLAR_INFO, source: () => TEMPLAR_SOURCE };
  } catch {
    // not a Templar adapter
  }
  return UNKNOWN;
}

// ---------- control ----------

async function accountOf(horizon: string, address: string): Promise<Control> {
  const account = await getJson<HorizonAccount>(`${horizon}/accounts/${address}`);
  if (!account) return { kind: "unknown", label: "Admin account not found" };
  return accountControl(account, address);
}

const OWNER_KEYS = ["Owner", "Council", "Admin", "admin", "owner"];

export async function readControl(network: "mainnet" | "testnet", rpcUrl: string, admin: string): Promise<Control> {
  const horizon = HORIZON[network];
  try {
    if (admin.startsWith("G")) return await accountOf(horizon, admin);
    if (!admin.startsWith("C")) return { kind: "unknown", label: "Not read" };

    const res = await timed(new rpc.Server(rpcUrl).getLedgerEntries(new Contract(admin).getFootprint()));
    const entry = res.entries[0];
    if (!entry) return { kind: "contract", label: "Contract, type not identified" };
    const storage = instanceStorage(JSON.parse(JSON.stringify(entry.val)));
    const ownerKey = OWNER_KEYS.find((k) => typeof storage[k] === "string" && /^G[A-Z2-7]{55}$/.test(storage[k] as string));
    const owner = ownerKey ? await accountOf(horizon, storage[ownerKey] as string).catch(() => null) : null;
    return contractControl(admin, storage, owner);
  } catch {
    return { kind: "unknown", label: "Not read" };
  }
}

// ---------- how much of an asset trades ----------

export interface Depth {
  classic: string | null;
  /** USD a day, 7 day average. Null when the asset has no classic form or Horizon did not answer. */
  dexVolumeUsd: number | null;
}

type Aggregation = { counter_volume: string };

async function sevenDayCounterVolume(horizon: string, base: { code: string; issuer: string }, counter: "XLM" | "USDC") {
  const type = (code: string) => (code.length > 4 ? "credit_alphanum12" : "credit_alphanum4");
  const end = Math.ceil(Date.now() / 86400e3) * 86400e3;
  const start = end - 8 * 86400e3;
  const q = new URLSearchParams({
    base_asset_type: type(base.code),
    base_asset_code: base.code,
    base_asset_issuer: base.issuer,
    resolution: "86400000",
    start_time: String(start),
    end_time: String(end),
    limit: "10",
    order: "desc",
  });
  if (counter === "XLM") q.set("counter_asset_type", "native");
  else {
    q.set("counter_asset_type", "credit_alphanum4");
    q.set("counter_asset_code", "USDC");
    q.set("counter_asset_issuer", MAINNET_USDC_ISSUER);
  }
  const body = await getJson<{ _embedded?: { records?: Aggregation[] } }>(`${horizon}/trade_aggregations?${q}`);
  return (body?._embedded?.records ?? []).reduce((sum, r) => sum + Number(r.counter_volume), 0);
}

/**
 * Average USD a day traded on the Stellar DEX for the asset behind a token, against USDC and XLM.
 * Only mainnet has a market worth measuring.
 */
export async function readDepth(rpcUrl: string, assetId: string, symbol: string, xlmUsd: number): Promise<Depth> {
  try {
    if (symbol.toUpperCase() === "XLM") return { classic: "native", dexVolumeUsd: null };
    const name = await timed(viewOn<string>(rpcUrl, assetId, "name"));
    const classic = classicOf(String(name));
    if (!classic) return { classic: null, dexVolumeUsd: null };
    const id = `${classic.code}:${classic.issuer}`;
    if (classic.code === "USDC" && classic.issuer === MAINNET_USDC_ISSUER) return { classic: id, dexVolumeUsd: null };
    const [usdc, xlm] = await Promise.all([
      sevenDayCounterVolume(HORIZON.mainnet, classic, "USDC"),
      sevenDayCounterVolume(HORIZON.mainnet, classic, "XLM"),
    ]);
    return { classic: id, dexVolumeUsd: (usdc + xlm * xlmUsd) / 7 };
  } catch {
    return { classic: null, dexVolumeUsd: null };
  }
}

export const isAddress = (id: string) => {
  try {
    Address.fromString(id);
    return true;
  } catch {
    return false;
  }
};
