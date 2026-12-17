import { getSnapshot } from "@/lib/rater/blend";
import { soft } from "@/lib/soft";

/**
 * Issuer icons, served from our origin and cached for a day, so pages do not hotlink third-party hosts.
 * Only URLs that the snapshot resolved from an issuer's stellar.toml are fetched, never one from the request.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const icons = (await getSnapshot().catch(soft("icon snapshot")))?.icons ?? {};
  const url = icons[symbol.toUpperCase()];
  if (!url || !url.startsWith("https://")) return new Response("Not found", { status: 404 });
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, next: { revalidate: 86400 } });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\//.test(type)) return new Response("Not found", { status: 404 });
    return new Response(await res.arrayBuffer(), {
      headers: { "content-type": type, "cache-control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  } finally {
    clearTimeout(t);
  }
}
