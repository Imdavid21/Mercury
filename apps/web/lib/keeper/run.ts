import "server-only";
import { Keypair } from "@stellar/stellar-sdk";
import { TIERS } from "@/lib/allocate";
import { addr, bytes, enumVariant, i128, invoke, struct, u32, u64, vec, view } from "@/lib/chain/soroban";
import deployments from "@/lib/deployments.testnet.json";
import { getSnapshot, getTestnetSnapshot } from "@/lib/rater/blend";
import { GRADES, type MarketRating } from "@/lib/rater/types";

type Deployments = {
  deployed: boolean;
  keeper?: string | null;
  contracts: Record<string, string>;
};

const UNIT = 10_000_000n;
const METHODOLOGY = 1; // v0.1
const MIN_INTERVAL_MS = 5 * 60 * 1000;

export interface KeeperStatus {
  configured: boolean;
  keeper: string | null;
  handedOver: boolean;
  lastRun: KeeperRun | null;
}

export interface KeeperRun {
  at: number;
  published: { market: string; grade: string; score: number }[];
  actions: { label: string; hash: string }[];
  vaults: { vault: string; total: number; held: number; floor: string; grade: string | null; action: string }[];
  skipped?: string;
  error?: string;
}

let lastRun: KeeperRun | null = null;
let running: Promise<KeeperRun> | null = null;

function keypair(): Keypair | null {
  const s = process.env.KEEPER_SECRET;
  if (!s) return null;
  try {
    return Keypair.fromSecret(s.trim());
  } catch {
    return null;
  }
}

export function status(): KeeperStatus {
  const kp = keypair();
  const d = deployments as Deployments;
  return {
    configured: !!kp,
    keeper: kp?.publicKey() ?? null,
    handedOver: !!kp && d.keeper === kp.publicKey(),
    lastRun,
  };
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

/** One keeper round: refresh test feeds, publish grades, then move vault funds by the rule. */
export async function run(): Promise<KeeperRun> {
  if (lastRun && Date.now() - lastRun.at < MIN_INTERVAL_MS) {
    return { ...lastRun, skipped: "ran less than five minutes ago" };
  }
  if (!running) {
    running = doRun()
      .then((r) => (lastRun = r))
      .catch((e) => (lastRun = { at: Date.now(), published: [], actions: [], vaults: [], error: (e as Error).message }))
      .finally(() => {
        running = null;
      });
  }
  return running;
}

async function doRun(): Promise<KeeperRun> {
  const kp = keypair();
  const d = deployments as Deployments;
  const out: KeeperRun = { at: Date.now(), published: [], actions: [], vaults: [] };
  if (!kp) return { ...out, skipped: "KEEPER_SECRET is not set" };
  if (!d.deployed || d.keeper !== kp.publicKey()) return { ...out, skipped: "testnet contracts are not handed to this keeper yet" };
  const K = kp.publicKey();
  const c = d.contracts;
  const usdc = c["Test USDC"];

  // 1. Keep the test price feeds fresh, so the pool's oracle never goes stale.
  const ONE14 = 100_000_000_000_000n;
  const feeds: [string, bigint][] = [
    [c["Pool oracle (mock)"], UNIT],
    [c["Price feed A (mock)"], ONE14],
    [c["Price feed B (mock)"], ONE14 + ONE14 / 2000n],
  ];
  for (const [feed, price] of feeds) {
    if (!feed) continue;
    const hash = await invoke(kp, feed, "set_price", [enumVariant("Stellar", addr(usdc)), i128(price), u64(0)]);
    out.actions.push({ label: `refresh test feed ${feed.slice(0, 5)}`, hash });
  }

  // 2. Grade every market with the live methodology and publish the grades onchain.
  const [testSnap, mainSnap] = await Promise.all([
    getTestnetSnapshot(true),
    getSnapshot().catch(() => null),
  ]);
  const toPublish = [...testSnap.markets, ...(mainSnap?.markets ?? [])];
  if (toPublish.length) {
    const hash = await invoke(kp, c["Mercury Ratings"], "publish_batch", [vec(toPublish.map(ratingInput))]);
    out.actions.push({ label: `publish ${toPublish.length} grades`, hash });
    out.published = toPublish.map((m) => ({ market: m.inputs.poolName, grade: m.grade, score: m.score }));
  }

  // 3. Keeper: rebalance each vault into the testnet pool, or exit it when below the floor.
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
    const allocations = await view<{ market: string; amount: bigint | number }[]>(vault, "allocations", [], K);
    const held = BigInt(allocations.find((a) => a.market === poolId)?.amount ?? 0);
    const floorIdx = GRADES.indexOf(tier.floor);
    const eligible = poolRating.gradeIndex >= floorIdx;
    const row = {
      vault: label,
      total: Number(total) / 1e7,
      held: Number(held) / 1e7,
      floor: tier.floor,
      grade: poolRating.grade,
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
