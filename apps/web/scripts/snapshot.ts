/**
 * Reads every tracked mainnet market and stores the inputs in lib/snapshot.mainnet.json.
 *
 * The app shows this file when no Soroban RPC endpoint answers, and `pnpm judge` recomputes every grade from it.
 * Only inputs are stored. Grades are always recomputed by the scoring code, so the file cannot drift from it.
 *
 *   pnpm --filter web snapshot
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readMainnet } from "../lib/rater/read";

const out = fileURLToPath(new URL("../lib/snapshot.mainnet.json", import.meta.url));

async function main() {
  const snap = await readMainnet(null);
  const fresh = snap.markets.filter((m) => !m.stale);
  if (fresh.length < 5) {
    console.error(`Only ${fresh.length} markets read; keeping the previous snapshot.`);
    for (const e of snap.errors) console.error(`  ${e.pool}: ${e.error}`);
    process.exit(1);
  }
  writeFileSync(
    out,
    JSON.stringify(
      {
        generatedAt: snap.readAt,
        rpc: snap.rpc,
        markets: fresh.map((m) => ({ inputs: m.inputs, inputsHash: m.inputsHash })),
        scanned: snap.scanned,
        icons: snap.icons ?? {},
      },
      null,
      1,
    ) + "\n",
  );

  const pad = (s: string, n: number) => s.padEnd(n).slice(0, n);
  console.log(`\n${fresh.length} markets from ${snap.rpc}\n`);
  for (const m of fresh) {
    const i = m.inputs;
    console.log(
      `[${pad(m.grade, 3)}] ${String(m.score).padStart(3)}  ${pad(i.protocol, 16)} ${pad(i.poolName, 26)} $${Math.round(i.market.suppliedUsd).toLocaleString().padStart(12)}  ` +
        `${pad(i.control?.label ?? "-", 28)} ${pad(i.oracleInfo?.label ?? "-", 26)}`,
    );
    for (const c of i.collateral.filter((x) => x.cFactor > 0)) {
      console.log(
        `          ${pad(c.symbol, 8)} cf ${c.cFactor.toFixed(2)}  $${Math.round(c.suppliedUsd).toLocaleString().padStart(12)}  ${pad(c.priceSource?.label ?? "-", 44)}` +
          `${c.priceSource?.maxDev !== undefined ? ` dev ${c.priceSource.maxDev}%` : ""}${c.dexVolumeUsd !== undefined ? `  dex/day ${c.dexVolumeUsd === null ? "?" : "$" + Math.round(c.dexVolumeUsd).toLocaleString()}` : ""}`,
      );
    }
    console.log(
      `          factors: ${m.factors.map((f) => `${f.key} ${f.score === null ? "n/a" : Math.round(f.score)}`).join(", ")}; raw ${m.rawScore}; ` +
        `utilization ${(i.market.utilization * 100).toFixed(1)}%; backstop $${Math.round(i.backstop.valueUsd).toLocaleString()} (queued ${(i.backstop.q4wShare * 100).toFixed(1)}%) vs pool debt $${Math.round(i.pool_totals.borrowedUsd).toLocaleString()}; status ${i.status}`,
    );
    for (const c of m.caps) console.log(`          cap ${c.grade}: ${c.reason}`);
    if (m.stress) console.log(`          stress: absorbs a ${(m.stress.breakEven * 100).toFixed(0)}% fall, buffer $${Math.round(m.stress.buffer).toLocaleString()}`);
    console.log(`          standards: ${(m.standards ?? []).map((s) => `${s.key}=${s.status}`).join(" ")}`);
  }
  if (snap.errors.length) {
    console.log("\nReaders that failed:");
    for (const e of snap.errors) console.log(`  ${e.pool}: ${e.error}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
