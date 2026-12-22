import { getSnapshot } from "@/lib/rater/blend";
import { soft } from "@/lib/soft";

/**
 * Issuer icons, served from our origin and cached for a day, so pages do not hotlink third-party hosts.
 * Only URLs that the snapshot resolved from an issuer's stellar.toml are fetched, never one from the request.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const icons = (await getSnapshot().catch(soft("icon snapshot")))?.icons ?? {};
  const s = symbol.toUpperCase();
  // tUSDY is the test stand-in for USDY.
  const url = icons[s] ?? (s.startsWith("T") ? icons[s.slice(1)] : undefined);
  if (!url || !url.startsWith("https://")) return missing();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, next: { revalidate: 86400 } });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\//.test(type)) return missing();
    return new Response(await res.arrayBuffer(), {
      headers: { "content-type": type, "cache-control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400" },
    });
  } catch {
    return missing();
  } finally {
    clearTimeout(t);
  }
}

/** No icon for this symbol. Cached for an hour so pages do not ask again on every view. */
function missing() {
  return new Response("Not found", { status: 404, headers: { "cache-control": "public, max-age=3600, s-maxage=3600" } });
}
