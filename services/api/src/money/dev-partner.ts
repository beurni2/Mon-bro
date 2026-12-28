// `dev`'s payment partner: the simulated one, never real money (ADR-009, ADR-076; T44; docs/plans/stage-4-money-script.md).
// It's there once `ops keys` has put its signing key on Fly, which only `dev` may hold. The API reads its messages with
// that key and answers « Vérifier le statut »; the worker sends it our instructions and asks it what became of them.
// Its own messages leave from the worker's process (./simulated-sender.ts), and its pages are served by the API's
// (./simulated-page.ts), at the API's own address, MONBRO_API_URL.

import type postgres from "postgres";
import { readKey } from "../auth/config.ts";
import type { Clock, Environment } from "../time/clock.ts";
import type { PartnerAdapter } from "./partner.ts";
import { simulatedAdapter } from "./simulated-adapter.ts";
import { simulatedPartner, type SimulatedPartner } from "./simulated-partner.ts";

/** The key it signs its messages with, on Fly. */
export const PARTNER_KEY = "SIMULATED_PARTNER_KEY";

export interface DevPartner {
  readonly partner: PartnerAdapter;
  /** The company's own side: its messages go from here, and its pages are read and answered. */
  readonly theirs: SimulatedPartner;
}

/** The environment's payment partner, or none while its key isn't there. Refuses that key anywhere but on `dev`. */
export function devPartner(
  environment: Environment,
  env: Readonly<Record<string, string | undefined>>,
  sql: postgres.Sql,
  clock: Clock,
): DevPartner | undefined {
  const text = env[PARTNER_KEY];
  if (text === undefined) return undefined;
  if (environment !== "dev") throw new Error(`money: ${environment} refuses ${PARTNER_KEY} (T44, ADR-009)`);
  const signingKey = readKey(PARTNER_KEY, text);
  // A phone opens a page over HTTPS alone (the contract's `pay_url`), so a server on this machine gives none.
  const address = env["MONBRO_API_URL"] ?? "";
  const pages = /^https:\/\/[a-z0-9.-]+$/u.test(address) ? address : undefined;
  const theirs = simulatedPartner({ sql, clock, signingKey, pages });
  return { partner: simulatedAdapter(theirs, signingKey), theirs };
}
