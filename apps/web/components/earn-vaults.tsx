"use client";

import { useState } from "react";
import { VAULTS } from "@/lib/testnet";
import type { Grade } from "@/lib/rater/types";
import { GradeMark } from "./grade";
import { VaultDesk, type VaultInfo } from "./vault-desk";

type Key = (typeof VAULTS)[number]["key"];

export interface VaultCard {
  key: Key;
  name: string;
  floor: Grade;
  apy: number;
  lending: boolean;
  total: number | null;
  lentShare: number;
  admits: number;
  of: number;
  admitsUsd: string;
  /** Value-weighted supply APY of the mainnet markets this floor admits today; null when it admits none. */
  mainnetApy: number | null;
  caps: string;
}

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });

/** Vault cards and the deposit panel share one selection: pick a card, and the panel is that vault. */
export function EarnVaults({ cards }: { cards: VaultCard[] }) {
  const [sel, setSel] = useState<Key>("core");
  const info: Record<string, VaultInfo> = Object.fromEntries(cards.map((c) => [c.key, { apy: c.apy, lending: c.lending }]));
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="flex flex-col gap-4" role="radiogroup" aria-label="Vaults">
        {cards.map((c) => {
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
                  <span className={`figure block text-[28px] leading-none ${c.mainnetApy === null ? "text-fg-3" : "text-brand"}`}>
                    {c.mainnetApy === null ? "None" : `${(c.mainnetApy * 100).toFixed(2)}%`}
                  </span>
                  <span className="mt-1.5 block text-[14px] text-fg-2">{c.mainnetApy === null ? "No mainnet market clears this floor" : "APY on mainnet at this floor"}</span>
                </span>
              </div>
              <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-line pt-5">
                <div>
                  <dt className="text-[14px] text-fg-2">Test vault</dt>
                  <dd className="mt-1 font-semibold">{c.total === null ? "Not read" : `${fmt(c.total)} USDC`}</dd>
                </div>
                <div>
                  <dt className="text-[14px] text-fg-2">Lent out</dt>
                  <dd className="mt-1 font-semibold">{Math.round(c.lentShare * 100)}%</dd>
                </div>
                <div>
                  <dt className="text-[14px] text-fg-2">Status</dt>
                  <dd className={`mt-1 whitespace-nowrap font-semibold ${c.lending ? "text-good" : "text-weak"}`}>{c.lending ? "Lending" : "Holding cash"}</dd>
                </div>
              </dl>
              <p className="mt-5 text-[14px] text-fg-2">
                {c.of > 0 && `Admits ${c.admits} of ${c.of} mainnet markets${c.admits ? `, ${c.admitsUsd} between them` : ""}. `}
                {c.caps}
              </p>
            </button>
          );
        })}
      </div>
      <div className="lg:sticky lg:top-24">
        <VaultDesk info={info} selected={sel} onSelect={setSel} />
      </div>
    </div>
  );
}
