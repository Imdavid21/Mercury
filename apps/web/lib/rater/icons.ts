import "server-only";
import { viewOn } from "@/lib/chain/mainnet";

/**
 * Token icons from the source: a Stellar asset contract's name() is "CODE:ISSUER", the issuer account names a
 * home domain, and that domain's stellar.toml lists an image for each currency it issues.
 */

const HORIZON = "https://horizon.stellar.org";
const LOCAL: Record<string, string> = { XLM: "/tokens/XLM.svg", USDC: "/tokens/USDC.svg", BTC: "/tokens/BTC.svg", ETH: "/tokens/ETH.svg" };
const DAY = 24 * 3600 * 1000;

const byAsset = new Map<string, { at: number; url: string | null }>();
const tomlCache = new Map<string, { at: number; text: string | null }>();

async function timed(url: string, ms = 4000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal, next: { revalidate: 86400 } });
  } finally {
    clearTimeout(t);
  }
}

async function toml(domain: string) {
  const hit = tomlCache.get(domain);
  if (hit && Date.now() - hit.at < DAY) return hit.text;
  let text: string | null = null;
  try {
    const res = await timed(`https://${domain}/.well-known/stellar.toml`);
    if (res.ok) text = await res.text();
  } catch {
    text = null;
  }
  tomlCache.set(domain, { at: Date.now(), text });
  return text;
}

/** The image of one [[CURRENCIES]] entry, matched by code and issuer. */
export function imageFromToml(text: string, code: string, issuer: string): string | null {
  for (const block of text.split(/\[\[\s*CURRENCIES\s*\]\]/i).slice(1)) {
    const body = block.split(/\n\s*\[/)[0];
    const get = (k: string) => body.match(new RegExp(`^\\s*${k}\\s*=\\s*"([^"]*)"`, "mi"))?.[1];
    if (get("code")?.toUpperCase() !== code.toUpperCase()) continue;
    const iss = get("issuer");
    if (iss && iss !== issuer) continue;
    const img = get("image");
    if (img && /^https:\/\//.test(img)) return img;
  }
  return null;
}

async function resolve(rpcUrl: string, assetId: string, symbol: string): Promise<string | null> {
  const local = LOCAL[symbol.toUpperCase()];
  if (local) return local;
  let name = "";
  try {
    name = await viewOn<string>(rpcUrl, assetId, "name");
  } catch {
    return null;
  }
  if (name === "native") return LOCAL.XLM;
  const [code, issuer] = name.split(":");
  if (!code || !issuer || !issuer.startsWith("G")) return null;
  if (LOCAL[code.toUpperCase()]) return LOCAL[code.toUpperCase()];
  try {
    const res = await timed(`${HORIZON}/accounts/${issuer}`);
    if (!res.ok) return null;
    const domain = (await res.json()).home_domain as string | undefined;
    if (!domain) return null;
    const text = await toml(domain);
    return text ? imageFromToml(text, code, issuer) : null;
  } catch {
    return null;
  }
}

/** Symbol to icon URL for every asset given. Unknown icons are left out, and the UI draws a badge instead. */
export async function iconsFor(rpcUrl: string, assets: { id: string; symbol: string }[]) {
  const out: Record<string, string> = {};
  const unique = [...new Map(assets.map((a) => [a.id, a])).values()];
  await Promise.all(
    unique.map(async (a) => {
      const hit = byAsset.get(a.id);
      let url = hit && Date.now() - hit.at < DAY ? hit.url : undefined;
      if (url === undefined) {
        url = await resolve(rpcUrl, a.id, a.symbol);
        byAsset.set(a.id, { at: Date.now(), url });
      }
      if (url) out[a.symbol.toUpperCase()] = url;
    }),
  );
  return out;
}
