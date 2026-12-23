/**
 * The keeper as a plain script, for a scheduler that holds the keeper key itself.
 *
 *   pnpm --filter web keeper            run a round if one is due
 *   pnpm --filter web keeper -- --status   print when the last round was published
 *
 * Env: KEEPER_SECRET. Without it the script reports and exits cleanly, so a fork's schedule stays quiet.
 * The round is the same code the site runs (lib/keeper/round.ts).
 */
import { Keypair } from "@stellar/stellar-sdk";
import { lastRoundAt } from "../lib/keeper/last";
import { round } from "../lib/keeper/round";
import { readMainnet, readTestnet } from "../lib/rater/read";

const DUE_SECONDS = 25 * 60;

async function main() {
  const before = await lastRoundAt();
  const age = before === null ? null : Math.floor(Date.now() / 1000) - before;
  const report = (extra: object) => console.log(JSON.stringify({ lastRoundAt: before, ageMinutes: age === null ? null : Math.round(age / 60), ...extra }));

  if (process.argv.includes("--status")) return report({});
  const secret = process.env.KEEPER_SECRET?.trim();
  if (!secret) return report({ skipped: "KEEPER_SECRET is not set" });
  if (age !== null && age < DUE_SECONDS) return report({ skipped: "not due" });

  const kp = Keypair.fromSecret(secret);
  const result = await round(kp, {
    testnet: () => readTestnet(null),
    // A failed mainnet read must not stop the testnet grades the vaults and the desk depend on.
    mainnet: () => readMainnet(null).catch((e) => (console.error(`mainnet read failed: ${(e as Error).message}`), null)),
  });
  const after = await lastRoundAt();
  console.log(JSON.stringify({ ...result, lastRoundAt: after, ageMinutes: after === null ? null : Math.round((Date.now() / 1000 - after) / 60) }, null, 1));
  if (result.error) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
