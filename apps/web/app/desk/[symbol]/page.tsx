import Link from "next/link";
import { notFound } from "next/navigation";
import { RatingCard } from "@/components/rating-card";
import { TokenIcon } from "@/components/token-icon";
import { PROFILES, REVIEWED } from "@/lib/assets/profiles";
import { ASSET_METHODOLOGY, rateAsset } from "@/lib/assets/score";
import { contractUrl, deskAssets } from "@/lib/testnet";

export const dynamic = "force-dynamic";

const usd = (n: number) => (n >= 999.5e6 ? `$${(n / 1e9).toFixed(2)}B` : n >= 999.5e3 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);
const REDEEM = { instant: "instant", "same-day": "same day", daily: "daily", t2: "T+2", weekly: "weekly" } as const;

export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const p = PROFILES.find((x) => x.symbol.toLowerCase() === symbol.toLowerCase());
  return { title: p ? `${p.symbol}, rated ${rateAsset(p).grade}` : "Asset" };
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
    <div className="mx-auto max-w-[1180px] px-6 pt-10">
      <nav className="text-sm text-fg-3" aria-label="Breadcrumb">
        <Link href="/desk" className="hover:text-fg">Collateral desk</Link>
        <span className="mx-2 text-fg-3">/</span>
        <span className="text-fg-2">{p.symbol}</span>
      </nav>
      <header className="mt-8">
        <div className="flex items-center gap-4">
          <TokenIcon symbol={p.symbol} size={44} />
          <h1 className="display text-[44px] leading-[1.05] sm:text-[60px]">{p.symbol}</h1>
        </div>
        <p className="mt-3 text-[17px] text-fg-2">{p.name}, issued by {p.issuer}.</p>
        <p className="mt-4 max-w-[44rem] text-[17px] leading-relaxed text-fg">{lead}</p>
      </header>

      <section className="mt-8">
        <RatingCard
          grade={r.grade}
          score={r.score}
          rawScore={r.rawScore}
          stats={[
            { label: "loan-to-value at this grade", value: `${Math.round(r.ltv * 100)}%` },
            { label: "tokenized on Stellar", value: p.stellarUsd === null ? "not published" : usd(p.stellarUsd) },
            { label: "redemption", value: REDEEM[p.redemption] },
            { label: "price sources", value: String(p.priceSources.length) },
          ]}
          flags={[...r.caps.map((c) => `${c.reason}, capped at ${c.grade}`), ...(r.eligible ? [] : ["Only issuer-approved wallets can hold it"])]}
          factors={r.factors.map((f) => ({ name: f.name, score: f.score, weight: f.weight, note: `${f.weight}% of the score` }))}
        />
      </section>

      <div className="mt-12 grid gap-14 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="min-w-0">
          <h2 className="display text-[30px] leading-tight">What each factor read</h2>
          <div className="mt-5 divide-y divide-line border-y border-line">
            {r.factors.map((f) => (
              <div key={f.key} className="grid gap-2 py-5 sm:grid-cols-[200px_1fr]">
                <div>
                  <h3 className="font-semibold">{f.name}</h3>
                  <p className="text-sm text-fg-3">{f.score} of 100, weight {f.weight}%</p>
                </div>
                <p className="text-[15px] leading-relaxed text-fg-2">{f.note}</p>
              </div>
            ))}
          </div>
          {!r.eligible && (
            <p className="mt-6 max-w-2xl text-[15px] leading-relaxed text-fg-2">
              {p.symbol} grades well, but only wallets the issuer has approved can hold it. The desk contract can lend against it only once the issuer
              approves the desk&apos;s address, so it has no test token here.
            </p>
          )}
        </section>
        <aside className="space-y-8 lg:sticky lg:top-24 lg:self-start">
          <section>
            <h3 className="mb-3 border-b border-line pb-3 text-[14px] font-semibold">Sources</h3>
            <ul className="space-y-2 text-sm">
              {p.sources.map((s) => (
                <li key={s.url}>
                  <a className="text-brand-soft hover:underline" href={s.url}>{s.label}</a>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-fg-3">Profile reviewed {REVIEWED}. Methodology v{ASSET_METHODOLOGY}.</p>
          </section>
          {test && (
            <section>
              <h3 className="mb-3 border-b border-line pb-3 text-[14px] font-semibold">Testnet stand-in</h3>
              <p className="text-sm text-fg-2">
                t{p.symbol} carries this grade on testnet:{" "}
                <a className="font-mono text-xs text-brand-soft hover:underline" href={contractUrl(test)}>{test.slice(0, 5)}…{test.slice(-5)}</a>
              </p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
