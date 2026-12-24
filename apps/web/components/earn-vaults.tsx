"use client";

import { useState } from "react";
import { VAULTS } from "@/lib/testnet";
import { GRADES, type Grade } from "@/lib/rater/types";
import { GradeMark } from "./grade";
import { DeskLend } from "./desk-lend";
import { Segmented } from "./ui";
import { VaultDesk, type VaultInfo } from "./vault-desk";

type Key = (typeof VAULTS)[number]["key"];

export interface VaultCard {
  key: Key;
  name: string;
  floor: Grade;
  apy: number;
  lending: boolean;
  /** Lending now, allowed to lend but not yet allocated, holding cash under its floor, or not read. */
  state: "lending" | "ready" | "cash" | "unread";
  total: number | null;
  lentShare: number;
}

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const STATE_WORD = { lending: "Lending", ready: "Ready to lend", cash: "Holding cash", unread: "Not read" } as const;
const STATE_TONE = { lending: "text-good", ready: "text-fg", cash: "text-weak", unread: "text-fg-3" } as const;

/** Vault cards and the deposit panel share one selection: pick a card, and the panel is that vault. */
export function EarnVaults({ cards, desk }: { cards: VaultCard[]; desk: { apy: number | null } }) {
  const [by, setBy] = useState<"yield" | "safety">("yield");
  const items: { id: Key | "desk"; apy: number; floor: number }[] = [
    ...cards.map((c) => ({ id: c.key, apy: c.apy, floor: GRADES.indexOf(c.floor) })),
    // The desk lends on BBB collateral or better.
    { id: "desk" as const, apy: desk.apy ?? 0, floor: GRADES.indexOf("BBB") },
  ];
  // Ties go to the higher floor, then to the vault over the desk.
  const order = items.sort((a, b) => (by === "yield" ? b.apy - a.apy || b.floor - a.floor : b.floor - a.floor || Number(a.id === "desk") - Number(b.id === "desk"))).map((x) => x.id);
  const [picked, setSel] = useState<Key | "desk" | null>(null);
  const sel = picked ?? order[0];
  const info: Record<string, VaultInfo> = Object.fromEntries(cards.map((c) => [c.key, { apy: c.apy, lending: c.lending, state: c.state }]));
  const box = (on: boolean) =>
    `w-full text-left transition-colors max-lg:px-5 max-lg:py-4 lg:rounded-card lg:border lg:p-7 ${on ? "bg-fill lg:border-white" : "hover:bg-fill lg:border-line-2 lg:bg-raised"}`;
  return (
    <div>
      <div className="mb-4 flex lg:mb-5">
        <Segmented id="earn-sort" value={by} onChange={setBy} options={[{ value: "yield", label: "Highest yield" }, { value: "safety", label: "Safest" }]} />
      </div>
    <div className="grid items-start gap-4 lg:gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
      {/* On a phone this is one short list, so the deposit panel it controls stays in view right below it. */}
      <div className="max-lg:divide-y max-lg:divide-line max-lg:overflow-hidden max-lg:rounded-card max-lg:border max-lg:border-line-2 max-lg:bg-raised lg:flex lg:flex-col lg:gap-4" role="radiogroup" aria-label="Vaults">
        {order.map((id) => {
          const c = cards.find((x) => x.key === id);
          const on = sel === id;
          const apy = c ? (c.total === null ? null : c.apy) : desk.apy;
          return (
            <button key={id} type="button" role="radio" aria-checked={on} data-vault={c ? c.name : "Desk"} onClick={() => setSel(id)} className={box(on)}>
              <span className="flex items-center justify-between gap-4 lg:items-start">
                <span className="flex min-w-0 items-center gap-3.5">
                  <i aria-hidden className={`grid size-5 flex-none place-items-center rounded-full ring-1 lg:hidden ${on ? "bg-white ring-white" : "ring-line-2"}`}>
                    {on && <i className="size-2 rounded-full bg-black" />}
                  </i>
                  <span className="min-w-0 lg:flex lg:items-center lg:gap-3">
                    <span className="flex items-center gap-2.5 text-[17px] font-bold leading-tight tracking-[-0.03em] lg:text-[28px] lg:leading-none lg:tracking-[-0.04em]">{c ? c.name : "Borrowers"}</span>
                    <span className="mt-0.5 block text-[13px] text-fg-2 lg:hidden">{c ? `Lends at ${c.floor} or better` : "Straight to the borrowing desk"}</span>
                    {c && (
                      <span className="flex items-center gap-2 text-[14px] text-fg-2 max-lg:hidden">
                        Floor <GradeMark grade={c.floor} />
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex-none text-right">
                  <span className={`figure block text-[20px] leading-none lg:text-[28px] ${apy ? "text-brand" : "text-fg-3"}`}>{apy === null ? "n/a" : `${(apy * 100).toFixed(2)}%`}</span>
                  <span className="mt-1 block text-[13px] text-fg-2 lg:mt-1.5 lg:text-[14px]">
                    <span className="max-lg:hidden">APY now</span>
                    <span className={`lg:hidden ${c && c.state !== "lending" ? STATE_TONE[c.state] : ""}`}>{c && c.state !== "lending" ? STATE_WORD[c.state] : "APY now"}</span>
                  </span>
                </span>
              </span>
              {!c && <span className="mt-2.5 block text-[14px] text-fg-2 max-lg:hidden">Lend straight to the borrowing desk</span>}
              {c && (
                <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-line pt-5 max-lg:hidden">
                  <div>
                    <dt className="text-[14px] text-fg-2">In the vault</dt>
                    <dd className="mt-1 font-semibold">{c.total === null ? "n/a" : `${fmt(c.total)} USDC`}</dd>
                  </div>
                  <div>
                    <dt className="text-[14px] text-fg-2">Lent out</dt>
                    <dd className="mt-1 font-semibold">{c.total === null ? "n/a" : `${Math.round(c.lentShare * 100)}%`}</dd>
                  </div>
                  <div>
                    <dt className="text-[14px] text-fg-2">Status</dt>
                    <dd className={`mt-1 font-semibold ${STATE_TONE[c.state]}`}>{STATE_WORD[c.state]}</dd>
                  </div>
                </dl>
              )}
            </button>
          );
        })}
      </div>
      <div className="lg:sticky lg:top-24">
        {sel === "desk" ? <DeskLend /> : <VaultDesk key={sel} info={info} selected={sel} />}
      </div>
    </div>
    </div>
  );
}
