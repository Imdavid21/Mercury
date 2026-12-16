import { getHistory, lastHistoryError } from "@/lib/history";

export const dynamic = "force-dynamic";

/** Grade history read back from the ratings contract's events. */
export async function GET() {
  const h = await getHistory();
  return Response.json({
    since: h.since,
    markets: Object.keys(h.series).length,
    points: Object.values(h.series).reduce((a, s) => a + s.length, 0),
    actions: h.actions.slice(0, 50),
    error: lastHistoryError,
  });
}
