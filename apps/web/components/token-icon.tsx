"use client";

import { useState } from "react";

/** Logos with a known public source. Anything else gets a geometric badge built from its symbol. */
const LOGOS: Record<string, string> = {
  USDC: "https://cdn.morpho.org/assets/logos/usdc.svg",
  EURC: "https://cdn.morpho.org/assets/logos/eurc.svg",
  BTC: "https://cdn.morpho.org/assets/logos/wbtc.svg",
  ETH: "https://cdn.morpho.org/assets/logos/weth.svg",
};

const PALETTE: [string, string][] = [
  ["#26324f", "#8fb4ff"],
  ["#1f3a37", "#7fd8cb"],
  ["#3d3320", "#ffcc7a"],
  ["#402a24", "#ffab8a"],
  ["#2a2d52", "#a9b1ff"],
  ["#3a2740", "#e0a8ee"],
];
const SHAPES = [
  (c: string) => <circle cx="16" cy="16" r="14" fill={c} />,
  (c: string) => <path d="M16 2 28.1 9v14L16 30 3.9 23V9Z" fill={c} />,
  (c: string) => <rect x="3" y="3" width="26" height="26" rx="7" fill={c} />,
  (c: string) => <path d="M10 2.5h12L29.5 10v12L22 29.5H10L2.5 22V10Z" fill={c} />,
];
const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

function Badge({ symbol, size }: { symbol: string; size: number }) {
  const h = hash(symbol.toUpperCase());
  const [bg, fg] = PALETTE[h % PALETTE.length];
  const shape = SHAPES[(h >>> 3) % SHAPES.length];
  const label = symbol.replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={symbol} className="block flex-none">
      {shape(bg)}
      <text
        x="16"
        y="16"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={label.length > 3 ? 8 : label.length > 2 ? 9.5 : 11.5}
        fontWeight={700}
        fill={fg}
        fontFamily="Inter Variable, Inter, sans-serif"
      >
        {label}
      </text>
    </svg>
  );
}

export function TokenIcon({ symbol, size = 28 }: { symbol: string; size?: number }) {
  const [bad, setBad] = useState(false);
  const src = LOGOS[symbol.toUpperCase()];
  if (!src || bad) return <Badge symbol={symbol} size={size} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      width={size}
      height={size}
      alt={symbol}
      loading="lazy"
      onError={() => setBad(true)}
      className="block flex-none rounded-full bg-surface object-contain"
    />
  );
}

/** USDC first, then the collateral that carries the most borrowing power, overlapped. */
export function PairIcon({ symbols, size = 28 }: { symbols: string[]; size?: number }) {
  return (
    <span className="flex flex-none items-center">
      {symbols.slice(0, 3).map((s, i) => (
        <span
          key={s + i}
          className="rounded-full ring-2 ring-surface"
          style={{ marginLeft: i ? -size * 0.32 : 0, zIndex: 3 - i }}
        >
          <TokenIcon symbol={s} size={size} />
        </span>
      ))}
    </span>
  );
}
