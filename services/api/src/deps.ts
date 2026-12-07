// What the API's handlers are given (services/api/src/app.ts `buildApp`).

import type { Sql } from "postgres";
import type { Clock } from "./time/clock.ts";

export interface Deps {
  /** The connection pool, as `monbro_app` (./db/connection.ts). */
  readonly sql: Sql;
  /** The server's clock (./time/clock.ts): the only source of the time (T1). */
  readonly clock: Clock;
}
