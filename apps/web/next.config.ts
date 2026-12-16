import type { NextConfig } from "next";

const config: NextConfig = {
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
