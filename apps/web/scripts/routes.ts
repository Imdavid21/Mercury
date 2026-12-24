/** Prints which open mainnet markets would accept a USDC deposit right now: pnpm --filter web routes */
import { readMainnet } from "../lib/rater/read";
import { readRoutes } from "../lib/routes";

async function main() {
  const snap = await readMainnet(null);
  const { probes } = await readRoutes(snap.markets);
  for (const m of snap.markets) {
    const p = probes[m.id];
    console.log(`${p ? (p.ready ? "READY" : "no   ") : "shut "} ${m.grade.padEnd(4)} ${m.inputs.poolName} (${m.inputs.protocol}) ${p?.reason ?? ""}`);
  }
}
main().catch((e) => (console.error(e), process.exit(1)));
