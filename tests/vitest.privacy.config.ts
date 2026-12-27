// `test:privacy` (ci's privacy step): the privacy matrix and the leak scanner over the API's routes,
// against Postgres as `monbro_app` (docs/TECH-DESIGN.md section 9).
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/privacy/**/*.test.ts"],
    // The migrations, then the directory the matrix's parts share their fake Storage's objects in.
    globalSetup: ["src/global-setup.ts", "src/privacy/parts-setup.ts"],
    testTimeout: 30_000,
    // As many as the matrix's parts (./src/privacy/matrix-part.ts `PARTS`): a part that has played its rows keeps its
    // worker until every other has, so a part without one would start only after them all.
    maxWorkers: 4,
  },
});
