import { join } from "node:path";

import type { NextConfig } from "next";

import { OLD_ADDRESSES } from "./src/old-addresses.ts";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Standalone output, for the image in infra/ (slice 8c): .next/standalone/apps/studio/server.js and
  // the server files it traces. public/ and .next/static aren't in it: the image copies them to
  // apps/studio/public and apps/studio/.next/static beside the server, as scripts/start.ts does for
  // the smoke tests. Traced from the repository's root, where pnpm keeps its store.
  output: "standalone",
  outputFileTracingRoot: join(import.meta.dirname, "../.."),
  // No picture goes through Next's own resizing, which would keep a copy and serve it on its own: a public picture is
  // asked afresh each time (T16), and no page uses it (next/image isn't used).
  images: { unoptimized: true },
  // The workspace's packages are TypeScript sources (packages/design-tokens, packages/domain).
  transpilePackages: ["@monbro/design-tokens", "@monbro/domain"],
  redirects: () => Promise.resolve(OLD_ADDRESSES.map((old) => ({ ...old, permanent: false }))),
};

export default config;
