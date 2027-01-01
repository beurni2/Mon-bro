// The worker's process, ADR-024's `worker.ts`: the image's second command,
// `node --disable-sigusr1 src/worker.ts`, Fly's process group `worker` (infra/api/fly.toml). It reads
// MONBRO_ENV (`dev` or `prod`; the clock refuses anything else, T5), DATABASE_URL (as `monbro_app`, a
// secret: never logged, T57), and Storage's SUPABASE_URL and SUPABASE_SECRET_KEY (./storage/config.ts;
// ADR-038). It works jobs one at a time, and others beside them in places of their own (./worker-loop.ts), until SIGTERM or
// SIGINT, then finishes what's in hand, closes its pool and stops. The catalog's embeddings come from the test adapter, `fake`
// (./ai/embedding.ts; ADR-047). On `dev`, Cloudflare's models read the evaluation alone, its synthetic cases
// and recordings and the published catalog around them (./ai/workers-ai.ts; FQ59, FQ93, FQ97, FQ103), once
// `ops ai-keys` has put CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN on Fly, never logged (T57); without
// them a run stops and every other job goes on (T69). On `dev`, once `ops keys` has put SIMULATED_PARTNER_KEY on Fly,
// it also speaks to the simulated payment partner, and sends that partner's own messages to our public route, at
// MONBRO_API_URL (./money/dev-partner.ts, ./money/simulated-sender.ts; T44); and PICKUP_KEY, the API's, opens the payout
// accounts' numbers it asks that partner about, and seals the pickup codes of what a plan's buyers collect
// (./money/payout-number.ts, ./campaign-end.ts; T13).

import { commitOfImage } from "./ai-evaluation.ts";
import { fakeEmbedding } from "./ai/embedding.ts";
import { evaluatedModels } from "./ai/workers-ai.ts";
import { readKey } from "./auth/config.ts";
import { connect, WORKER_LINK } from "./db/connection.ts";
import { devPartner } from "./money/dev-partner.ts";
import { payoutKeys } from "./money/payout-number.ts";
import { simulatedPartnerPresent } from "./money/simulated-partner.ts";
import { routeOf, runSender } from "./money/simulated-sender.ts";
import { pickupKeys } from "./pickup-codes.ts";
import { readStorageConfig } from "./storage/config.ts";
import { supabaseStorage } from "./storage/supabase.ts";
import { prepareClock } from "./time/clock.ts";
import { runWorker } from "./worker-loop.ts";

const url = process.env["DATABASE_URL"];
if (!url) throw new Error("worker: DATABASE_URL is missing");
const environment = process.env["MONBRO_ENV"];
if (environment !== "dev" && environment !== "prod") throw new Error("worker: MONBRO_ENV must be dev or prod");
const storage = supabaseStorage(readStorageConfig(process.env));
const sql = connect(url, WORKER_LINK);
const clock = await prepareClock(environment, sql);
await simulatedPartnerPresent(environment, sql);
const paying = devPartner(environment, process.env, sql, clock);
const route = paying === undefined ? undefined : routeOf(process.env["MONBRO_API_URL"]);

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    stop.abort();
  });
}
const commit = commitOfImage(process.env["FLY_IMAGE_REF"]);
const evaluated = evaluatedModels(process.env);
const deps = { sql, clock, storage, embedding: fakeEmbedding(), evaluated, commit };
if (paying === undefined || route === undefined) await runWorker(deps, stop.signal);
else {
  const key = readKey("PICKUP_KEY", process.env["PICKUP_KEY"]);
  await Promise.all([
    runWorker(
      { ...deps, partner: paying.partner, payoutKeys: payoutKeys(key), pickupKeys: pickupKeys(key) },
      stop.signal,
    ),
    runSender({ sql, theirs: paying.theirs, route }, stop.signal),
  ]);
}
await sql.end({ timeout: 5 });
