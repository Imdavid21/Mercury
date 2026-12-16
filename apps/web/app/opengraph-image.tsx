import { ImageResponse } from "next/og";

export const alt = "Mercury: credit grades for Stellar lending markets";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "radial-gradient(80% 70% at 85% 0%, rgba(41,115,255,0.45) 0%, rgba(41,115,255,0) 70%), #15181a",
          color: "#fff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: "#2973ff", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="40" height="40" viewBox="0 0 24 24"><path d="M5 18V6l7 7 7-7v12" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <span style={{ fontSize: 44, fontWeight: 600 }}>Mercury</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <span style={{ fontSize: 92, lineHeight: 1.02, letterSpacing: -3 }}>Lend where the grade holds.</span>
          <span style={{ fontSize: 30, color: "rgba(255,255,255,0.72)" }}>Every USDC lending market on Stellar, graded from onchain data.</span>
        </div>
      </div>
    ),
    size,
  );
}
