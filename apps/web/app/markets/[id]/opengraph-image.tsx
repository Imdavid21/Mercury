import { ImageResponse } from "next/og";
import { GRADE_HEX, gradeBand } from "@/components/grade";
import { getMarket } from "@/lib/rater/blend";
import { GRADES } from "@/lib/rater/types";

export const alt = "Mercury market grade";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { market: m } = await getMarket(id).catch(() => ({ market: null }));
  const grade = m?.grade ?? "NR";
  const tone = m ? GRADE_HEX.night[gradeBand(m.grade)] : "#C9CCF6";
  const apy = m ? `${(m.inputs.market.supplyApy * 100).toFixed(2)}%` : "";
  const usd = m ? m.inputs.market.suppliedUsd : 0;
  const supplied = usd >= 1e6 ? `$${(usd / 1e6).toFixed(1)}M` : `$${Math.round(usd / 1e3)}K`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: "#0B1033", color: "#fff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 30, fontFamily: "serif" }}>Mercury</span>
          <span style={{ fontSize: 24, color: "#C9CCF6" }}>{m ? `${m.inputs.protocol}, ${m.inputs.network ?? "mainnet"}` : ""}</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 680 }}>
            <span style={{ fontSize: 64, fontFamily: "serif", lineHeight: 1.05 }}>{m?.inputs.poolName ?? "Market"}</span>
            <span style={{ fontSize: 28, color: "#C9CCF6" }}>{m ? `USDC supply. ${apy} APY, ${supplied} supplied. Score ${m.score} of 100.` : ""}</span>
          </div>
          <span style={{ fontSize: 220, fontFamily: "serif", lineHeight: 0.85, color: tone }}>{grade}</span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {GRADES.map((g) => (
            <div key={g} style={{ flex: 1, display: "flex", justifyContent: "center", padding: "10px 0", borderRadius: 8, fontSize: 20, fontWeight: 700, background: g === grade ? "#ffffff" : "#141A4A", color: g === grade ? "#0B1033" : "#5E6587" }}>
              {g}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
