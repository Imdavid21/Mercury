import { NextResponse } from "next/server";
import { getSnapshot } from "@/lib/rater/blend";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const snap = await getSnapshot();
    return NextResponse.json(
      {
        methodology: snap.markets[0]?.methodology ?? null,
        readAt: snap.readAt,
        rpc: snap.rpc,
        markets: snap.markets.map((m) => ({
          pool: m.id,
          name: m.inputs.poolName,
          protocol: m.inputs.protocol,
          asset: m.inputs.asset,
          grade: m.grade,
          score: m.score,
          rawScore: m.rawScore,
          caps: m.caps,
          supplyApy: m.inputs.market.supplyApy,
          suppliedUsd: m.inputs.market.suppliedUsd,
          utilization: m.inputs.market.utilization,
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
