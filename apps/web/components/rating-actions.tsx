import Link from "next/link";
import { fmtAgo } from "@/lib/format";
import type { Action } from "@/lib/history";
import type { Grade } from "@/lib/rater/types";
import { ExtLink } from "./ext-link";
import { GradeMark } from "./grade";

export interface ActionRow extends Action {
  name: string;
  protocol: string;
  logo: string | null;
}

const VERB: Record<Action["kind"], string> = { upgrade: "Upgraded", downgrade: "Downgraded", assigned: "First rated" };

/** Every change of grade the keeper has published to the ratings contract, newest first. */
export function RatingActions({ rows, txUrl }: { rows: ActionRow[]; txUrl: (h: string) => string }) {
  return (
    <div className="card overflow-hidden">
      <h2 className="border-b border-line px-6 py-4 text-[17px] font-bold tracking-[-0.02em]">Latest rating actions</h2>
      {rows.length === 0 ? (
        <p className="px-6 py-10 text-fg-2">The first grades publish on the keeper&apos;s next round.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={`${r.key}-${r.at}`} className="flex items-center justify-between gap-4 px-6 py-3.5">
              <div className="min-w-0">
                <Link href={`/markets/${r.pool}`} className="block truncate font-semibold hover:text-brand">
                  {r.name}
                </Link>
                <span className="block truncate text-[14px] text-fg-2">
                  {VERB[r.kind]} {fmtAgo(r.at)},{" "}
                  <ExtLink href={txUrl(r.tx)} className="underline decoration-line-2 hover:text-fg">
                    transaction
                  </ExtLink>
                </span>
              </div>
              <span className="flex flex-none items-center gap-1.5">
                {r.from && (
                  <>
                    <GradeMark grade={r.from as Grade} className="opacity-50" />
                    <span className="text-fg-3" aria-hidden>
                      →
                    </span>
                    <span className="sr-only">to</span>
                  </>
                )}
                <GradeMark grade={r.to} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
