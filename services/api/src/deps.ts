// What the API's handlers are given (services/api/src/app.ts `buildApp`).

import type { Sql } from "postgres";
import type { AuthConfig } from "./auth/config.ts";
import type { SmsAdapter } from "./auth/sms.ts";
import type { StorageAdapter } from "./storage/supabase.ts";
import type { Clock, Environment } from "./time/clock.ts";

export interface Deps {
  /** The connection pool, as `monbro_app` (./db/connection.ts). */
  readonly sql: Sql;
  /** The server's clock (./time/clock.ts): the only source of the time (T1). */
  readonly clock: Clock;
  /** The sign-in's keys and `dev`'s test numbers (./auth/config.ts). */
  readonly auth: AuthConfig;
  /** Where codes go (./auth/sms.ts). */
  readonly sms: SmsAdapter;
  /** `dev` or `prod` (ADR-004): MONBRO_ENV, the value the clock was prepared with (./server.ts). */
  readonly environment: Environment;
  /** Supabase Storage, with the secret key (./storage/supabase.ts; ADR-010, ADR-038). */
  readonly storage: StorageAdapter;
}
