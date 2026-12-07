import { defineConfig } from "vitest/config";

// Unit tests only: the Playwright smoke tests in e2e/ run through `pnpm test:smoke`.
export default defineConfig({ test: { include: ["src/**/*.test.ts"] } });
