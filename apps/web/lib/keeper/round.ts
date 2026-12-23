import { createHash } from "node:crypto";
import type { Keypair } from "@stellar/stellar-sdk";
import { TIERS } from "@/lib/allocate";
import { addr, bytes, i128, invoke, struct, u32, vec, view } from "@/lib/chain/soroban";
import deployments from "@/lib/deployments.testnet.json";
import type { Snapshot } from "@/lib/rater/read";
import { GRADES, type MarketRating } from "@/lib/rater/types";
import { DESK_ASSETS } from "@/lib/assets/desk";
import { PROFILES } from "@/lib/assets/profiles";
import { rateAsset } from "@/lib/assets/score";

/**
 * One keeper round, free of any web framework so it runs the same from the site and from a plain script
 * (scripts/keeper.ts, which GitHub Actions runs on a schedule).
 */

type Deployments = {
  deployed: boolean;
  keeper?: string | null;
  contracts: Record<string, string>;
  desk?: { assets: Record<string, string> } | null;
};

const UNIT = 10_000_000n;
/** Methodology version stored with every market grade: 4 for v0.4. Asset grades carry their own version. */
const METHODOLOGY = 4;
const ASSET_METHODOLOGY = 2;

export interface KeeperRun {
  at: number;
  published: { market: string; grade: string; score: number }[];
  actions: { label: string; hash: string }[];
  vaults: { vault: string; total: number; held: number; floor: string; grade: string | null; action: string }[];
  skipped?: string;
  error?: string;
}

export interface RoundReaders {
  testnet: () => Promise<Snapshot>;
  /** Null, or a snapshot marked "snapshot", publishes nothing for mainnet: stored inputs are never passed off as a fresh reading. */
  mainnet: () => Promise<Snapshot | null>;
}

const hashBytes = (hex: string) => Buffer.from(hex.padEnd(64, "0").slice(0, 64), "hex");

function ratingInput(m: MarketRating) {
  return struct({
    grade: u32(m.gradeIndex),
    inputs_hash: bytes(hashBytes(m.inputsHash)),
    market: struct({ asset: addr(m.inputs.asset), pool: addr(m.id) }),
    score: u32(Math.max(0, Math.min(100, Math.round(m.score)))),
    version: u32(METHODOLOGY),
  });
}

/** Publish every grade, then move vault funds by the rule. Test prices are pinned at deploy and need no refresh. */
export async function round(kp: Keypair, read: RoundReaders): Promise<KeeperRun> {
  const d = deployments as Deployments;
  const out: KeeperRun = { at: Date.now(), published: [], actions: [], vaults: [] };
  if (!d.deployed || d.keeper !== kp.publicKey()) return { ...out, skipped: "testnet contracts are not handed to this keeper yet" };
  const K = kp.publicKey();
  const c = d.contracts;
  const deskTokens = d.desk?.assets ?? {};

  // 1. Grade every market with the live methodology and publish the grades onchain.
  const [testSnap, mainSnap] = await Promise.all([read.testnet(), read.mainnet()]);
  const mainMarkets = mainSnap && mainSnap.source !== "snapshot" ? mainSnap.markets.filter((m) => !m.stale) : [];
  const toPublish = [...testSnap.markets, ...mainMarkets];
  const assetInputs = DESK_ASSETS.flatMap((a) => {
    const token = deskTokens[a.symbol];
    const desk = c["Collateral desk"];
    if (!token || !desk) return [];
    const r = rateAsset(PROFILES.find((p) => p.symbol === a.symbol)!);
    out.published.push({ market: `t${a.symbol} collateral`, grade: r.grade, score: r.score });
    return [
      struct({
        grade: u32(r.gradeIndex),
        inputs_hash: bytes(createHash("sha256").update(JSON.stringify(r.profile)).digest()),
        market: struct({ asset: addr(token), pool: addr(desk) }),
        score: u32(r.score),
        version: u32(ASSET_METHODOLOGY),
      }),
    ];
  });
  if (toPublish.length || assetInputs.length) {
    const hash = await invoke(kp, c["Mercury Ratings"], "publish_batch", [vec([...toPublish.map(ratingInput), ...assetInputs])]);
    out.actions.push({ label: `publish ${toPublish.length + assetInputs.length} grades`, hash });
    out.published = [...toPublish.map((m) => ({ market: m.inputs.poolName, grade: m.grade, score: m.score })), ...out.published];
  }

  // 2. Rebalance each vault into the testnet pool, or exit it when below the floor.
  //    The vault reads the grade in force from the ratings contract, which can trail the one just published
  //    while a raise waits out its delay. So the keeper asks the vault what it sees before proposing a move.
  const poolId = c["Blend pool"];
  const poolRating = testSnap.markets.find((m) => m.id === poolId) ?? null;
  const vaultKeys: [string, (typeof TIERS)[number]][] = [
    ["Prime vault", TIERS[0]],
    ["Core vault", TIERS[1]],
    ["Yield vault", TIERS[2]],
  ];
  for (const [label, tier] of vaultKeys) {
    const vault = c[label];
    if (!vault || !poolRating) continue;
    const total = BigInt(await view<bigint | number>(vault, "total_assets", [], K));
    const allocations = await view<{ market: string; amount: bigint | number; grade?: number | null }[]>(vault, "allocations", [], K);
    const here = allocations.find((a) => a.market === poolId);
    const held = BigInt(here?.amount ?? 0);
    const inForce = here?.grade === undefined || here.grade === null ? null : Number(here.grade);
    const floorIdx = GRADES.indexOf(tier.floor);
    const eligible = inForce !== null && inForce >= floorIdx;
    const row = {
      vault: label,
      total: Number(total) / 1e7,
      held: Number(held) / 1e7,
      floor: tier.floor,
      grade: inForce === null ? null : GRADES[inForce],
      action: "none",
    };

    if (!eligible) {
      if (held > 0n) {
        const hash = await invoke(kp, vault, "exit_market", [addr(poolId)]);
        out.actions.push({ label: `${label} exits the pool`, hash });
        row.action = "exit";
      }
      out.vaults.push(row);
      continue;
    }

    // Target: the tightest of the per-market cap, the share-of-market cap and the buffer, minus 0.5% headroom.
    const supplied = BigInt(Math.floor(poolRating.inputs.market.supplied * 1e7));
    const others = supplied > held ? supplied - held : 0n;
    const s = BigInt(tier.maxShareBps);
    const byMarket = (s * others) / (10_000n - s);
    const byVault = (total * BigInt(tier.maxMarketBps)) / 10_000n;
    const byBuffer = (total * BigInt(10_000 - tier.bufferBps)) / 10_000n;
    let target = [byMarket, byVault, byBuffer].reduce((a, b) => (b < a ? b : a));
    target = (target * 995n) / 1000n;
    const diff = target > held ? target - held : held - target;
    const threshold = total / 100n > UNIT ? total / 100n : UNIT;
    if (diff > threshold) {
      const hash = await invoke(kp, vault, "rebalance", [vec([struct({ amount: i128(target), market: addr(poolId) })])]);
      out.actions.push({ label: `${label} moves to ${(Number(target) / 1e7).toFixed(2)} USDC in the pool`, hash });
      row.action = "rebalance";
      row.held = Number(target) / 1e7;
    }
    out.vaults.push(row);
  }
  return out;
}
