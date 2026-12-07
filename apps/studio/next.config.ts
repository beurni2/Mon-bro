import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The workspace's packages are TypeScript sources (packages/design-tokens).
  transpilePackages: ["@monbro/design-tokens"],
};

export default config;
