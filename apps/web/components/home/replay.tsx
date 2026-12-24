import Link from "next/link";
import { ExtLink } from "@/components/ext-link";
import { GradeLetter } from "@/components/grade";
import { midSentence } from "@/lib/board";
import { UNKNOWN, YIELDBLOX_FACTS, replaySweep, yieldbloxBefore } from "@/lib/rater/replay";
import { rate } from "@/lib/rater/score";

const REPO = "https://github.com/Imdavid21/Mercury";

/**
 * The YieldBlox pool scored as it stood the day before it was drained, with and without the thin-market rule.
 * Both grades are computed here from lib/rater/replay.ts, the same inputs the test suite sweeps.
 */
export function Replay() {
  const pool = yieldbloxBefore();
  const withRule = rate(pool);
  const sweep = replaySweep();
  const cap = withRule.caps.find((c) => /USTRY/.test(c.reason));
  const range = (r: [string, string]) => (r[0] === r[1] ? r[0] : `${r[0]} to ${r[1]}`);

  return (
    <section className="card overflow-hidden" aria-label="YieldBlox replay">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="p-6 sm:p-8">
          <h2 className="display text-[32px] sm:text-[40px]">YieldBlox, the day before</h2>
          <p className="mt-4 max-w-[40rem] leading-relaxed text-fg-2">
            On 22 Feb 2026 an attacker pushed the price of USTRY to about a hundred times its value on the Stellar DEX, where almost none of it traded, then
            borrowed $10.97M from the YieldBlox pool against it. Mercury reads where a pool&apos;s oracle takes each price from and how much of the asset trades
            there. Run on the pool as it stood on 21 Feb, that one check moves the grade.
          </p>
          <ul className="mt-6 divide-y divide-line">
            {YIELDBLOX_FACTS.map((f) => (
              <li key={f.label} className="py-3.5">
                <div className="font-semibold">{f.label}</div>
                <p className="mt-1 text-[14px] leading-relaxed text-fg-2">
                  {f.value}{" "}
                  <ExtLink href={f.url} className="whitespace-nowrap underline decoration-line-2 hover:text-fg">
                    {f.source}
                  </ExtLink>
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col justify-between gap-8 border-line bg-fill p-6 sm:p-8 max-lg:border-t lg:border-l">
          <div className="grid grid-cols-2 gap-6">
            <div>
              <p className="text-[14px] text-fg-2">Without the rule</p>
              <div className="mt-3">
                <GradeLetter grade={sweep.without[1]} size={72} />
              </div>
              <p className="mt-3 text-[14px] leading-relaxed text-fg-3">At best. {range(sweep.without)} across the cases below.</p>
            </div>
            <div>
              <p className="text-[14px] text-fg-2">With it</p>
              <div className="mt-3">
                <GradeLetter grade={sweep.withRule[1]} size={72} />
              </div>
              <p className="mt-3 text-[14px] leading-relaxed text-fg-3">In all {sweep.cases} cases.</p>
            </div>
          </div>
          <div>
            {cap && <p className="leading-relaxed">Held at B because {midSentence(cap.reason)}.</p>}
            <p className="mt-3 text-[14px] leading-relaxed text-fg-2">
              Mercury did not exist then, so this is a reconstruction. The public record leaves out {UNKNOWN.length} inputs for that day, the pool&apos;s backstop
              among them, so both grades are computed for {sweep.cases} combinations of what they could have been.
            </p>
            <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[14px]">
              <Link href="/docs/methodology#thin-markets" className="underline decoration-line-2 hover:text-brand">
                The rule
              </Link>
              <ExtLink href={`${REPO}/blob/main/apps/web/lib/rater/replay.test.ts`} className="underline decoration-line-2 hover:text-brand">
                The test
              </ExtLink>
              <Link href={`/markets/${pool.pool}`} className="underline decoration-line-2 hover:text-brand">
                The pool today
              </Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
