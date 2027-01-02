// The per-account limit on the counted reads (docs/plans/stage-2-read-limits.md; slice 2c's part 2
// privacy review, finding 1; spec §32; T1, T73). countCatalogRegistrations counts a zone's
// registrations; an account may read them only so often, so it can't poll a zone's counts. Studio's
// searchStudioAccounts takes account_searches' for the operator, the same way (./studio-accounts.ts). Each scope
// keeps its own window per account in `app.read_limit` (db/migrations/0022), which holds the window's
// start and its count, never what was asked.
//
// A read takes its turn in a short transaction of its own, after the caller's session names the account
// and before the read looks anything up: the account's row is locked (made if it isn't there), then the
// clock is read (T1), so two reads at once are judged one after the other. A window that has passed counts
// nothing and the read starts a new one; past the limit the read is refused with the whole seconds left,
// and nothing is written. The row is the only thing that transaction locks, so it has no place in T24's
// lock order; whoever takes a limit's row in a transaction that locks anything else needs an ADR placing
// it in that order first (ADR-042).
//
// On a command (createIntent, and updateIntent when it asks the predicate again, take intent_preview's
// turn: ./intents.ts, predicateTurn; createPriceInquiry takes price_inquiries': ./price-inquiries.ts,
// askingTurn; createReservation at a price takes price_reservations': ./price-reservations.ts, pricingTurn;
// createCampaignQuote and joinCampaign take campaign_places': ./campaign-join.ts, joiningTurn;
// setBuyingPlanMembership and leaveBuyingPlan take buying_plan_members': ./buying-plans.ts, memberTurn;
// sendThreadMessage takes thread_messages', reportThreadMessage thread_reports' and
// reportShopDetails (./shop-details.ts) details_reports', reportBuyingPlan (./buying-plan-reports.ts) buying_plan_reports':
// ./threads.ts, accountTurn; reportIntent takes intent_reports': ./leads.ts, reportTurn; reissuePickupCode takes
// pickup_reissues': ./reservations.ts, reissueTurn; redeemPurchase counts its own attempts, the staff
// account's and the purchase's, from the attempts it keeps: ./purchases.ts, attemptTurn; createUpload, createMyUpload and
// createShopRecording count the account's uploads: ./uploads.ts, roomForUpload): a limit answers before the command's transaction, or as a refusal inside it, which `runCommand` rolls
// back with its receipt (./command.ts), never after the command commits, and a committed key's replay is
// never limited (`receiptKept`). Two consequences for whoever builds one. A count taken inside `runCommand` is rolled back by any refusal, so a limit on failed
// attempts (a wrong pickup code) can't live there. A limit taken before the transaction must let
// through a key that already has a committed receipt, which `runCommand` checks only inside its
// transaction, or it would limit a replay. The app reuses an Idempotency-Key after a RATE_LIMITED or an
// UNAUTHENTICATED (its app/st2-command-keys rule, promised 2026-12-14): tell the app lane before
// changing this.

import type postgres from "postgres";
import type { Deps } from "./deps.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, later, pgInstant } from "./time/instants.ts";

const MINUTE = 60_000;

