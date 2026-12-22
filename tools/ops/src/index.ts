// @monbro/ops: the `ops` scripts (./main.ts), and what the database tests run against Postgres
// (tests/src/db/ops.test.ts): the bootstrap, the dev clock, the seeds, the probe's database layer and
// the scripts' entry.
export { aiEval } from "./ai-eval.ts";
export { runBootstrap } from "./bootstrap.ts";
export { devClock, instantMicroseconds, LONGEST_OFFSET_DAYS } from "./dev-clock.ts";
export { OpsError } from "./ops-error.ts";
export { scramVerifier } from "./scram.ts";
export { applySeed, readSeeds, seed } from "./seed.ts";
export { spawnProcess } from "./spawn.ts";
export { databaseChecks, VECTOR_VERSION, type Check, type DatabaseReport } from "./supabase-probe.ts";
export { runScript, SCRIPTS, type OpsContext } from "./run.ts";
