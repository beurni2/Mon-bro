import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The workspace's packages are TypeScript sources (packages/design-tokens, packages/domain).
  transpilePackages: ["@monbro/design-tokens", "@monbro/domain"],
};

export default config;
