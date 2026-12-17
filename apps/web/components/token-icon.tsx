"use client";

import { createContext, useContext, useState } from "react";

/** Vendored logos for the commonest assets; everything else comes from the issuer's stellar.toml via IconsProvider. */
const LOCAL: Record<string, string> = {
  USDC: "/tokens/USDC.svg",
  XLM: "/tokens/XLM.svg",
  BTC: "/tokens/BTC.svg",
  ETH: "/tokens/ETH.svg",
};

const IconsContext = createContext<Record<string, string>>({});

export function IconsProvider({ icons, children }: { icons: Record<string, string>; children: React.ReactNode }) {
  return <IconsContext.Provider value={icons}>{children}</IconsContext.Provider>;
}

/** Test tokens borrow the icon of what they stand in for: tUSDY shows USDY. */
function lookup(icons: Record<string, string>, symbol: string) {
  const s = symbol.toUpperCase();
  const local = LOCAL[s] ?? (s.startsWith("T") ? LOCAL[s.slice(1)] : undefined);
  if (local) return local;
  // Issuer icons go through our own cached route rather than the issuer's host.
  const key = icons[s] ? s : s.startsWith("T") && icons[s.slice(1)] ? s.slice(1) : null;
  return key ? `/api/icon/${key}` : undefined;
}

const PALETTE: [string, string][] = [
  ["#e8ecfb", "#2a4bf2"],
  ["#e3f2ed", "#0f8a5f"],
  ["#fbf1e2", "#9a5c0e"],
  ["#f3e8f7", "#7b3d94"],
  ["#e5f1f4", "#17788c"],
  ["#eceef2", "#46536a"],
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
  const shape = SHAPES[0];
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
        fontFamily="IBM Plex Sans Variable, sans-serif"
      >
        {label}
      </text>
    </svg>
  );
}

export function TokenIcon({ symbol, size = 28 }: { symbol: string; size?: number }) {
  const [bad, setBad] = useState(false);
  const src = lookup(useContext(IconsContext), symbol);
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
          className="rounded-full bg-surface ring-2 ring-surface"
          style={{ marginLeft: i ? -size * 0.32 : 0, zIndex: 3 - i }}
        >
          <TokenIcon symbol={s} size={size} />
        </span>
      ))}
    </span>
  );
}
