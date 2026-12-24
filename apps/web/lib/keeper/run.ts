import "server-only";
import { Keypair } from "@stellar/stellar-sdk";
import deployments from "@/lib/deployments.testnet.json";
import { getSnapshot, getTestnetSnapshot } from "@/lib/rater/blend";
import { soft } from "@/lib/soft";
import { round, type KeeperRun } from "./round";

export type { KeeperRun } from "./round";

const MIN_INTERVAL_MS = 5 * 60 * 1000;

export interface KeeperStatus {
  configured: boolean;
  keeper: string | null;
  handedOver: boolean;
  lastRun: KeeperRun | null;
}

let lastRun: KeeperRun | null = null;
let running: Promise<KeeperRun> | null = null;

export function keypair(): Keypair | null {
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
  const d = deployments as { keeper?: string | null };
  return {
    configured: !!kp,
    keeper: kp?.publicKey() ?? null,
    handedOver: !!kp && d.keeper === kp.publicKey(),
    lastRun,
  };
}

/** One keeper round on this server: publish grades, then move vault funds by the rule. */
export async function run(): Promise<KeeperRun> {
  if (lastRun && Date.now() - lastRun.at < MIN_INTERVAL_MS) {
    return { ...lastRun, skipped: "ran less than five minutes ago" };
  }
  if (!running) {
    const kp = keypair();
    running = (
      kp
        ? round(kp, { testnet: () => getTestnetSnapshot(true), mainnet: () => getSnapshot().catch(soft("keeper snapshot")) })
        : Promise.resolve<KeeperRun>({ at: Date.now(), published: [], actions: [], vaults: [], skipped: "KEEPER_SECRET is not set" })
    )
      .then((r) => (lastRun = r))
      .catch((e) => (lastRun = { at: Date.now(), published: [], actions: [], vaults: [], error: (e as Error).message }))
      .finally(() => {
        running = null;
      });
  }
  return running;
}
