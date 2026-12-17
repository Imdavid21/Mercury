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
      "frame-ancestors 'self' https://claude.ai https://*.claude.ai",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY }];
  },
  serverExternalPackages: ["@blend-capital/blend-sdk", "@stellar/stellar-sdk"],
  async redirects() {
    return [
      { source: "/desk", destination: "/borrow", permanent: true },
      { source: "/desk/:symbol", destination: "/assets/:symbol", permanent: true },
      { source: "/vaults", destination: "/earn", permanent: true },
    ];
  },
};

export default config;
