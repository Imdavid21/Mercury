import { NextResponse } from "next/server";
import { getMarket } from "@/lib/rater/blend";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { market } = await getMarket(id);
    if (!market) return NextResponse.json({ error: "Market not found" }, { status: 404 });
    return NextResponse.json(market, {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 503 });
  }
}
