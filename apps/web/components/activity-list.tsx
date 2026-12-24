"use client";

import { useCallback, useState } from "react";
import type { Activity } from "@/lib/activity";
import { fmtAgo, money } from "@/lib/format";
import { useRefresh } from "@/lib/use-refresh";
import { ExtLink } from "./ext-link";
import { Info } from "./info";
import { TokenIcon } from "./token-icon";

const PAGE = 8;

/** What an account has done, newest first. Every row opens its transaction on the explorer. */
export function ActivityList({ load, explorer, note, stamp }: { load: () => Promise<Activity[]>; explorer: string; note: string; stamp?: string }) {
  const [rows, setRows] = useState<Activity[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const refresh = useCallback(async () => {
    try {
      setRows(await load());
      setFailed(false);
    } catch {
      setFailed(true);
    }
    // A new stamp means something just happened, so read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, stamp]);
  useRefresh(refresh);

  return (
    <section aria-label="Activity">
      <div className="mb-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h2 className="text-[20px] font-bold sm:text-[26px] tracking-[-0.03em]">Activity</h2>
          <Info label="Where this comes from">{note}</Info>
        </div>
        <ExtLink href={explorer} className="text-[14px] text-fg-2 underline decoration-line-2 hover:text-fg">
          Explorer
        </ExtLink>
      </div>
      <div className="card overflow-hidden">
        {rows === null && !failed && (
          <div className="animate-pulse divide-y divide-line" aria-label="Loading activity">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-4 px-6 py-4">
                <span className="size-9 rounded-full bg-fill" />
                <span className="h-4 w-40 rounded-sm bg-fill" />
                <span className="ml-auto h-4 w-20 rounded-sm bg-fill" />
              </div>
            ))}
          </div>
        )}
        {failed && !rows && (
          <div className="flex items-center justify-between gap-4 px-6 py-6 text-fg-2">
            The network did not answer.
            <button type="button" onClick={() => void refresh()} className="btn btn-secondary btn-sm">
              Try again
            </button>
          </div>
        )}
        {rows?.length === 0 && <p className="px-6 py-8 text-fg-2">Nothing yet. Your first transaction shows up here.</p>}
        {!!rows?.length && (
          <ul className="divide-y divide-line">
            {rows.slice(0, shown).map((r) => (
              <li key={r.id}>
                <a
                  href={`https://stellar.expert/explorer/${r.net === "mainnet" ? "public" : "testnet"}/tx/${r.tx}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:py-3.5 transition-colors hover:bg-raised sm:px-6"
                >
                  <TokenIcon symbol={r.symbol} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{r.what}</span>
                    <span className="block truncate text-[14px] text-fg-2">{r.where}</span>
                  </span>
                  <span className="ml-auto flex-none text-right">
                    {r.amount !== 0 && (
                      <span className={`num block font-semibold ${r.amount > 0 ? "text-good" : ""}`}>
                        {r.amount > 0 ? "+" : "-"}
                        {money(Math.abs(r.amount))} {r.symbol}
                      </span>
                    )}
                    <span className="block text-[13px] text-fg-3">{fmtAgo(r.at)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        {rows && rows.length > shown && (
          <button type="button" onClick={() => setShown((s) => s + 20)} className="block w-full border-t border-line py-4 text-[15px] font-semibold text-fg-2 hover:bg-raised hover:text-fg">
            Show more
          </button>
        )}
      </div>
    </section>
  );
}
