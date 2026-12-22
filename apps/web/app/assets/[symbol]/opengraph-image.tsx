import { ImageResponse } from "next/og";
import { GRADE_HEX, gradeBand } from "@/components/grade";
import { PROFILES } from "@/lib/assets/profiles";
import { rateAsset } from "@/lib/assets/score";
import { GRADES } from "@/lib/rater/types";

export const alt = "Mercury collateral grade";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const p = PROFILES.find((x) => x.symbol.toLowerCase() === symbol.toLowerCase());
  const r = p ? rateAsset(p) : null;
  const grade = r?.grade ?? "NR";
  const tone = r ? GRADE_HEX[gradeBand(r.grade)] : "#fafafa";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: "radial-gradient(70% 60% at 100% 100%, rgba(182,242,187,0.22) 0%, rgba(182,242,187,0) 70%), #000", color: "#fff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 32, fontWeight: 700 }}>Mercury</span>
          <span style={{ fontSize: 24, color: "rgba(255,255,255,0.72)" }}>{p ? `Collateral, issued by ${p.issuer}` : ""}</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 680 }}>
            <span style={{ fontSize: 96, lineHeight: 1, letterSpacing: -4, fontWeight: 700 }}>{p?.symbol ?? "Asset"}</span>
            <span style={{ fontSize: 28, color: "rgba(255,255,255,0.72)" }}>{r ? `${p!.name}. Borrow limit ${Math.round(r.ltv * 100)}% of value. Score ${r.score} of 100.` : ""}</span>
          </div>
          <span style={{ fontSize: 220, lineHeight: 0.85, letterSpacing: -8, fontWeight: 800, color: tone }}>{grade}</span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {GRADES.map((g) => (
            <div key={g} style={{ flex: 1, display: "flex", justifyContent: "center", padding: "10px 0", borderRadius: 8, fontSize: 20, fontWeight: 700, background: g === grade ? tone : "#1c1c1c", color: g === grade ? "#000" : "#8f9194" }}>
              {g}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
