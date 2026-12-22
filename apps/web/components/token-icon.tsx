"use client";

import { useEffect, useRef, useState } from "react";

/** Vendored logos for the commonest assets; everything else comes from the issuer's stellar.toml through /api/icon. */
const LOCAL: Record<string, string> = {
  USDC: "/tokens/USDC.svg",
  XLM: "/tokens/XLM.svg",
  BTC: "/tokens/BTC.svg",
  ETH: "/tokens/ETH.svg",
};

/**
 * Test tokens borrow the icon of what they stand in for: tUSDY shows USDY. Issuer icons come through our own
 * cached route, so every page gets them, static pages included; a symbol with no icon falls back to a badge.
 */
function lookup(symbol: string) {
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!s) return undefined;
  return LOCAL[s] ?? (s.startsWith("T") ? LOCAL[s.slice(1)] : undefined) ?? `/api/icon/${s}`;
}

function Badge({ symbol, size }: { symbol: string; size: number }) {
  const label = symbol.replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={symbol} className="block flex-none">
      <circle cx="16" cy="16" r="15.5" fill="#1c1c1c" stroke="rgba(255,255,255,0.16)" />
      <text x="16" y="16" textAnchor="middle" dominantBaseline="central" fontSize={label.length > 3 ? 8 : label.length > 2 ? 9.5 : 11.5} fontWeight={700} fill="#fff">
        {label}
      </text>
    </svg>
  );
}

/**
 * A vendored logo renders at once. An issuer logo comes through /api/icon, so the lettered badge is drawn first and
 * the logo fades in over it when it arrives; a symbol with no logo simply keeps its badge. Nothing is ever blank.
 */
export function TokenIcon({ symbol, size = 28 }: { symbol: string; size?: number }) {
  const src = lookup(symbol);
  const [state, setState] = useState<"loading" | "ready" | "none">("loading");
  const ref = useRef<HTMLImageElement>(null);
  // An image can finish loading before React attaches its handlers, so check once on mount.
  useEffect(() => {
    const img = ref.current;
    if (img?.complete) setState(img.naturalWidth > 0 ? "ready" : "none");
  }, []);
  if (!src) return <Badge symbol={symbol} size={size} />;
  if (src.startsWith("/tokens/")) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} width={size} height={size} alt={symbol} className="logo block flex-none rounded-full object-contain" />;
  }
  return (
    <span className="relative block flex-none" style={{ width: size, height: size }}>
      {state !== "ready" && <Badge symbol={symbol} size={size} />}
      {state !== "none" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={ref}
          src={src}
          width={size}
          height={size}
          alt={state === "ready" ? symbol : ""}
          onLoad={() => setState("ready")}
          onError={() => setState("none")}
          className={`logo absolute inset-0 rounded-full object-contain transition-opacity duration-200 ${state === "ready" ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </span>
  );
}

/**
 * USDC first, then the collateral that carries the most borrowing power, overlapped. The slot is always three icons
 * wide, so the text beside it starts at the same place on every row.
 */
export function PairIcon({ symbols, size = 28, fixed = false }: { symbols: string[]; size?: number; fixed?: boolean }) {
  const step = size * 0.68;
  return (
    <span className="flex flex-none items-center" style={fixed ? { width: size + step * 2 } : undefined}>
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
