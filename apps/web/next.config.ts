import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@blend-capital/blend-sdk", "@stellar/stellar-sdk"],
};

export default config;
