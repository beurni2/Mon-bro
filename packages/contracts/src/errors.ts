// Every error the API returns: one body for all of them, with a stable code, a safe French message,
// the request id, and the facts that help (spec §28; docs/TECH-DESIGN.md section 6). The messages
// live in strings/shared.errors.json, in neither tu nor vous, so the copy lint reads them (ADR-028).
// Adapted from Tadayo's packages/contracts/src/errors.ts (beurni2/tadayo at 9e4fda0, ADR-018), with
// spec §28's statuses and a message in each body.
import Type from "typebox";

import { count, id, version, ZoneRef } from "./common.ts";
import { named, opt } from "./registry.ts";
import strings from "../strings/shared.errors.json" with { type: "json" };

/** Each code with its HTTP status and when the API answers it. */
export const ERRORS = {
  INVALID_REQUEST: [
    422,
    "The request doesn't match the contract: a missing or unknown field, a bad value or a missing header. `param` names the first bad one, never its value.",
  ],
  UNAUTHENTICATED: [401, "No valid session: sign in again, or refresh the session (ADR-008)."],
  FORBIDDEN: [
    403,
    "Something the caller can see but may not do: an action outside the caller's role or capability at that branch (T20), Studio without a Studio session or the Studio role the operation names, or a right sign-in code verified with `client: studio`, or a second factor's step, for a number that isn't Studio staff. A role's refusal names nothing; in Studio, `param` names what the operator may not act on with the right role: their own account, their own proposal, or money they have a part in (`YourPart`; FQ150).",
  ],
  NOT_FOUND: [
    404,
    "Missing, or not the caller's to see, whether named in the path or in the body: the two are the same answer, and say nothing about what's hidden (T7). `param` names a body field at fault.",
  ],
  VERSION_CONFLICT: [
    409,
    "`If-Match` names an older version: someone changed the record since it was read. `current_version` is the record's version now, absent when there's none left; nothing was written (T54). `param` names the part, where a request sends a version for each.",
  ],
  IDEMPOTENCY_MISMATCH: [
    409,
    "The caller already used this `Idempotency-Key` for this operation with a different path or body: nothing was written (T54). A key belongs to its caller: the same key from another account is another command.",
  ],
  STOCK_CONFLICT: [
    409,
    "The movement or reservation would take more units than the line can give: nothing was moved (T22, T23). `available` is what it could take now: the free stock, or for a discrepancy the units on hand (spec §9). For a Plan d’offre, how many pieces this buyer could take.",
  ],
  STATE_CONFLICT: [
    409,
    "The record isn't in a state that allows this now (a grant already revoked, a verification or a proposal already decided): nothing was written. `param` names the part refused, where a request sends several. A preview's own refusals have their codes below.",
  ],
  PREVIEW_STALE: [
    409,
    "The preview can't be applied: it expired, or what it counted changed since. Preview again; nothing was written (ux §27).",
  ],
  UNITS_COMMITTED: [
    409,
    "The duplicate variant has units reserved, or allocated to a Plan d’offre, at some branch, and those promises point at it: nothing was previewed or merged (T22).",
  ],
  PAID_JOINS_LOCKED: [
    409,
    "Paid joins stay off outside `dev` until a contracted partner's evidence is recorded: nothing was previewed or switched (T44).",
  ],
  AI_LOCKED: [
    409,
    "The AI workflows stay off outside `dev` until the founder's own yes (FQ59): nothing was previewed or switched. Turning one off is never refused.",
  ],
  MEDIA_NOT_READY: [409, "An upload it names isn't ready: still being checked, or refused. `param` names the field."],
  CATALOG_CHECKS_FAILED: [
    409,
    "The draft can't be published: a check before publishing failed (cat §3.2). `failed_checks` names each; nothing was published.",
  ],
  MATERIAL_CHANGE: [
    422,
    "A materially different model, pack or specification is a new catalog entry, never an edit of this one (T64): create one. `param` names the field.",
  ],
  NO_ELIGIBLE_BRANCH: [
    409,
    "No branch is eligible for these terms now (T65; ai §7.2): nothing was published, changed or sent. Edit the terms or add zones; an unpublished draft stays on the phone.",
  ],
  INTENT_LIMIT: [
    409,
    "The account sent as many requests as it may in twenty-four hours, and `retry_after_seconds` says how long until the next; or, without it, it has as many open as it may at a time (FQ173): one closed makes room. Nothing was published or extended.",
  ],
  INTENT_EXPIRED: [
    409,
    "The buyer's request expired (spec §4; T1): renew it before changing it. Nothing was written. A shop answering an expired lead gets STATE_CONFLICT, as for any lead that ended.",
  ],
  OFFER_STALE: [
    409,
    "The offer no longer answers the request as it stands: the request's revision moved, or the offer's version changed or lapsed (T26). Read both again; nothing was written.",
  ],
  PRICE_STALE: [
    409,
    "The price or the private answer isn't one the buyer may still take: it changed, its 24 hours passed, it was withdrawn, or its shop no longer sells the pack at it, whatever the reason, which isn't said (T2, T27, T65). Read it again; nothing was written.",
  ],
  RESERVATION_LIMIT: [
    409,
    "The account already holds as many reservations as one may at a day's price or a private answer, across every shop (FQ117): nothing was reserved. One collected, cancelled or expired makes room.",
  ],
  NOT_FOLLOWED: [
    409,
    "Le Prix du Jour doesn't follow this pack, or no longer does (cat §9.3): there's no price to ask for, to watch or to keep. Nothing was written.",
  ],
  QUOTE_STALE: [
    409,
    "The quote can't be used to join any more: its ten minutes passed, or it isn't for these terms (T33). Ask for another and show it again, its box unticked; nothing was held or charged.",
  ],
  CAMPAIGN_FULL: [
    409,
    "Every place of the plan is paid or being paid now (T37): nothing was held or charged. One may come back before the close.",
  ],
  PLACE_LIMIT: [
    409,
    "The account takes places in Plans d'offre without paying for them as often as one may (FQ174): nothing was held or charged. With `retry_after_seconds`, it took three in this plan and may take another then. Without it, two places of other plans wait for its payment now: paid, given back or past their five minutes, they make room.",
  ],
  BUYING_PLAN_LIMIT: [
    409,
    "The account starts Plans d'achat as often as one may (FQ179): nothing was published. Said in this order: with `buying_plan_id`, it has one open for this product already, that one; with neither field, five are open, and closing one makes room; with `retry_after_seconds`, it started three in twenty-four hours, and may start the next then.",
  ],
  ZONE_NOT_ACCEPTED: [
    409,
    "The buyer came from a Plan d'achat, and the shop's zone, one of the plan's, isn't among those they accepted for it (T18): `zone` names it, and nothing was held or charged. Ask « Ajouter … à ce plan ? », add it (`setBuyingPlanMembership`), then ask for the quote again.",
  ],
  PICKUP_CODE_REFUSED: [
    422,
    "The pickup code isn't accepted: wrong, or replaced by a reissue (T25). The same answer for each, saying nothing about any buyer or purchase; nothing was handed over, and only the attempt was kept, for the limits (RATE_LIMITED).",
  ],
  BALANCE_CHANGED: [
    409,
    "The amount to collect isn't the one the cashier confirmed (spec §28): read the purchase again before confirming. Nothing was recorded.",
  ],
  PURCHASE_ON_HOLD: [
    409,
    "A support case holds the purchase (spec §14, §17): it isn't handed over until the case resolves. Nothing was written.",
  ],
  CODE_INVALID: [
    422,
    "The code sent by SMS is wrong, or was sent from another installation than the one that asked for it. `attempts_left` says how many tries are left for this number: they're counted per number, across codes, and a new code replaces the last (T21). A sign-in's and a payout account's are counted apart.",
  ],
  CODE_EXPIRED: [
    422,
    "The code is no longer valid: it expired, a newer code replaced it, it was already used, or its tries ran out. Ask for a new code, within the number's limits (T21).",
  ],
  TOTP_INVALID: [
    422,
    "The second factor's code is wrong, or was already used in its time step. `attempts_left` says how many tries the account has left before it's locked: they're counted per account, across sign-ins (T21).",
  ],
  LOCALITY_NOT_ACTIVE: [422, "The locality isn't open on Mon Bro yet (spec §2): `param` names the field."],
  ZONE_NOT_ACTIVE: [422, "A zone isn't active, or isn't in the locality given (spec §2): `param` names the field."],
  VERIFICATION_INCOMPLETE: [422, "Something the verification needs is missing (spec §18): `missing` names each item."],
  AI_UNAVAILABLE: [
    409,
    "The guidance can't answer now: its workflow is switched off, the month's AI spending stopped inference, or the model is unreachable (ai §13.1, §15.3). Nothing was sent to a model; the manual path works as before (T69), and the code gives no reason.",
  ],
  SESSION_EXPIRED: [
    409,
    "The guidance session expired, 24 hours after its last change (FQ98): nothing was applied. Start a new one; the draft on the phone stays.",
  ],
  VOICE_CONSENT_REQUIRED: [
    409,
    "The account hasn't consented to cloud transcription for the disclosure in force (ai §11.1; FQ96): nothing was issued or recorded. Ask, then record.",
  ],
  AUDIO_TOO_LONG: [
    422,
    "The recording passes 30 seconds (FQ60), as declared or as received: nothing was transcribed, and the recording is deleted (ADR-060).",
  ],
  AUDIO_UNCLEAR: [
    422,
    "The speech couldn't be transcribed clearly enough to use (ai §11.2): nothing was kept but the attempt, for the limits, and the recording is deleted (ADR-060). Record again or type.",
  ],
  RATE_LIMITED: [
    429,
    "Too many attempts: wait `retry_after_seconds` (also the `Retry-After` header) before trying again (T21).",
  ],
} as const satisfies Record<string, readonly [number, string]>;

