// The worker's process, ADR-024's `worker.ts`: the image's second command,
// `node --disable-sigusr1 src/worker.ts`, Fly's process group `worker` (infra/api/fly.toml). It reads
// MONBRO_ENV (`dev` or `prod`; the clock refuses anything else, T5), DATABASE_URL (as `monbro_app`, a
// secret: never logged, T57), and Storage's SUPABASE_URL and SUPABASE_SECRET_KEY (./storage/config.ts;
// ADR-038). It works jobs one at a time (./worker-loop.ts) until SIGTERM or SIGINT, then finishes the
// job in hand, closes its pool and stops. The catalog's embeddings and the evaluation's readings come from
// the test adapters, `fake`, until slice 7c's Cloudflare adapters (./ai/embedding.ts, ./ai/language.ts;
// ADR-047).

import { commitOfImage } from "./ai-evaluation.ts";
import { fakeEmbedding } from "./ai/embedding.ts";
import { fakeLanguage } from "./ai/language.ts";
import { connect } from "./db/connection.ts";
import { readStorageConfig } from "./storage/config.ts";
import { supabaseStorage } from "./storage/supabase.ts";
import { prepareClock } from "./time/clock.ts";
import { runWorker } from "./worker-loop.ts";

const url = process.env["DATABASE_URL"];
if (!url) throw new Error("worker: DATABASE_URL is missing");
const environment = process.env["MONBRO_ENV"];
if (environment !== "dev" && environment !== "prod") throw new Error("worker: MONBRO_ENV must be dev or prod");
const storage = supabaseStorage(readStorageConfig(process.env));
const sql = connect(url);
const clock = await prepareClock(environment, sql);

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    stop.abort();
  });
}
const commit = commitOfImage(process.env["FLY_IMAGE_REF"]);
await runWorker({ sql, clock, storage, language: fakeLanguage(), embedding: fakeEmbedding(), commit }, stop.signal);
await sql.end({ timeout: 5 });
