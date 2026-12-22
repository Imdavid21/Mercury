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
  const strongest = r.factors.slice().sort((a, b) => b.score - a.score)[0];
  const weakest = r.factors.slice().sort((a, b) => a.score - b.score)[0];
  const lead = r.caps.length
    ? `Held to ${r.grade} because it is ${r.caps[0].reason.charAt(0).toLowerCase()}${r.caps[0].reason.slice(1)}. Without the cap it would score ${r.rawScore}.`
    : `Scores ${r.score} of 100. ${strongest.name} is strongest at ${strongest.score}, ${weakest.name.toLowerCase()} weakest at ${weakest.score}.`;

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-10 sm:px-8">
      <nav className="text-sm text-fg-3" aria-label="Breadcrumb">
        <Link href="/#markets" className="hover:text-fg">Markets</Link>
        <span className="mx-2 text-fg-3">/</span>
        <span className="text-fg-2">{p.symbol}</span>
      </nav>
      <header className="mt-8">
        <div className="flex items-center gap-4">
          <TokenIcon symbol={p.symbol} size={44} />
          <h1 className="display text-[36px] sm:text-[48px]">{p.symbol}</h1>
        </div>
        <p className="mt-2 text-fg-3">{p.name}, issued by {p.issuer}</p>
        <p className="mt-4 max-w-[44rem] text-[17px] leading-relaxed text-fg-2">{lead}</p>
      </header>

      <section className="mt-8">
        <RatingCard
          grade={r.grade}
          score={r.score}
          rawScore={r.rawScore}
          stats={[
            { label: "loan-to-value at this grade", value: `${Math.round(r.ltv * 100)}%` },
            { label: "tokenized on Stellar", value: p.stellarUsd === null ? "not published" : fmtUsd(p.stellarUsd) },
            { label: "redemption", value: REDEEM[p.redemption] },
            { label: "price sources", value: String(p.priceSources.length) },
          ]}
          flags={[...r.caps.map((c) => `${c.reason}, capped at ${c.grade}`), ...(r.eligible ? [] : ["Only issuer-approved wallets can hold it"])]}
          factors={r.factors.map((f) => ({ name: f.name, score: f.score, weight: f.weight, note: f.note }))}
        />
      </section>

      <section className="mt-10 flex flex-wrap items-baseline gap-x-6 gap-y-2 text-sm text-fg-3">
        <span>Sources</span>
        {p.sources.map((src) => (
          <a key={src.url} className="text-brand hover:underline" href={src.url}>
            {src.label}
          </a>
        ))}
        {test && (
          <ExtLink className="text-brand hover:underline" href={contractUrl(test)}>
            t{p.symbol} on testnet
          </ExtLink>
        )}
        <span>
          Reviewed {new Date(`${REVIEWED}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}, collateral methodology v{ASSET_METHODOLOGY}
        </span>
      </section>
      {r.eligible && (
        <Link href={`/borrow?asset=${p.symbol}`} className="btn btn-primary mt-6">
          Borrow against t{p.symbol}
        </Link>
      )}
      {!r.eligible && (
        <p className="mt-6 max-w-2xl text-[15px] text-fg-2">
          Only wallets the issuer approves can hold {p.symbol}, so Mercury has no test token for it yet.
        </p>
      )}
    </div>
  );
}
