import type { NextConfig } from "next";

const SECURITY = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https: wss:",
      "frame-src 'self' https:",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const config: NextConfig = {
  poweredByHeader: false,
  // The repository keeps one AGENTS.md at its root. Next would otherwise write a second one here on every run.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY }];
  },
  serverExternalPackages: ["@blend-capital/blend-sdk", "@stellar/stellar-sdk"],
  async redirects() {
    return [
      { source: "/methodology", destination: "/docs/methodology", permanent: true },
      { source: "/risk", destination: "/docs/risk", permanent: true },
      { source: "/account", destination: "/portfolio", permanent: true },
      { source: "/desk", destination: "/borrow", permanent: true },
      { source: "/desk/:symbol", destination: "/assets/:symbol", permanent: true },
      { source: "/vaults", destination: "/earn", permanent: true },
      ...["/stat", "/stats", "/docs/stat"].map((source) => ({ source, destination: "/docs/stats", permanent: true })),
    ];
  },
};

export default config;
