// The contract's errors, read the same way by every screen (packages/contracts/src/errors.ts; spec
// §28). Each screen turns a failure into its own words in its own slice, as src/screens/failures.ts
// does for sign-in. NOT_FOUND already means "missing, or not yours to see" on the server (T7), so
// the app reads both as `missing` and can't tell them apart either. A fact in the body that isn't
// what the contract says is left out, never trusted; an answer that isn't the contract's at all is
// `unavailable`, a 401 without the contract's body (an intermediary's page) among them. The server's
// wait and the attempts left are shown as given, never invented.
import type { ErrorCodeName } from "@monbro/contracts";

import type { Answer } from "./http.ts";

/** The contract's codes that name a rule of the market, which a screen explains in its own words. */
export const RULE_CODES = [
  "LOCALITY_NOT_ACTIVE",
  "ZONE_NOT_ACTIVE",
  "VERIFICATION_INCOMPLETE",
  "MEDIA_NOT_READY",
  "CODE_INVALID",
  "CODE_EXPIRED",
  "TOTP_INVALID",
  // Stage 2, part 4c: publishing a request no branch is eligible for (ai §7.2).
  "NO_ELIGIBLE_BRANCH",
  // Part 4e: adding zones to a request that expired meanwhile.
  "INTENT_EXPIRED",
  // Slice 6a: an offer sent for a revision the request has moved past (T26).
  "OFFER_STALE",
  // Slice 8b (M17): the handover refused on its merits: a code that doesn't match, said the same way for
  // every cause (T25); an amount to collect other than the one confirmed; a case holding the purchase.
  "PICKUP_CODE_REFUSED",
  "BALANCE_CHANGED",
  "PURCHASE_ON_HOLD",
  // Stage 2A, slice 3 (B05): the guidance off, over budget or unreachable, with no reason (T69); a
  // session 24 hours after its last change (FQ98).
  "AI_UNAVAILABLE",
  "SESSION_EXPIRED",
  // Slice 4 (B05's voice; ai §11.1; FQ96): the account's consent withdrawn or not current, a recording
  // past 30 seconds (FQ60), speech too unclear to transcribe.
  "VOICE_CONSENT_REQUIRED",
  "AUDIO_TOO_LONG",
  "AUDIO_UNCLEAR",
  // Stage 3, slice 5 (B12): a price asked for a pack Le Prix du Jour doesn't follow, or no longer does.
  "NOT_FOLLOWED",
  // Slice 7 (B22): the price or the private answer isn't the one the buyer read any more (T2, T27).
  "PRICE_STALE",
  // The account already holds as many reservations as it may at such prices, across every shop (FQ117).
  "RESERVATION_LIMIT",
  // Joining a Plan d'offre (B17): no place free now, or a quote that no longer holds.
  "CAMPAIGN_FULL",
  "QUOTE_STALE",
  // From a Plan d'achat: the shop's zone isn't one of theirs for it (B34; T18).
  "ZONE_NOT_ACCEPTED",
  // Publishing one (M13): what the shop read of it no longer holds, the product, the address or the hours having changed.
  "PREVIEW_STALE",
] as const satisfies readonly ErrorCodeName[];
export type RuleCode = (typeof RULE_CODES)[number];

export type Failure =
  | { kind: "offline" }
  | { kind: "unavailable" }
  | { kind: "signedOut" }
  | { kind: "missing"; param: string | null }
  | { kind: "forbidden" }
  | { kind: "versionConflict"; currentVersion: number | null }
  | { kind: "idempotencyMismatch" }
  /** `param`: what stands in the way, when the server names it. */
  | { kind: "stateConflict"; param?: string }
  | { kind: "stockConflict"; available: number | null }
  /** Places taken in Plans d'offre without paying: three in one, with the wait, or two at once in others, with none (FQ174). */
  | { kind: "placeLimit"; waitSeconds: number | null }
  | { kind: "rateLimited"; waitSeconds: number | null }
  /** As many requests as an account may: sent today, with the wait until the next, or open at a time, with none (FQ173). */
  | { kind: "intentLimit"; waitSeconds: number | null }
  /** As many Plans d'achat as one may start: one for the same product, which it names; or today, with the wait; or open at a
   * time, with neither (FQ179). */
  | { kind: "buyingLimit"; planId: string | null; waitSeconds: number | null }
  | { kind: "invalid"; param: string | null }
  | { kind: "rule"; code: RuleCode; param: string | null; missing: string[]; attemptsLeft: number | null };

const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const whole = (value: unknown, min: number): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= min ? value : null;
const isRule = (code: string): code is RuleCode => (RULE_CODES as readonly string[]).includes(code);

export function failureOf(answer: Exclude<Answer, { kind: "ok" }>): Failure {
  if (answer.kind === "offline") return { kind: "offline" };
  const error = answer.error;
  if (error === null) return { kind: "unavailable" };
  const facts = error as Record<string, unknown>;
  switch (error.code) {
    case "UNAUTHENTICATED":
      return { kind: "signedOut" };
    case "NOT_FOUND":
      return { kind: "missing", param: text(facts.param) };
    case "FORBIDDEN":
      return { kind: "forbidden" };
    case "VERSION_CONFLICT":
      return { kind: "versionConflict", currentVersion: whole(facts.current_version, 1) };
    case "IDEMPOTENCY_MISMATCH":
      return { kind: "idempotencyMismatch" };
    case "STATE_CONFLICT":
      return { kind: "stateConflict", ...(text(facts.param) ? { param: text(facts.param) ?? "" } : {}) };
    case "STOCK_CONFLICT":
      return { kind: "stockConflict", available: whole(facts.available, 0) };
    case "PLACE_LIMIT":
      return { kind: "placeLimit", waitSeconds: whole(facts.retry_after_seconds, 1) };
    case "RATE_LIMITED":
      return { kind: "rateLimited", waitSeconds: whole(facts.retry_after_seconds, 1) ?? answer.retryAfter };
    case "INTENT_LIMIT":
      return { kind: "intentLimit", waitSeconds: whole(facts.retry_after_seconds, 1) };
    case "BUYING_PLAN_LIMIT":
      return {
        kind: "buyingLimit",
        planId: text(facts.buying_plan_id),
        waitSeconds: whole(facts.retry_after_seconds, 1),
      };
    case "INVALID_REQUEST":
      return { kind: "invalid", param: text(facts.param) };
    default:
      if (!isRule(error.code)) return { kind: "unavailable" };
      return {
        kind: "rule",
        code: error.code,
        param: text(facts.param),
        missing: Array.isArray(facts.missing)
          ? facts.missing.filter((item): item is string => text(item) !== null)
          : [],
        attemptsLeft: whole(facts.attempts_left, 0),
      };
  }
}