export type ErrorCodeName = keyof typeof ERRORS;
export const ERROR_CODES = Object.keys(ERRORS) as ErrorCodeName[];

export function statusOf(code: ErrorCodeName): number {
  return ERRORS[code][0];
}

/** The safe French message for a code, from strings/shared.errors.json. */
export function messageOf(code: ErrorCodeName): string {
  const messages: Record<string, string | undefined> = strings.errors;
  const message = messages[code];
  if (message === undefined) throw new Error(`strings/shared.errors.json has no message for ${code}`);
  return message;
}

/** The codes as one named enum. */
export const ErrorCode = named(
  "ErrorCode",
  "The stable error codes. A client decides from the code, never from the message.",
  Type.Enum(ERROR_CODES),
);

/** Items `VERIFICATION_INCOMPLETE` can name. */
export const VerificationItem = named(
  "VerificationItem",
  "Something a merchant's verification needs (spec §18): the business's details, a branch's address, zone or hours, a branch photo, or an identity or branch document.",
  Type.Enum([
    "business_name",
    "business_phone",
    "categories",
    "branch_address",
    "branch_zone",
    "branch_hours",
    "branch_photo",
    "identity_document",
    "branch_document",
  ]),
);

/** The checks before publishing a catalog entry, which `CATALOG_CHECKS_FAILED` can name (cat §3.2). */
export const CatalogCheckName = named(
  "CatalogCheckName",
  "A check before publishing (cat §3.2): the category's schema is published and the entry follows its version; every attribute the schema requires is stated; every image the draft names approved and allowed on the entry (an exact one only on its own variant), or `dev`'s approved placeholder: one withdrawn since the draft was saved fails it until the draft is saved again (ADR-084); no unresolved probable duplicate by exact attributes, and no name, label or identity the catalog already holds; at least one allowed condition; with a variant, its family is published (and not archived, at the variant's first publication: FQ78) and the variant states each attribute the family states, with the family's value.",
  Type.Enum(["schema", "required_attributes", "image", "duplicates", "conditions", "family"]),
);

