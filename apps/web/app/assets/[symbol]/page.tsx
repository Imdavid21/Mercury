import Link from "next/link";
import { notFound } from "next/navigation";
import { RatingCard } from "@/components/rating-card";
import { TokenIcon } from "@/components/token-icon";
import { PROFILES, REVIEWED } from "@/lib/assets/profiles";
import { ASSET_METHODOLOGY, rateAsset } from "@/lib/assets/score";
import { contractUrl, deskAssets } from "@/lib/testnet";
import { ExtLink } from "@/components/ext-link";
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
    <div className="mx-auto max-w-[1240px] px-5 pt-8 sm:px-8 lg:pt-12">
      <nav className="text-[14px] text-fg-2" aria-label="Breadcrumb">
        <Link href="/#markets" className="underline decoration-line-2 hover:text-fg">
          Ratings
        </Link>
      </nav>
      <header className="mt-6">
        <div className="flex items-center gap-4">
          <TokenIcon symbol={p.symbol} size={48} />
          <h1 className="display text-[40px] sm:text-[64px]">{p.symbol}</h1>
        </div>
        <p className="mt-4 text-fg-2">
          {p.name}, issued by {p.issuer}
        </p>
        {lead && <p className="mt-5 max-w-[44rem] text-[19px] leading-relaxed">{lead}</p>}
      </header>

      <section className="mt-10">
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

      <section className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <p className="flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-fg-2">
          <span>Reviewed {reviewed}, collateral methodology v{ASSET_METHODOLOGY}.</span>
          {p.sources.map((src) => (
            <ExtLink key={src.url} className="underline decoration-line-2 hover:text-fg" href={src.url}>
              {src.label}
            </ExtLink>
          ))}
          {test && (
            <ExtLink className="underline decoration-line-2 hover:text-fg" href={contractUrl(test)}>
              t{p.symbol} test token
            </ExtLink>
          )}
        </p>
        {r.eligible && (
          <Link href={`/borrow?asset=${p.symbol}`} className="btn btn-primary">
            Borrow against t{p.symbol}
          </Link>
        )}
      </section>
    </div>
  );
}
