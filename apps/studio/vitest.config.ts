import { defineConfig } from "vitest/config";

// Unit tests only: the Playwright smoke tests in e2e/ run through `pnpm test:smoke`. Next answers `server-only` itself,
// failing the build of a browser's module that reaches it; here it's a module that holds nothing.
export default defineConfig({
  resolve: { alias: { "server-only": "data:text/javascript," } },
  test: { include: ["src/**/*.test.ts"] },
});
