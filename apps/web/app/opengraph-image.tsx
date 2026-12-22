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
          background: "radial-gradient(70% 60% at 100% 100%, rgba(182,242,187,0.28) 0%, rgba(182,242,187,0) 70%), #000",
          color: "#fff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg width="56" height="56" viewBox="0 0 24 24"><path d="M5 18V6l7 7 7-7v12" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="square" strokeLinejoin="miter" /></svg>
          <span style={{ fontSize: 44, fontWeight: 700 }}>Mercury</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <span style={{ fontSize: 96, lineHeight: 1, letterSpacing: -4, fontWeight: 700 }}>Credit ratings for Stellar lending.</span>
          <span style={{ fontSize: 30, color: "rgba(255,255,255,0.72)" }}>Every USDC lending market on Stellar, graded from onchain data.</span>
        </div>
      </div>
    ),
    size,
  );
}
