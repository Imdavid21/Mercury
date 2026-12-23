import { ExtLink } from "@/components/ext-link";
import { SDF_STANDARDS_URL } from "@/lib/rater/score";
import type { CheckStatus, StandardCheck } from "@/lib/rater/types";

const WORD: Record<CheckStatus, string> = { pass: "Met", partial: "Partly met", fail: "Not met", unknown: "Not readable" };
const TONE: Record<CheckStatus, string> = { pass: "text-good", partial: "text-weak", fail: "text-bad", unknown: "text-fg-3" };
const DOT: Record<CheckStatus, string> = { pass: "bg-good", partial: "bg-weak", fail: "bg-bad", unknown: "bg-fill-2" };

/** How many of the checks a market meets, for tables and summaries. */
export function standardsMet(checks: StandardCheck[] | undefined) {
  const list = checks ?? [];
  return { met: list.filter((c) => c.status === "pass").length, of: list.length };
}

/** The market read against SDF's DeFi security standards, one line per area, each with the evidence behind it. */
export function Standards({ checks }: { checks: StandardCheck[] }) {
  const { met, of } = standardsMet(checks);
  return (
    <section className="card p-6 sm:p-7" aria-label="SDF security standards">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-[22px] font-bold tracking-[-0.03em]">Against SDF&apos;s security standards</h2>
        <span className="num text-[15px] text-fg-2">
          <b className="font-semibold text-fg">{met}</b> of {of} met
        </span>
      </div>
      <p className="mt-1 text-[14px] leading-relaxed text-fg-2">
        Seven areas of the{" "}
        <ExtLink href={SDF_STANDARDS_URL} className="underline decoration-line-2 hover:text-fg">
          Stellar DeFi security standards
        </ExtLink>{" "}
        that public data can answer. A reading of evidence, not a certification.
      </p>
      <ul className="mt-4 divide-y divide-line">
        {checks.map((c) => (
          <li key={c.key} className="grid grid-cols-[10px_minmax(0,1fr)] gap-x-3.5 py-3.5 sm:grid-cols-[10px_minmax(0,1fr)_auto]">
            <i className={`mt-[7px] size-2.5 rounded-full ${DOT[c.status]}`} aria-hidden />
            <div className="min-w-0">
              <div className="font-semibold">{c.title}</div>
              <p className="mt-1 text-[14px] leading-relaxed text-fg-2">{c.evidence}</p>
            </div>
            <span className={`text-[14px] font-semibold max-sm:col-start-2 max-sm:mt-1.5 ${TONE[c.status]}`}>{WORD[c.status]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
