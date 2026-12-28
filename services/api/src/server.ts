// The API's process, ADR-024's `server.ts` (docs/TECH-DESIGN.md sections 3 and 6; `main.ts` until
// slice 8a). It reads its configuration from the environment: MONBRO_ENV (`dev` or `prod`, nothing
// else: the clock refuses anything else, T5), DATABASE_URL (as `monbro_app`, a secret: never logged,
// T57), the sign-in's SESSION_KEY and TOTP_KEY, the pickup codes' PICKUP_KEY and, on `dev` only,
// DEV_TEST_CODES (./auth/config.ts) and the simulated payment partner's SIMULATED_PARTNER_KEY
// (./money/dev-partner.ts), Storage's SUPABASE_URL and SUPABASE_SECRET_KEY (./storage/config.ts; ADR-038), and PORT. The
// image runs it (infra/api/Dockerfile), and slice 8b gives it `dev`'s configuration. `prod` has no SMS provider until
// FQ11, so it refuses to start: it would answer every code request and send nothing.

import { fakeEmbedding } from "./ai/embedding.ts";
import { fakeLanguage } from "./ai/language.ts";
import { fakeSpeech } from "./ai/speech.ts";
import { buildApp } from "./app.ts";
import { readAuthConfig } from "./auth/config.ts";
import { devTestNumbers } from "./auth/sms.ts";
import { API_LINK, connect, HEALTH_LINK } from "./db/connection.ts";
import { devPartner } from "./money/dev-partner.ts";
import { simulatedPartnerPresent } from "./money/simulated-partner.ts";
import { readStorageConfig } from "./storage/config.ts";
import { supabaseStorage } from "./storage/supabase.ts";
import { prepareClock } from "./time/clock.ts";

const url = process.env["DATABASE_URL"];
if (!url) throw new Error("server: DATABASE_URL is missing");
const environment = process.env["MONBRO_ENV"];
if (environment !== "dev" && environment !== "prod") throw new Error("server: MONBRO_ENV must be dev or prod");
if (environment === "prod") throw new Error("server: prod has no SMS provider until FQ11 is answered (ADR-008)");
const auth = readAuthConfig(environment, process.env);
const storage = supabaseStorage(readStorageConfig(process.env));
const sql = connect(url, API_LINK);
const healthSql = connect(url, HEALTH_LINK);
const clock = await prepareClock(environment, sql);
await simulatedPartnerPresent(environment, sql);
const paying = devPartner(environment, process.env, sql, clock);
// Every role is the test adapter: only the worker's evaluation reads a live model (./ai/models.ts; FQ93).
const language = fakeLanguage();
const embedding = fakeEmbedding();
const speech = fakeSpeech();
const app = buildApp({
  sql,
  healthSql,
  clock,
  auth,
  sms: devTestNumbers(auth),
  environment,
  storage,
  language,
  embedding,
  speech,
  partner: paying?.partner,
  partnerPages: paying?.theirs,
});
const port = Number(process.env["PORT"] ?? "8080");
await app.listen({ host: "0.0.0.0", port });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().then(() => Promise.all([sql.end({ timeout: 5 }), healthSql.end({ timeout: 5 })]));
  });
}
