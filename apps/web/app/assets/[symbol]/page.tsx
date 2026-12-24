import Link from "next/link";
import { notFound } from "next/navigation";
import { RatingCard } from "@/components/rating-card";
import { TokenIcon } from "@/components/token-icon";
import { PROFILES, REVIEWED } from "@/lib/assets/profiles";
import { ASSET_METHODOLOGY, rateAsset } from "@/lib/assets/score";
import { contractUrl, deskAssets } from "@/lib/testnet";
import { Info } from "@/components/info";
import { fmtUsd } from "@/lib/format";

/** Rebuilt at most once a minute; the mainnet snapshot underneath is shared and refreshed every five. */
export const revalidate = 60;
/** No pages are built ahead; each is built on first visit, then cached like the rest. */
export function generateStaticParams() {
  return [];
}

const REDEEM = { instant: "instant", "same-day": "same day", daily: "daily", t2: "T+2", weekly: "weekly" } as const;

export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const p = PROFILES.find((x) => x.symbol.toLowerCase() === symbol.toLowerCase());
  if (!p) return { title: "Asset" };
  const g = rateAsset(p).grade;
  return {
    title: `${p.symbol}, rated ${g}`,
    description: `${p.symbol} is rated ${g} as collateral by Mercury. See its factor scores, issuer and how much you can borrow against it on Stellar.`,
    alternates: { canonical: `/assets/${p.symbol}` },
  };
}

export default async function AssetPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const p = PROFILES.find((x) => x.symbol.toLowerCase() === symbol.toLowerCase());
  if (!p) notFound();
  const r = rateAsset(p);
  const test = deskAssets()[p.symbol];
  const lead = r.caps.length ? `Held to ${r.grade} because it is ${r.caps[0].reason.charAt(0).toLowerCase()}${r.caps[0].reason.slice(1)}. Without the cap it would score ${r.rawScore}.` : null;
  const reviewed = new Date(`${REVIEWED}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-4 sm:px-8 sm:pt-8 lg:pt-12">
      <nav className="text-[14px] text-fg-2" aria-label="Breadcrumb">
        <Link href="/#markets" className="underline decoration-line-2 hover:text-fg">
          Ratings
        </Link>
      </nav>
      <header className="mt-4 sm:mt-6">
        <div className="flex items-center gap-4">
          <TokenIcon symbol={p.symbol} size={48} />
          <h1 className="display text-[34px] sm:text-[64px]">{p.symbol}</h1>
          {r.eligible && (
            <Link href={`/borrow?asset=${p.symbol}`} className="btn btn-primary ml-auto">
              Borrow against it
            </Link>
          )}
        </div>
        <p className="mt-4 text-fg-2">
          {p.name}, issued by {p.issuer}
        </p>
        {lead && <p className="mt-4 max-w-[44rem] text-[17px] sm:mt-5 sm:text-[19px] leading-relaxed">{lead}</p>}
      </header>

      <section className="mt-6 sm:mt-10">
        <RatingCard
          grade={r.grade}
          score={r.score}
          stats={[
            { label: "Borrow limit", value: `${Math.round(r.ltv * 100)}%` },
            { label: "On Stellar", value: p.stellarUsd === null ? "n/a" : fmtUsd(p.stellarUsd) },
            { label: "Redemption", value: REDEEM[p.redemption] },
            { label: "Price sources", value: String(p.priceSources.length) },
          ]}
          flags={[...(r.caps.length > 1 ? r.caps.map((c) => `${c.reason}, capped at ${c.grade}`) : []), ...(r.eligible ? [] : [`Only wallets the issuer approves can hold ${p.symbol}, so it cannot be posted yet.`])]}
          factors={r.factors.map((f) => ({ name: f.name, score: f.score, weight: f.weight, lines: [], note: f.note }))}
        />
      </section>

      <section className="mt-10 sm:mt-14" aria-label="Sources">
        <div className="flex items-center gap-3">
          <h2 className="display text-[26px] sm:text-[40px]">What this is based on</h2>
          <Info label="When this was reviewed" href="/docs/methodology">
            Reviewed {reviewed} with collateral methodology v{ASSET_METHODOLOGY}. These facts are not onchain, so each one links to where it was read.
          </Info>
        </div>
        <ul className="mt-4 grid gap-3 sm:mt-6 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {[...p.sources, ...(test ? [{ label: "Test token contract", url: contractUrl(test) }] : [])].map((src) => {
            const host = new URL(src.url).hostname.replace(/^(www|app|digitalassets|curation)\./, "");
            return (
              <li key={src.url}>
                <a href={src.url} target="_blank" rel="noopener noreferrer" className="card group flex h-full items-center gap-4 p-4 sm:p-5 transition-colors hover:bg-raised">
                  <span className="grid size-12 flex-none place-items-center rounded-lg bg-fill text-[20px] font-bold uppercase group-hover:bg-white group-hover:text-black" aria-hidden>
                    {host[0]}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold leading-snug">{src.label}</span>
                    <span className="mt-0.5 block truncate text-[14px] text-fg-3">{host}</span>
                  </span>
                  <svg viewBox="0 0 16 16" className="ml-auto size-4 flex-none text-fg-3 group-hover:text-fg" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-label="Opens in a new tab">
                    <path d="M5 11 11 5M6 5h5v5" />
                  </svg>
                </a>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
