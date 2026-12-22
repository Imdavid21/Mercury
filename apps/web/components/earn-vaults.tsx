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
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="flex flex-col gap-3" role="radiogroup" aria-label="Vaults">
        {cards.map((c) => {
          const on = sel === c.key;
          return (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setSel(c.key)}
              className={`card p-6 text-left transition-shadow ${on ? "ring-2 ring-brand" : "hover:shadow-[0_0_0_1px_var(--color-line-2)]"}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-3">
                  <span className="text-[22px] font-semibold tracking-[-0.02em]">{c.name}</span>
                  <span className="flex items-center gap-1.5 text-[13px] text-fg-2">
                    Floor <GradeMark grade={c.floor} />
                  </span>
                </span>
                <span className="w-full leading-tight sm:w-auto sm:text-right">
                  <span className={`figure block text-[22px] ${c.mainnetApy === null ? "text-fg-3" : "text-fg"}`}>
                    {c.mainnetApy === null ? "No market" : `${(c.mainnetApy * 100).toFixed(2)}%`}
                  </span>
                  <span className="text-[13px] text-fg-3">{c.mainnetApy === null ? "clears this floor on mainnet" : "APY on mainnet at this floor"}</span>
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <dt className="text-[13px] text-fg-3">Testnet vault assets</dt>
                  <dd className="figure mt-0.5 text-[17px]">{c.total === null ? "Not read" : `${fmt(c.total)} USDC`}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-fg-3">Lent out</dt>
                  <dd className="figure mt-0.5 text-[17px]">{Math.round(c.lentShare * 100)}%</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-fg-3">Testnet vault APY</dt>
                  <dd className="figure mt-0.5 text-[17px]">{`${((c.lending ? c.apy : 0) * 100).toFixed(2)}%`}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-fg-3">Status</dt>
                  <dd className={`mt-0.5 text-[15px] font-medium ${c.lending ? "text-good" : "text-weak"}`}>{c.lending ? "Lending" : "Holding cash"}</dd>
                </div>
              </dl>
              <p className="mt-4 border-t border-line pt-3 text-[13px] text-fg-2">
                On mainnet, this floor admits {c.admits} of {c.of} rated markets{c.admits ? `, holding ${c.admitsUsd}` : ""}. {c.caps}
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
