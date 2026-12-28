// What the API's handlers are given (services/api/src/app.ts `buildApp`).

import type { AuthConfig } from "./auth/config.ts";
import type { EmbeddingAdapter } from "./ai/embedding.ts";
import type { LanguageAdapter } from "./ai/language.ts";
import type { SpeechAdapter } from "./ai/speech.ts";
import type { SmsAdapter } from "./auth/sms.ts";
import type { Pool } from "./db/connection.ts";
import type { PartnerAdapter } from "./money/partner.ts";
import type { SimulatedPages } from "./money/simulated-partner.ts";
import type { StorageAdapter } from "./storage/supabase.ts";
import type { Clock, Environment } from "./time/clock.ts";

export interface Deps {
  /** The connection pool, as `monbro_app` (./db/connection.ts). */
  readonly sql: Pool;
  /** The health check's own connection, which no request can keep from it (./health.ts). */
  readonly healthSql: Pool;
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
  /** The language model's adapter (./ai/language.ts; ADR-047): the test adapter, `fake` (FQ93). */
  readonly language: LanguageAdapter;
  /**
   * The embedding model's adapter (./ai/embedding.ts; ADR-048), for a guidance message's query by meaning:
   * the test adapter, `fake` (FQ93), as the worker's.
   */
  readonly embedding: EmbeddingAdapter;
  /** The speech model's adapter (./ai/speech.ts; ADR-049), for a recording's transcription: the test adapter, `fake` (FQ93). */
  readonly speech: SpeechAdapter;
  /** The payment partner whose messages this environment takes (./provider-events.ts; ADR-009); none until it has one (T44). */
  readonly partner?: PartnerAdapter | undefined;
  /** The simulated partner's own pages, which the API serves for it on `dev` alone (./money/simulated-page.ts; T44). */
  readonly partnerPages?: SimulatedPages | undefined;
}
