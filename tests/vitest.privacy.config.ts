// `test:privacy` (ci's privacy step): the privacy matrix and the leak scanner over the API's routes,
// against Postgres as `monbro_app` (docs/TECH-DESIGN.md section 9).
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/privacy/**/*.test.ts"],
    globalSetup: ["src/global-setup.ts"],
    testTimeout: 30_000,
  },
});
