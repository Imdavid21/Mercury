import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const seen = new Map<string, number>();
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);

/**
 * Browser errors land here and are written to the server log, where Vercel keeps them with the request
 * (Runtime logs, filter "[mercury] client"). The same error from the same page is logged once a minute at most.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return new NextResponse(null, { status: 400 });
  const entry = {
    kind: clip(body.kind, 20) ?? "error",
    message: clip(body.message, 500) ?? "unknown",
    stack: clip(body.stack, 2000),
    digest: clip(body.digest, 64),
    page: clip(body.page, 300),
    agent: req.headers.get("user-agent")?.slice(0, 200),
  };
  const key = `${entry.page}|${entry.message}`;
  const now = Date.now();
  if ((seen.get(key) ?? 0) > now - 60_000) return new NextResponse(null, { status: 204 });
  seen.set(key, now);
  if (seen.size > 500) seen.clear();
  console.error("[mercury] client", JSON.stringify(entry));
  return new NextResponse(null, { status: 204 });
}
