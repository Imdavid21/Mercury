import { NextResponse } from "next/server";
import { getLive } from "@/lib/live";
import { quantumCheck } from "@/lib/rater/quantum";
import { statusLabel } from "@/lib/rater/score";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { snap, routes } = await getLive();
    return NextResponse.json(
      {
        methodology: snap.markets[0]?.methodology ?? null,
        readAt: snap.readAt,
        rpc: snap.rpc,
        source: snap.source,
        routesCheckedAt: routes?.at ?? null,
        markets: snap.markets.map((m) => ({
          pool: m.id,
          name: m.inputs.poolName,
          protocol: m.inputs.protocol,
          asset: m.inputs.asset,
          status: statusLabel(m.inputs.status),
          /** True when a USDC deposit simulated against the current ledger goes through. Null when it was not checked. */
          acceptsDeposits: routes ? (routes.probes[m.id]?.ready ?? false) : null,
          grade: m.grade,
          score: m.score,
          rawScore: m.rawScore,
          caps: m.caps,
          supplyApy: m.inputs.market.supplyApy,
          suppliedUsd: m.inputs.market.suppliedUsd,
          utilization: m.inputs.market.utilization,
          /** Who could change the market with a quantum computer. Reported beside the grade, not part of it. */
          quantum: quantumCheck(m.inputs),
          inputsHash: m.inputsHash,
        })),
        scanned: snap.scanned,
        errors: snap.errors,
      },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 503 });
  }
}
