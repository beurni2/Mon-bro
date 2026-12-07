// The API's process (docs/TECH-DESIGN.md section 6). It reads its configuration from the
// environment: MONBRO_ENV (`dev` or `prod`, nothing else: the clock refuses anything else, T5),
// DATABASE_URL (as `monbro_app`, a secret: never logged, T57) and PORT. Slice 8a builds the image
// around it, and slice 8b gives it `dev`'s configuration.

import { buildApp } from "./app.ts";
import { connect } from "./db/connection.ts";
import { prepareClock } from "./time/clock.ts";

const url = process.env["DATABASE_URL"];
if (!url) throw new Error("main: DATABASE_URL is missing");
const sql = connect(url);
const clock = await prepareClock(process.env["MONBRO_ENV"] ?? "", sql);
const app = buildApp({ sql, clock });
const port = Number(process.env["PORT"] ?? "8080");
await app.listen({ host: "0.0.0.0", port });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().then(() => sql.end({ timeout: 5 }));
  });
}