export const ApiError = named(
  "Error",
  "Every error's body. `message` is safe to show as it is; the fields after it appear only with the codes that use them.",
  Type.Object({
    code: ErrorCode,
    message: Type.String({ description: "A safe French message, from strings/shared.errors.json (ADR-028)." }),
    request_id: Type.String({ description: "The request's id, to quote to support. It names nothing else." }),
    param: opt(
      Type.String({
        description:
          "The field or header at fault, by name, never its value. A field inside an object is named by its path, dot-separated (`first_branch.name`); a field inside a list by the list's name (`hours`), but a photo of a product's details by its place in it, from 0, when that photo alone is refused (`details.photo_upload_ids.1`).",
      }),
    ),
    current_version: opt(
      version("With VERSION_CONFLICT: the record's version now; absent when it's gone, or never was: read it again."),
    ),
    attempts_left: opt(count("With CODE_INVALID and TOTP_INVALID: the tries left.")),
    retry_after_seconds: opt(
      Type.Integer({
        minimum: 1,
        maximum: 86_400,
        description:
          "With RATE_LIMITED, INTENT_LIMIT for a day's requests, PLACE_LIMIT for the tries in one plan and BUYING_PLAN_LIMIT for a day's plans: the seconds to wait.",
      }),
    ),
    available: opt(
      count(
        "With STOCK_CONFLICT: the free stock now, or for a discrepancy the units on hand. Joining a Plan d’offre, how many pieces this buyer could take now, never more than it allows one buyer.",
      ),
    ),
    buying_plan_id: opt(id("With BUYING_PLAN_LIMIT: the buyer's own open plan for the same product.")),
    zone: opt(ZoneRef),
    missing: opt(
      Type.Array(VerificationItem, { minItems: 1, description: "With VERIFICATION_INCOMPLETE: what's missing." }),
    ),
    failed_checks: opt(
      Type.Array(CatalogCheckName, { minItems: 1, description: "With CATALOG_CHECKS_FAILED: the checks that failed." }),
    ),
  }),
);
