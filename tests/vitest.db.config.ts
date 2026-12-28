// `test:db` (ci's db-tests step): the database's own rules, and the sign-in, the geography, the catalog, Espace
// Pro, Studio's switches, the buyer's requests, the counter's reservations, the support cases and the money through the API, against Postgres as `monbro_app` (ADR-020).
// The migrations run once, before the files (src/global-setup.ts).
import { defineConfig } from "vitest/config";
import { DealtOut } from "./src/parts.ts";

export default defineConfig({
  test: {
    include: [
      "src/db/**/*.test.ts",
      "src/identity/**/*.test.ts",
      "src/geography/**/*.test.ts",
      "src/pro/**/*.test.ts",
      "src/uploads/**/*.test.ts",
      "src/catalog/**/*.test.ts",
      "src/stock/**/*.test.ts",
      "src/studio/**/*.test.ts",
      "src/authz/**/*.test.ts",
      "src/requests/**/*.test.ts",
      "src/counter/**/*.test.ts",
      "src/support/**/*.test.ts",
      "src/money/**/*.test.ts",
    ],
    globalSetup: ["src/global-setup.ts"],
    testTimeout: 20_000,
    // One file at a time: migrations.test.ts commits a file on purpose, then takes it away.
    fileParallelism: false,
    // One part of several has its even share of the longest files. Vitest shuffles no files under a sequencer of ours, so
    // a run of them all, which `--sequence.shuffle.files` may ask to shuffle, keeps Vitest's.
    ...(process.argv.some((argument) => argument.startsWith("--shard")) ? { sequence: { sequencer: DealtOut } } : {}),
  },
});