/** Each scope's limit: at most `reads` in a window of `window` milliseconds, from its first read. */
export const READ_LIMITS = {
  /** countCatalogRegistrations (B05, B07): a page of counts per search; the contract says so. */
  catalog_counts: { reads: 60, window: 10 * MINUTE },
  /** previewIntent (B07 / Vérifie ta recherche): a draft's count before publishing; the contract says so. */
  intent_preview: { reads: 60, window: 10 * MINUTE },
  /**
   * sendThreadMessage (B09, M06): an account's messages, across its threads (docs/TECH-DESIGN.md section 6:
   * rate limits on thread messages); the contract says so.
   */
  thread_messages: { reads: 60, window: 10 * MINUTE },
  /**
   * reportThreadMessage (B09, M06): an account's reports of messages, across its threads, so one account
   * can't flood Studio's queue (slice 8's part 3); the contract says so.
   */
  thread_reports: { reads: 20, window: 10 * MINUTE },
  /**
   * reportShopDetails (B09, B11): an account's reports of what shops say of their products, across them all, for the
   * same reason; the contract says so.
   */
  details_reports: { reads: 20, window: 10 * MINUTE },
  /**
   * reportIntent (M05): a staff account's reports of requests, across its branches and requests, so one account
   * can't flood S05's queue (slice 8's part 4); the contract says so.
   */
  intent_reports: { reads: 20, window: 10 * MINUTE },
  /** reissuePickupCode (B23): an account's new pickup codes (spec §14; T13: throttled); the contract says so. */
  pickup_reissues: { reads: 5, window: 60 * MINUTE },
  /**
   * searchStudioAccounts (S04): an operator's searches, so the end of a number can't be walked digit by digit
   * to a whole number without a case or a reason (T13; FQ75); the contract says so.
   */
  account_searches: { reads: 20, window: 10 * MINUTE },
  /** searchStudioPayments (S09): an operator's searches, each by one whole reference; the contract says so. */
  payment_searches: { reads: 60, window: 10 * MINUTE },
  /**
   * createIntentGuidance (B05): an account's new Trouve-moi ça sessions, so one account can't fill the
   * database with them (docs/plans/stage-2a-sessions.md section 3, a default for the founder to change);
   * the contract says so. A tap that finds candidates again takes `catalog_counts`' turn instead.
   */
  guidance_sessions: { reads: 20, window: 10 * MINUTE },
  /**
   * createIntentGuidanceRecording (B05 / Enregistrement): an account's recordings' signed URLs, so one account
   * issues at most 30 voice uploads in 10 minutes (docs/plans/stage-2a-voice.md section 3, a default for the
   * founder to change); the contract says so. It bounds voice's own uploads only: the others have a limit of
   * their own (./uploads.ts, roomForUpload). The transcription takes
   * the account's one model call instead.
   */
  voice_recordings: { reads: 30, window: 10 * MINUTE },
  /**
   * countPriceInquiryShops and createPriceInquiry (B11, B12): how many shops a pack's price would be asked of,
   * which a refusal to ask says as well (T73); the contract says so.
   */
  price_inquiries: { reads: 60, window: 10 * MINUTE },
  /**
   * previewReservation and createReservation at a day's price or a private answer (B22; ADR-072): each says how many
   * units a shop has left when too few are free; the contract says so.
   */
  price_reservations: { reads: 60, window: 10 * MINUTE },
  /**
   * createCampaignQuote and joinCampaign (B17; FQ174): an account's quotes and its « Payer », all plans together; the
   * contract says so. How many places it may hold without paying is ./campaign-join.ts's (`placeLimit`).
   */
  campaign_places: { reads: 60, window: 10 * MINUTE },
  /** setBuyingPlanMembership and leaveBuyingPlan (B33; FQ179): an account's joins, changes of zones and leavings; the contract says so. */
  buying_plan_members: { reads: 60, window: 10 * MINUTE },
  /**
   * reportBuyingPlan (B33): an account's reports of Plans d'achat, across them all, so one account can't flood S05's
   * queue; the contract says so.
   */
  buying_plan_reports: { reads: 20, window: 10 * MINUTE },
  /**
   * The searches that found nothing counted for Studio (./ai/unmet.ts; FQ94), so one account can neither fill
   * the table nor weigh on its numbers. Nobody is refused anything: past it, a search is only not counted.
   */
  unmet_searches: { reads: 50, window: 24 * 60 * MINUTE },
} as const;

export type ReadScope = keyof typeof READ_LIMITS;

export type ReadTurn =
  | { readonly now: ServerNow }
  | { readonly refusal: "RATE_LIMITED"; readonly facts: { readonly retry_after_seconds: number } };

/**
 * Whole seconds from `now` until `until`, at least 1 and at most the window's length (the contract's
 * retry_after_seconds), whatever a row written by hand or a clock set back says.
 */
export function secondsLeft(until: bigint, now: bigint, window: number): number {
  const most = Math.ceil(window / 1000);
  return Math.min(most, Math.max(1, Number((until - now + 999_999n) / 1_000_000n)));
}

/**
 * The account's turn at a counted read of `scope`, in a transaction that locks nothing else: its row
 * locked, the clock after the lock, the read counted, or RATE_LIMITED with the seconds left and nothing
 * written. Returns the clock it read.
 */
export async function takeRead(
  deps: Deps,
  tx: postgres.TransactionSql,
  userId: string,
  scope: ReadScope,
): Promise<ReadTurn> {
  const limit = READ_LIMITS[scope];
  await tx`
    INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
    VALUES (${userId}, ${scope}, '-infinity', 0)
    ON CONFLICT (user_id, scope) DO NOTHING
  `;
  const [row] = await tx<{ start_us: string | null; reads: number }[]>`
    SELECT CASE WHEN window_started_at = '-infinity' THEN NULL
                ELSE (EXTRACT(EPOCH FROM window_started_at) * 1000000)::int8::text END AS start_us,
           reads
    FROM app.read_limit WHERE user_id = ${userId} AND scope = ${scope} FOR UPDATE
  `;
  const now = await deps.clock.sample(tx);
  const start = fromMicros(row?.start_us);
  if (row === undefined || start === null || now.epochMicroseconds >= later(start, limit.window)) {
    await tx`
      UPDATE app.read_limit SET window_started_at = ${pgInstant(now.epochMicroseconds)}, reads = 1
      WHERE user_id = ${userId} AND scope = ${scope}
    `;
    return { now };
  }
  if (row.reads >= limit.reads) {
    const until = later(start, limit.window);
    const retry = secondsLeft(until, now.epochMicroseconds, limit.window);
    return { refusal: "RATE_LIMITED", facts: { retry_after_seconds: retry } };
  }
  await tx`UPDATE app.read_limit SET reads = reads + 1 WHERE user_id = ${userId} AND scope = ${scope}`;
  return { now };
}
