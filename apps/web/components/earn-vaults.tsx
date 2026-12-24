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
  const deskCard = (
        <button
          key="desk"
          type="button"
          role="radio"
          aria-checked={sel === "desk"}
          data-vault="Desk"
          onClick={() => setSel("desk")}
          className={`card p-6 text-left transition-colors sm:p-7 ${sel === "desk" ? "!border-white bg-fill" : "hover:bg-fill"}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <span>
              <span className="block text-[28px] font-bold leading-none tracking-[-0.04em]">Borrowers</span>
              <span className="mt-2.5 block text-[14px] text-fg-2">Lend straight to the borrowing desk</span>
            </span>
            <span className="w-full sm:w-auto sm:text-right">
              <span className="figure block text-[28px] leading-none text-brand">{desk.apy === null ? "n/a" : `${(desk.apy * 100).toFixed(2)}%`}</span>
              <span className="mt-1.5 block text-[14px] text-fg-2">APY now</span>
            </span>
          </div>
        </button>
  );
  return (
    <div>
      <div className="mb-5 flex">
        <Segmented id="earn-sort" value={by} onChange={setBy} options={[{ value: "yield", label: "Highest yield" }, { value: "safety", label: "Safest" }]} />
      </div>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="flex flex-col gap-4" role="radiogroup" aria-label="Vaults">
        {order.map((id) => {
          const c = cards.find((x) => x.key === id);
          if (!c) return deskCard;
          const on = sel === c.key;
          return (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={on}
              data-vault={c.name}
              onClick={() => setSel(c.key)}
              className={`card p-6 text-left transition-colors sm:p-7 ${on ? "!border-white bg-fill" : "hover:bg-fill"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <span className="flex items-center gap-3">
                  <span className="text-[28px] font-bold leading-none tracking-[-0.04em]">{c.name}</span>
                  <span className="flex items-center gap-2 text-[14px] text-fg-2">
                    Floor <GradeMark grade={c.floor} />
                  </span>
                </span>
                <span className="w-full sm:w-auto sm:text-right">
                  <span className={`figure block text-[28px] leading-none ${c.lending && c.apy > 0 ? "text-brand" : "text-fg-3"}`}>{c.total === null ? "n/a" : `${(c.apy * 100).toFixed(2)}%`}</span>
                  <span className="mt-1.5 block text-[14px] text-fg-2">APY now</span>
                </span>
              </div>
              <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-line pt-5">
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
