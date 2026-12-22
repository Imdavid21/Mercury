import Link from "next/link";
import type { Action } from "@/lib/history";
import type { Grade } from "@/lib/rater/types";
import { GradeMark } from "./grade";
import { ProtocolLogo } from "./ratings-board";
import { ExtLink } from "@/components/ext-link";
import { fmtAgo } from "@/lib/format";

export interface ActionRow extends Action {
  name: string;
  protocol: string;
  logo: string | null;
}

const VERB: Record<Action["kind"], string> = { upgrade: "Upgraded", downgrade: "Downgraded", assigned: "Assigned" };
const ARROW: Record<Action["kind"], string> = { upgrade: "↑", downgrade: "↓", assigned: "•" };
const TONE: Record<Action["kind"], string> = { upgrade: "text-good bg-good-tint", downgrade: "text-bad bg-bad-tint", assigned: "text-fg-2 bg-fill" };

/** The ratings ledger: every change of grade the keeper has published to the ratings contract. */
export function RatingActions({ rows, txUrl }: { rows: ActionRow[]; txUrl: (h: string) => string }) {
  return (
    <div className="card overflow-hidden shadow-float">
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <span className="flex items-center gap-2 text-[14px] font-semibold">
          <i className="live-dot h-[7px] w-[7px] rounded-full bg-good" />
          Rating actions
        </span>
        <span className="text-[13px] text-fg-3">From the ratings contract</span>
      </div>
      {rows.length === 0 ? (
        <p className="px-5 py-10 text-center text-[14px] text-fg-2">The first grades publish on the keeper&apos;s next round.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={`${r.key}-${r.at}`} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3">
              <span className={`grid h-7 w-7 place-items-center rounded-full text-[14px] font-semibold ${TONE[r.kind]}`} aria-hidden>
                {ARROW[r.kind]}
              </span>
              <div className="min-w-0">
                <Link href={`/markets/${r.pool}`} className="block truncate text-[14px] font-medium hover:text-brand">
                  {r.name}
                </Link>
                <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[13px] text-fg-3">
                  <ProtocolLogo src={r.logo} name={r.protocol} size={12} />
                  <span className="truncate">
                    {VERB[r.kind]} {fmtAgo(r.at)}
                  </span>
                  <ExtLink href={txUrl(r.tx)} className="hidden flex-none hover:text-fg hover:underline sm:inline">
                    view transaction
                  </ExtLink>
                </span>
              </div>
              <span className="flex items-center gap-1.5">
                {r.from && (
                  <>
                    <GradeMark grade={r.from as Grade} className="opacity-60" />
                    <span className="text-fg-3">→</span>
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
