// Offers: a branch's private answer to a buyer's request, slice 4's first part (the contract's createOffer,
// reviseOffer, withdrawOffer, getBranchOffer, listBranchOffers, getOffer, declineOffer and
// listIntentMatches; B09, M06, M10; spec §5, §9, §18; cat §5.3, §7, §8.1, CAT-11; FQ51, FQ61, FQ69, FQ82;
// ADR-042, ADR-053; T1, T6, T7, T8, T10, T14, T20, T22, T24, T26, T27, T28, T32, T46, T54, T65, T66, T71,
// T72, T73; docs/plans/stage-2-offers.md).
//
// A branch's staff holding `answer_requests` send an offer from one of the branch's registrations a lead
// matched (./leads.ts `leadMatches`): the predicate's own, or an alternative the request welcomes (FQ82).
// Each send is a version answering the request's current revision, at the quantity it asks, with the
// catalog snapshot read then (T72), the stock confirmed free, the server's total, and photos of the actual
// item (T71). Another branch's offer answers NOT_FOUND exactly as a missing one (T7, T10).
//
// The buyer reads the request's offers alone (T66), each in its state now (./offer-states.ts); an offer
// whose total is above the budget now is never listed and answers NOT_FOUND (T7, T8), while its branch reads
// it exactly as any other; the version before is left out of the comparison while its total is above it.
// The buyer's photos are signed after the transaction (T14); the branch reads their ids alone.
//
// One command per write (T54): the key, the policy, then T24's locks (the request `FOR SHARE`, the offer
// `FOR NO KEY UPDATE`, the registration's variant, the registration and its stock line `FOR SHARE`, the
// uploads; ADR-042, ADR-053), the policy again with the clock after them (T1), the checks, the rows, an
// outbox event with ids only (T46), the receipt.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { OFFER_TOTAL_MAX } from "./ai/offer.ts";
import { decide } from "./authz/decide.ts";
import { isEligible, type Demand } from "./authz/eligibility.ts";
import { idempotencyKey, ifMatch, outbox, requestHash, runCommand, type Finish, type Outcome } from "./command.ts";
import { variantCard } from "./catalog-entries.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { intentRows, type IntentRow } from "./intents.ts";
import { leadMatches, mayAnswer, type Asked } from "./leads.ts";
import {
  branchReads,
  branchState,
  buyerAsks,
  buyerOffersOn,
  buyerState,
  comparablePrevious,
  offerRows,
  photosOf,
  previousVersions,
  requestOpen,
  standings,
  stillAnswering,
  withinBudget,
  type BranchState,
  type BuyerState,
  type Listed,
  type OfferRow,
  type VersionRow,
} from "./offer-states.ts";
import { photoList, signPrivatePhotos } from "./photos.ts";
import { detailsSentWith, detailsToSend, withoutHiddenDetails } from "./product-details.ts";
import { lapsedFreeOn } from "./reservation-holds.ts";
import { stateAt } from "./request-state.ts";
import { allowed, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant, requestedInstant } from "./time/instants.ts";
import { lockVariants } from "./stock-ledger.ts";
import { lockUploads } from "./uploads.ts";

interface FeeInput {
  readonly label: string;
  readonly amount_xof: number;
}

/** The terms every send restates (the contract's offerTermFields). */
interface Terms {
  readonly intent_revision: number;
  readonly quantity: number;
  readonly unit_price_xof: number;
  readonly fees: readonly FeeInput[];
  readonly valid_until: string;
  readonly warranty_months: number;
  readonly note?: string;
  readonly photo_upload_ids?: readonly string[];
}

interface CreateBody extends Terms {
  readonly branch_id: string;
  readonly registration_id: string;
}

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const CONFLICT: Refused = { refusal: "STATE_CONFLICT" };
const invalid = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });

const instant = (us: string) => contractInstant(fromMicros(us) ?? 0n);

function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

// ---- What the answers carry.

/** The contract's BranchRef: the offering branch and its zone. */
export const branchOf = (
  row: Pick<OfferRow, "branch_id" | "merchant_id" | "branch_name" | "zone_id" | "zone_name">,
) => ({
  id: row.branch_id,
  merchant_id: row.merchant_id,
  name: row.branch_name,
  zone: { id: row.zone_id, name: row.zone_name },
});

/** The contract's OfferProduct: the variant at the catalog version snapshotted (T72), its condition and label. */
const productOf = (
  terms: Pick<OfferRow | VersionRow, "variant_id" | "catalog_version" | "condition" | "product">,
  alternative: boolean,
  deps: Pick<Deps, "storage">,
) => ({
  variant: variantCard(terms.variant_id, terms.product, deps.storage),
  catalog_version: terms.catalog_version,
  condition: terms.condition,
  alternative,
});

const feesOf = (fees: readonly FeeInput[]) => fees.map((fee) => ({ label: fee.label, amount_xof: fee.amount_xof }));

/** The shop's own details an offer's current version was sent with, unless Studio took them off since (ADR-092). */
type Details = Record<string, unknown> | undefined;

/** The fields both sides read (the contract's offerFields): no thread before part 2. */
function offerFields(
  row: OfferRow,
  details: Details,
  deps: Pick<Deps, "storage">,
  now: ServerNow,
): Record<string, unknown> {
  return {
    id: row.id,
    version: row.version,
    intent_id: row.intent_id,
    intent_revision: row.intent_revision,
    branch: branchOf(row),
    product: productOf(row, row.alternative, deps),
    quantity: row.quantity,
    unit_price_xof: row.unit_price_xof,
    fees: feesOf(row.fees),
    total_xof: row.total_xof,
    valid_until: instant(row.valid_until_us),
    warranty_months: row.warranty_months,
    ...(row.note === null ? {} : { note: row.note }),
    ...(details === undefined ? {} : { details }),
    ...(row.thread_id === null ? {} : { thread_id: row.thread_id }),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** The contract's OfferVersion: an earlier version's terms (T27). */
function versionJson(version: VersionRow, deps: Pick<Deps, "storage">): Record<string, unknown> {
  return {
    version: version.version,
    product: productOf(version, version.alternative, deps),
    quantity: version.quantity,
    unit_price_xof: version.unit_price_xof,
    fees: feesOf(version.fees),
    total_xof: version.total_xof,
    valid_until: instant(version.valid_until_us),
    warranty_months: version.warranty_months,
    ...(version.note === null ? {} : { note: version.note }),
  };
}

/**
 * The contract's BranchOffer: the photos by id alone (T71); while it reads reserved, when its buyer accepted it,
 * never the reservation (T20); and the version before from version 2 on, above the budget or not, so its
 * absence tells nothing of what the buyer sees (T8).
 */
async function branchOfferOf(
  tx: postgres.TransactionSql,
  row: OfferRow,
  deps: Pick<Deps, "storage">,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const photos = (await photosOf(tx, [row])).get(row.id) ?? [];
  const previous = (await previousVersions(tx, [row])).get(row.id);
  const details = (await detailsSentWith(tx, [row])).get(row.id);
  const state = branchState(row, now, (await standings(tx, [row])).get(row.id));
  return {
    ...offerFields(row, details, deps, now),
    photo_ids: [...photos],
    state,
    sent_at: instant(row.sent_us),
    ...(state === "reserved" && row.accepted_us !== null ? { accepted_at: instant(row.accepted_us) } : {}),
    ...(previous === undefined ? {} : { previous: versionJson(previous, deps) }),
  };
}

/** The contract's BranchOfferSummary. */
function branchSummaryOf(row: OfferRow, state: BranchState, deps: Pick<Deps, "storage">): Record<string, unknown> {
  return {
    id: row.id,
    version: row.version,
    intent_id: row.intent_id,
    intent_revision: row.intent_revision,
    branch: branchOf(row),
    product: productOf(row, row.alternative, deps),
    quantity: row.quantity,
    total_xof: row.total_xof,
    valid_until: instant(row.valid_until_us),
    state,
    sent_at: instant(row.sent_us),
  };
}

/**
 * The contract's BuyerOffer: the photos by id, their URLs signed after the transaction (T14); when the buyer
 * could first see it (its first send, FQ61), its latest revision's time, and the version before with its
 * quantity (T27), unless that version's total is above the budget now (`comparablePrevious`, T8).
 */
function buyerOfferOf(
  row: OfferRow,
  state: BuyerState,
  photoIds: readonly string[],
  previous: VersionRow | undefined,
  details: Details,
  deps: Pick<Deps, "storage">,
  now: ServerNow,
): Record<string, unknown> {
  return {
    ...offerFields(row, details, deps, now),
    photos: photoIds.map((id) => ({ id })),
    state,
    received_at: instant(row.created_us),
    ...(row.version > 1 ? { revised_at: instant(row.sent_us) } : {}),
    ...(previous === undefined ? {} : { previous: versionJson(previous, deps) }),
  };
}

/**
 * `runCommand`'s finish for a BuyerOffer: its photos' URLs signed, never kept in the receipt (T14); and,
 * since it runs for a replay too, the version before left out once its total is above the budget now (T8),
 * as a fresh read leaves it out (`comparablePrevious`); so are the shop's details, once Studio took them off.
 */
function finishBuyerOffer(deps: Deps): Finish {
  return async (answer) => {
    const out = structuredClone(answer) as Record<string, unknown>;
    if (out["previous"] !== undefined && !(await previousWithin(deps, String(out["id"]), out["previous"])))
      delete out["previous"];
    await withoutHiddenDetails(deps, out);
    await signPrivatePhotos(deps, photoList(out["photos"]));
    return out;
  };
}

/** Whether a stored answer's version before is within its request's budget now (T8), read after the commit. */
async function previousWithin(deps: Pick<Deps, "sql">, offerId: string, previous: unknown): Promise<boolean> {
  const total = (previous as { total_xof?: unknown } | null)?.total_xof;
  if (typeof total !== "number") return false;
  const [row] = await deps.sql.begin(
    (tx) => tx<{ budget_xof: number }[]>`
      SELECT i.max_total_xof::int4 AS budget_xof FROM app.offer o JOIN app.intent i ON i.id = o.intent_id
      WHERE o.id = ${offerId}
    `,
  );
  return withinBudget({ total_xof: total, budget_xof: row?.budget_xof ?? null });
}

// ---- The request's terms and the predicate.

/** The zones a request reaches, by id: the predicate's accepted zones. */
async function zoneIds(tx: postgres.TransactionSql, intentId: string): Promise<string[]> {
  const rows = await tx<{ zone_id: string }[]>`
    SELECT zone_id FROM app.intent_zone WHERE intent_id = ${intentId} ORDER BY zone_id COLLATE "C"
  `;
  return rows.map((row) => row.zone_id);
}

/** A request's current terms as the predicate reads them, without `open`. */
const demandOf = (row: IntentRow, zones: readonly string[]): Omit<Demand, "open"> => ({
  entryId: row.entry_id,
  requirements: row.requirements,
  condition: row.condition,
  zoneIds: zones,
});

/**
 * The request at its current revision, when the predicate admits the branch to its terms as if it were
 * open (T65): what an offer answers. Undefined for a request it doesn't admit the branch to, the same
 * whatever term fails or whether it exists (T7); a request no longer open is told apart after, by the
 * caller, as STATE_CONFLICT for a reason not told.
 */
async function answerable(
  tx: postgres.TransactionSql,
  branchId: string,
  intentId: string,
): Promise<{ readonly row: IntentRow; readonly zones: string[] } | undefined> {
  const [row] = await intentRows(tx, tx`i.id = ${intentId}`);
  if (row === undefined) return undefined;
  const zones = await zoneIds(tx, intentId);
  return (await isEligible(tx, branchId, { ...demandOf(row, zones), open: true })) ? { row, zones } : undefined;
}

/**
 * Where the branch stands on the request the path names at `now`, as its leads read it (T7, T65; FQ69):
 * open, the request open and the predicate admitting the branch to its current terms, with them; `ended`,
 * a request the branch offered on that is no longer open or no longer admits it (STATE_CONFLICT, for a
 * reason not told); undefined for any other, which the branch can't read: NOT_FOUND exactly as a missing
 * one. A close, an expiry and a revision the branch doesn't meet read alike, and a request no longer open
 * never says whether its terms would admit the branch.
 */
export async function standing(
  tx: postgres.TransactionSql,
  branchId: string,
  intentId: string,
  now: ServerNow,
): Promise<{ readonly row: IntentRow; readonly zones: string[] } | "ended" | undefined> {
  const [row] = await intentRows(tx, tx`i.id = ${intentId}`);
  if (row === undefined) return undefined;
  if (stateAt(row, now) === "active") {
    const zones = await zoneIds(tx, intentId);
    if (await isEligible(tx, branchId, { ...demandOf(row, zones), open: true })) return { row, zones };
  }
  const [offered] = await tx`SELECT 1 FROM app.offer WHERE intent_id = ${intentId} AND branch_id = ${branchId}`;
  return offered === undefined ? undefined : "ended";
}

// ---- The checks a send makes.

/** The registration an offer comes from, as locked. */
interface Registration {
  readonly variant_id: string;
  readonly condition: "new" | "used";
  readonly availability: "unknown" | "available" | "unavailable";
}

/**
 * The branch's registration, locked in ADR-053's order: its variant `FOR SHARE` first (an archive or a merge
 * of it waits, or went first), read before any lock, then the registration `FOR SHARE` (a pause waits).
 * Undefined for none of the branch's, which takes no lock (T7); `moved` for one a merge moved to another
 * variant in between, which the caller refuses (STATE_CONFLICT: the branch sends again, reading it moved).
 */
async function lockRegistration(
  tx: postgres.TransactionSql,
  branchId: string,
  registrationId: string,
): Promise<Registration | "moved" | undefined> {
  const [seen] = await tx<{ variant_id: string }[]>`
    SELECT variant_id FROM app.branch_product WHERE id = ${registrationId} AND branch_id = ${branchId}
  `;
  if (seen === undefined) return undefined;
  await lockVariants(tx, [seen.variant_id], "share");
  const [row] = await tx<Registration[]>`
    SELECT variant_id, condition, availability FROM app.branch_product
    WHERE id = ${registrationId} AND branch_id = ${branchId} FOR SHARE
  `;
  if (row === undefined) return undefined;
  return row.variant_id === seen.variant_id ? row : "moved";
}

/**
 * The free units of the branch's line of the registration's variant and condition, the line held `FOR
 * SHARE` so no movement lands meanwhile (T22, T23); 0 for a line no movement has made. With the clock read
 * after the locks, `freeAt` adds what reservations past their deadline still hold (T1).
 */
async function lockFree(tx: postgres.TransactionSql, branchId: string, registration: Registration): Promise<number> {
  const [row] = await tx<{ free: number }[]>`
    SELECT free FROM app.branch_stock
    WHERE branch_id = ${branchId} AND variant_id = ${registration.variant_id} AND condition = ${registration.condition}
    FOR SHARE
  `;
  return row?.free ?? 0;
}

/**
 * The terms against the revision they answer and the server's clock: the revision's quantity (INVALID_REQUEST
 * naming `quantity`); a total, the price times the quantity plus the fees, at most 1 000 000 000 F CFA
 * (naming `unit_price_xof`); a validity after the clock and at most the request's expiry (`valid_until`); a
 * warranty when the request requires one (`warranty_months`).
 */
function termsRefused(body: Terms, row: IntentRow, now: ServerNow): Refused | undefined {
  if (body.quantity !== row.quantity) return invalid("quantity");
  if (totalOf(body) > OFFER_TOTAL_MAX) return invalid("unit_price_xof");
  const valid = requestedInstant(body.valid_until);
  if (valid === null || valid <= now.epochMicroseconds || valid > (fromMicros(row.expires_us) ?? 0n)) {
    return invalid("valid_until");
  }
  if (row.warranty === "required" && body.warranty_months === 0) return invalid("warranty_months");
  return undefined;
}

/** The comparable total: the price times the quantity, plus the fees (spec §5), computed by the server. */
const totalOf = (body: Terms) =>
  body.unit_price_xof * body.quantity + body.fees.reduce((sum, fee) => sum + fee.amount_xof, 0);

/**
 * The line's free units at `now`: as locked, with what reservations past their deadline will give back free,
 * once they've covered the line's uncovered units (spec §9).
 */
async function freeAt(
  tx: postgres.TransactionSql,
  branchId: string,
  registration: Registration,
  locked: number,
  now: ServerNow,
): Promise<number> {
  return locked + (await lapsedFreeOn(tx, { branchId, variantId: registration.variant_id, ...registration }, now));
}

/**
 * The stock behind a send (cat §8.1; T22): the registration marked `available` (stock is confirmed before
 * any offer), else STOCK_CONFLICT without `available`, since its line's units are not what's in question;
 * and its line holding at least the quantity free (`freeAt`), else STOCK_CONFLICT with the free units,
 * which are true (T24). A send allocates nothing: a reservation does (./reservations.ts).
 */
function stockRefused(registration: Registration, free: number, quantity: number): Refused | undefined {
  if (registration.availability !== "available") return { refusal: "STOCK_CONFLICT" };
  return free < quantity ? { refusal: "STOCK_CONFLICT", facts: { available: free } } : undefined;
}

/**
 * The photos a send names (T71): each one of the offer's own already (`offerId`'s, any version), or the
 * caller's own `offer_photo` upload of the merchant, never on an offer and not discarded, which `decide`'s
 * `upload.create` still lets the caller make. Anything else answers NOT_FOUND naming nothing (T7: the
 * privacy matrix compares it with a guessed path id); one not ready, MEDIA_NOT_READY. Read after the
 * uploads' lock (`lockUploads`), in a statement of its own, so it sees an attachment committed while this
 * waited.
 */
async function photosRefused(
  tx: postgres.TransactionSql,
  who: Asked,
  offerId: string | undefined,
  ids: readonly string[],
): Promise<Refused | undefined> {
  const kept =
    offerId === undefined
      ? new Set<string>()
      : new Set(
          (await tx<{ upload_id: string }[]>`SELECT upload_id FROM app.offer_photo WHERE offer_id = ${offerId}`).map(
            (row) => row.upload_id,
          ),
        );
  const fresh = ids.filter((id) => !kept.has(id));
  if (fresh.length === 0) return undefined;
  const asked = { action: "upload.create", merchantId: who.branch.merchant_id, purpose: "offer_photo" } as const;
  if (!decide(who.person, asked, who.now).allowed) return NOT_FOUND;
  const rows = await tx<
    { merchant_id: string | null; uploader_id: string; purpose: string; status: string; attached: boolean }[]
  >`
    SELECT u.merchant_id, u.uploader_id, u.purpose, u.status,
           EXISTS (SELECT 1 FROM app.offer_photo p WHERE p.upload_id = u.id) AS attached
    FROM app.upload u WHERE u.id = ANY (${fresh}::text[])
  `;
  const usable = rows.filter(
    (row) =>
      row.merchant_id === who.branch.merchant_id &&
      row.uploader_id === who.person.userId &&
      row.purpose === "offer_photo" &&
      row.status !== "discarded" &&
      !row.attached,
  );
  if (usable.length !== fresh.length) return NOT_FOUND;
  return usable.some((row) => row.status !== "ready")
    ? { refusal: "MEDIA_NOT_READY", facts: { param: "photo_upload_ids" } }
    : undefined;
}

/** The variant's latest published catalog version now: what a send snapshots (T72). */
async function publishedNumber(tx: postgres.TransactionSql, variantId: string): Promise<number | undefined> {
  const [row] = await tx<{ number: number }[]>`
    SELECT number FROM app.catalog_version WHERE entry_id = ${variantId} AND state = 'published'
    ORDER BY number DESC LIMIT 1
  `;
  return row?.number;
}

/**
 * `runCommand`'s finish for a BranchOffer: on a replay, the shop's details left out once Studio took them off, as
 * getBranchOffer leaves them out.
 */
const finishBranchOffer =
  (deps: Deps): Finish =>
  async (answer) => {
    const out = structuredClone(answer) as Record<string, unknown>;
    await withoutHiddenDetails(deps, out);
    return out;
  };

/** Writes a version, the product's own details with it as they are now (T72), and its photos, the offer already at that version (the deferred key checks both at commit). */
async function writeVersion(
  tx: postgres.TransactionSql,
  version: {
    readonly offerId: string;
    readonly number: number;
    readonly row: IntentRow;
    readonly registrationId: string;
    readonly registration: Registration;
    readonly alternative: boolean;
    readonly catalogVersion: number;
    readonly body: Terms;
    readonly sentBy: string;
    readonly now: ServerNow;
  },
): Promise<void> {
  const { body } = version;
  await tx`
    INSERT INTO app.offer_version (offer_id, version, intent_id, intent_revision, intent_expires_at, variant_id,
                                   catalog_version, condition, alternative, quantity, unit_price_xof, fees,
                                   total_xof, valid_until, warranty_months, note, details_id, photo_count, sent_by,
                                   sent_at)
    VALUES (${version.offerId}, ${version.number}, ${version.row.id}, ${version.row.revision},
            ${pgInstant(fromMicros(version.row.expires_us) ?? 0n)}, ${version.registration.variant_id},
            ${version.catalogVersion}, ${version.registration.condition}, ${version.alternative}, ${body.quantity},
            ${body.unit_price_xof},
            ${tx.json(feesOf(body.fees))}, ${totalOf(body)},
            ${pgInstant(requestedInstant(body.valid_until) ?? 0n)}, ${body.warranty_months}, ${body.note ?? null},
            ${await detailsToSend(tx, version.registrationId)}, ${(body.photo_upload_ids ?? []).length}, ${version.sentBy}, ${pgInstant(version.now.epochMicroseconds)})
  `;
  for (const [position, uploadId] of (body.photo_upload_ids ?? []).entries()) {
    await tx`
      INSERT INTO app.offer_photo (offer_id, version, upload_id, position)
      VALUES (${version.offerId}, ${version.number}, ${uploadId}, ${position})
    `;
  }
}

/** The answer to a branch's command: its offer now, as getBranchOffer reads it. */
async function branchAnswer(
  tx: postgres.TransactionSql,
  deps: Deps,
  offerId: string,
  now: ServerNow,
  status: 201,
): Promise<Outcome> {
  const [row] = await offerRows(tx, tx`o.id = ${offerId}`, now);
  if (row === undefined) throw new Error("offers: an offer went missing in its own transaction");
  const value = await branchOfferOf(tx, row, deps, now);
  return { ok: { status, audience: "lead", schema: "BranchOffer", value, now } };
}

// ---- A branch's commands.

/**
 * Sends an offer on a lead (createOffer; M06), as one command with a key (T54): the policy at the branch
 * named (`answer_requests`, T20), holding the caller's grants; where the branch stands on the request
 * (`standing`): NOT_FOUND for one it can't read, which never learns of a newer revision or of a closed
 * request's terms (T7, T65), STATE_CONFLICT for a lead of its that ended, for a reason not told (FQ69);
 * T24's locks: the request `FOR SHARE` (an edit, renewal or close waits), the registration's variant, the
 * registration and its stock line `FOR SHARE`, the uploads; then the policy again, with the clock after
 * the locks (T1), and where it stands again. Then, in order: an older revision OFFER_STALE, a later one
 * INVALID_REQUEST naming `intent_revision`; a registration none of the lead's matches or alternatives
 * (FQ82), INVALID_REQUEST naming `registration_id`; the terms (`termsRefused`); an offer from that
 * registration on the request already, STATE_CONFLICT (the branch revises its own; one withdrawn or
 * declined is final for it, FQ83); the stock (`stockRefused`); the photos (`photosRefused`). The offer,
 * its first version with the catalog snapshot (T72) and its label, its photos, and `offer.sent` with ids
 * only (T46). The answer is the same within or above the buyer's budget (T8). A retry with the key answers
 * its receipt once the policy and where the branch stands are asked again: a key reused on a request the
 * branch can't read answers NOT_FOUND, as that request does (T7).
 */
export async function createOffer(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const body = request.body as CreateBody;
  const branchId = body.branch_id;
  // The policy and where the branch stands, before anything else, so a caller who can't read the lead
  // learns nothing (T7).
  const mayRead = async (tx: postgres.TransactionSql): Promise<Refused | undefined> => {
    const who = await mayAnswer(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    return (await standing(tx, branchId, intentId, who.now)) === undefined ? NOT_FOUND : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(mayRead);
    if (refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "createOffer",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: mayRead,
  };
  const act = async (tx: postgres.TransactionSql): Promise<Outcome> => {
    const policy = await mayAnswer(deps, tx, request, branchId, true);
    if ("refusal" in policy) return policy;
    const first = await standing(tx, branchId, intentId, policy.now);
    if (first === undefined) return NOT_FOUND;
    if (first === "ended") return CONFLICT;
    await tx`SELECT 1 FROM app.intent WHERE id = ${intentId} FOR SHARE`;
    const registration = await lockRegistration(tx, branchId, body.registration_id);
    const free = typeof registration === "object" ? await lockFree(tx, branchId, registration) : 0;
    await lockUploads(tx, policy.branch.merchant_id, body.photo_upload_ids);
    // The policy again after the locks, at the clock read after them: a grant that ended or was revoked
    // while this waited refuses it (T1, T54).
    const who = await mayAnswer(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    const { now } = who;
    const current = await standing(tx, branchId, intentId, now);
    if (current === undefined) return NOT_FOUND;
    if (current === "ended") return CONFLICT;
    const { row, zones } = current;
    if (body.intent_revision < row.revision) return { refusal: "OFFER_STALE" };
    if (body.intent_revision > row.revision) return invalid("intent_revision");
    const { exact, alternatives } = await leadMatches(tx, branchId, row, zones);
    if (exact.length === 0) return NOT_FOUND;
    const alternative = !exact.includes(body.registration_id) && alternatives.includes(body.registration_id);
    if (registration === undefined || (!exact.includes(body.registration_id) && !alternative)) {
      return invalid("registration_id");
    }
    if (registration === "moved") return CONFLICT;
    const termsRefusal = termsRefused(body, row, now);
    if (termsRefusal) return termsRefusal;
    const [existing] = await tx`
      SELECT 1 FROM app.offer WHERE intent_id = ${intentId} AND registration_id = ${body.registration_id}
    `;
    if (existing !== undefined) return CONFLICT;
    const stockRefusal = stockRefused(registration, await freeAt(tx, branchId, registration, free, now), body.quantity);
    if (stockRefusal) return stockRefusal;
    const photoRefusal = await photosRefused(tx, who, undefined, body.photo_upload_ids ?? []);
    if (photoRefusal) return photoRefusal;
    const catalogVersion = await publishedNumber(tx, registration.variant_id);
    if (catalogVersion === undefined) throw new Error("offers: a matched registration without a published version");

    const offerId = newId("off");
    const at = pgInstant(now.epochMicroseconds);
    // An offer from this registration made meanwhile, by a send that committed after this one read none:
    // the branch revises its own.
    const made = await tx`
      INSERT INTO app.offer (id, intent_id, branch_id, registration_id, version, state, created_at, updated_at)
      VALUES (${offerId}, ${intentId}, ${branchId}, ${body.registration_id}, 1, 'sent', ${at}, ${at})
      ON CONFLICT (intent_id, registration_id) DO NOTHING
      RETURNING id
    `;
    if (made.length === 0) return CONFLICT;
    await writeVersion(tx, {
      offerId,
      number: 1,
      row,
      registrationId: body.registration_id,
      registration,
      alternative,
      catalogVersion,
      body,
      sentBy: who.person.userId,
      now,
    });
    await outbox(tx, {
      type: "offer.sent",
      aggregateType: "offer",
      aggregateId: offerId,
      aggregateVersion: 1,
      requestId: request.id,
      now,
      payload: { offer_id: offerId, intent_id: intentId, branch_id: branchId },
    });
    return branchAnswer(tx, deps, offerId, now, 201);
  };
  return runCommand(deps, reply, receipt, act, finishBranchOffer(deps));
}

/** The branch's own offer named by the path, read without a lock: NOT_FOUND for another's (T7, T10). */
async function ownOffer(
  tx: postgres.TransactionSql,
  branchId: string,
  offerId: string,
): Promise<{ readonly intent_id: string; readonly registration_id: string } | undefined> {
  const [row] = await tx<{ intent_id: string; registration_id: string }[]>`
    SELECT intent_id, registration_id FROM app.offer WHERE id = ${offerId} AND branch_id = ${branchId}
  `;
  return row;
}

/** A branch's versioned command: the key, the policy and the offer its own, as a revision and a withdrawal share them. */
function branchCommand(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: "reviseOffer" | "withdrawOffer",
  act: (
    tx: postgres.TransactionSql,
    who: Asked,
    owned: { intent_id: string; registration_id: string },
  ) => Promise<Outcome>,
): Promise<FastifyReply> {
  const { branch_id: branchId, offer_id: offerId } = request.params as { branch_id: string; offer_id: string };
  const may = async (tx: postgres.TransactionSql, hold: boolean) => {
    const who = await mayAnswer(deps, tx, request, branchId, hold);
    if ("refusal" in who) return who;
    const owned = await ownOffer(tx, branchId, offerId);
    return owned === undefined ? NOT_FOUND : { who, owned };
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    return deps.sql
      .begin((tx) => may(tx, false))
      .then((found) =>
        "refusal" in found
          ? problem(reply, found.refusal, found.facts)
          : problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" }),
      );
  }
  const receipt = {
    callerId: callerId(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const found = await may(tx, false);
      return "refusal" in found ? found : undefined;
    },
  };
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const found = await may(tx, true);
      if ("refusal" in found) return found;
      return act(tx, found.who, found.owned);
    },
    finishBranchOffer(deps),
  );
}

/** `If-Match` against the offer's version: missing INVALID_REQUEST, stale VERSION_CONFLICT. */
function versionRefused(request: FastifyRequest, version: number): Refused | undefined {
  const expected = ifMatch(request.headers["if-match"]);
  if (expected === undefined) return invalid("If-Match");
  return expected === version ? undefined : { refusal: "VERSION_CONFLICT", facts: { current_version: version } };
}

/**
 * Revises or reconfirms the branch's offer (reviseOffer; M06), with a key and `If-Match` (T54): a new
 * version restating every term against the request's current revision (T26), its catalog snapshot read
 * again (T72), which the buyer accepts afresh before reserving (T27). After the policy, T24's locks: the
 * request `FOR SHARE`, the offer `FOR NO KEY UPDATE`, the registration's variant, the registration and its
 * stock line `FOR SHARE`, the uploads; the policy again, with the clock after them (T1); `If-Match`. Then,
 * in order: an offer withdrawn or declined, a request no longer open, a branch the predicate no longer
 * admits, or a registration among neither the lead's matches nor its alternatives: STATE_CONFLICT, for a
 * reason not told; an older revision OFFER_STALE; the terms; the stock; the photos (those already on the
 * offer may stay). The new version's label says which of the two the registration is now, so an offer a
 * revision moved from one to the other is reconfirmed as it now stands (FQ83). An expired offer may be
 * revised while its lead is open, with a new validity. Then `offer.revised`, ids only (T46).
 */
export async function reviseOffer(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, offer_id: offerId } = request.params as { branch_id: string; offer_id: string };
  const body = request.body as Terms;
  return branchCommand(deps, request, reply, "reviseOffer", async (tx, policy, owned) => {
    await tx`SELECT 1 FROM app.intent WHERE id = ${owned.intent_id} FOR SHARE`;
    await tx`SELECT 1 FROM app.offer WHERE id = ${offerId} FOR NO KEY UPDATE`;
    const registration = await lockRegistration(tx, branchId, owned.registration_id);
    if (registration === undefined) throw new Error("offers: an offer's registration went missing");
    const free = registration === "moved" ? 0 : await lockFree(tx, branchId, registration);
    await lockUploads(tx, policy.branch.merchant_id, body.photo_upload_ids);
    // The policy again after the locks, at the clock read after them (T1, T54).
    const who = await mayAnswer(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    const { now } = who;
    const [offer] = await offerRows(tx, tx`o.id = ${offerId}`, now);
    if (offer === undefined) return NOT_FOUND;
    const versionRefusal = versionRefused(request, offer.version);
    if (versionRefusal) return versionRefusal;
    if (offer.stored !== "sent") return CONFLICT;
    const current = await answerable(tx, branchId, owned.intent_id);
    if (current === undefined) return CONFLICT;
    const { row, zones } = current;
    if (stateAt(row, now) !== "active") return CONFLICT;
    const { exact, alternatives } = await leadMatches(tx, branchId, row, zones);
    const alternative = !exact.includes(owned.registration_id);
    if (alternative && !alternatives.includes(owned.registration_id)) return CONFLICT;
    if (registration === "moved") return CONFLICT;
    if (body.intent_revision < row.revision) return { refusal: "OFFER_STALE" };
    if (body.intent_revision > row.revision) return invalid("intent_revision");
    const termsRefusal = termsRefused(body, row, now);
    if (termsRefusal) return termsRefusal;
    const stockRefusal = stockRefused(registration, await freeAt(tx, branchId, registration, free, now), body.quantity);
    if (stockRefusal) return stockRefusal;
    const photoRefusal = await photosRefused(tx, who, offerId, body.photo_upload_ids ?? []);
    if (photoRefusal) return photoRefusal;
    const catalogVersion = await publishedNumber(tx, registration.variant_id);
    if (catalogVersion === undefined) throw new Error("offers: a matched registration without a published version");

    const version = offer.version + 1;
    await tx`
      UPDATE app.offer SET version = ${version}, updated_at = ${pgInstant(now.epochMicroseconds)} WHERE id = ${offerId}
    `;
    await writeVersion(tx, {
      offerId,
      number: version,
      row,
      registrationId: owned.registration_id,
      registration,
      alternative,
      catalogVersion,
      body,
      sentBy: who.person.userId,
      now,
    });
    await outbox(tx, {
      type: "offer.revised",
      aggregateType: "offer",
      aggregateId: offerId,
      aggregateVersion: version,
      requestId: request.id,
      now,
      payload: { offer_id: offerId, intent_id: owned.intent_id, branch_id: branchId, version },
    });
    return branchAnswer(tx, deps, offerId, now, 201);
  });
}

/**
 * Withdraws the branch's offer (withdrawOffer; M06), with a key and `If-Match` (T54): the offer locked
 * `FOR NO KEY UPDATE`, the policy again with the clock after it (T1), `If-Match`; one withdrawn or
 * declined already answers STATE_CONFLICT, and a reserved one too, while its reservation holds or once it
 * was handed over: the reservation decides (FQ45), until the buyer opens the request again for another unit
 * (spec §4), when the sale stands on its own and the offer is its shop's again. Withdrawn for good, its buyer
 * reads it so (spec §5), and `offer.withdrawn`, ids only (T46).
 */
export async function withdrawOffer(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, offer_id: offerId } = request.params as { branch_id: string; offer_id: string };
  return branchCommand(deps, request, reply, "withdrawOffer", async (tx, _who, owned) => {
    const [locked] = await tx<{ version: number; state: string }[]>`
      SELECT version, state FROM app.offer WHERE id = ${offerId} FOR NO KEY UPDATE
    `;
    if (locked === undefined) return NOT_FOUND;
    const who = await mayAnswer(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    const { now } = who;
    const versionRefusal = versionRefused(request, locked.version);
    if (versionRefusal) return versionRefusal;
    if (locked.state !== "sent") return CONFLICT;
    const at = pgInstant(now.epochMicroseconds);
    // A reservation of it held now decides (FQ45: a shop never ends a buyer's reservation), and one handed
    // over keeps it until the request is open again; a reservation is made under this offer's lock, so one
    // committed before this lock is seen here.
    if ((await branchReads(tx, offerId, now)) === "reserved") return CONFLICT;
    await tx`
      UPDATE app.offer SET state = 'withdrawn', withdrawn_at = ${at}, updated_at = ${at} WHERE id = ${offerId}
    `;
    await outbox(tx, {
      type: "offer.withdrawn",
      aggregateType: "offer",
      aggregateId: offerId,
      aggregateVersion: locked.version,
      requestId: request.id,
      now,
      payload: { offer_id: offerId, intent_id: owned.intent_id, branch_id: branchId },
    });
    return branchAnswer(tx, deps, offerId, now, 201);
  });
}

// ---- A branch's reads.

/**
 * The branch's own offer (getBranchOffer; M06): its state for the branch now, its photos by id alone
 * (T71), never whether the buyer sees it (T8). Another branch's, NOT_FOUND (T7, T10).
 */
export async function getBranchOffer(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, offer_id: offerId } = request.params as { branch_id: string; offer_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayAnswer(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    const [row] = await offerRows(tx, tx`o.id = ${offerId} AND o.branch_id = ${branchId}`, who.now);
    if (row === undefined) return NOT_FOUND;
    return { offer: await branchOfferOf(tx, row, deps, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "lead", "BranchOffer", answer.offer);
}

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** Newest sent first, then by id (code points). */
function bySent(a: OfferRow, b: OfferRow): number {
  const [x, y] = [BigInt(a.sent_us), BigInt(b.sent_us)];
  if (x !== y) return x > y ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * The branch's offers (listBranchOffers; Espace Pro's Offres): each in its state for the branch now, the
 * newest sent first, then id; `state` keeps one. The cursor is the last offer shown, among the branch's
 * own, read at its place now; one naming none of them starts again from the top, the same whatever it
 * names (T7).
 */
export async function listBranchOffers(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as { state?: BranchState; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayAnswer(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    if (query.cursor !== undefined && !ID.test(query.cursor)) return { invalid: "cursor" };
    const rows = (await offerRows(tx, tx`o.branch_id = ${branchId}`, who.now)).sort(bySent);
    // Where the terms leave each, asked only of those on an open request (the others are ended).
    const standing = await standings(
      tx,
      rows.filter((row) => requestOpen(row, who.now)),
    );
    const after = rows.find((row) => row.id === query.cursor);
    const listed = rows
      .map((row) => ({ row, state: branchState(row, who.now, standing.get(row.id)) }))
      .filter((one) => query.state === undefined || one.state === query.state)
      .filter((one) => after === undefined || bySent(one.row, after) > 0);
    const shown = listed.slice(0, limit);
    const last = listed.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map((one) => branchSummaryOf(one.row, one.state, deps)),
        ...(last === undefined ? {} : { next_cursor: last.row.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "lead", "BranchOfferPage", answer.page);
}

// ---- The buyer's reads and decline.

/**
 * The policy on a request's offers (`intent.own`): its buyer alone; anyone else NOT_FOUND, as for a missing
 * request (T7), a guest UNAUTHENTICATED either way.
 */
async function mayAtRequest(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  buyerId: string | undefined,
): Promise<{ readonly now: ServerNow } | Refused> {
  if (buyerId === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  }
  const who = await allowed(deps, tx, request, { action: "intent.own", buyerId }, false);
  return "refusal" in who ? who : { now: who.now };
}

/** One offer as its buyer reads it now, or undefined when it's above the budget now (T8). */
async function buyerRead(
  tx: postgres.TransactionSql,
  deps: Deps,
  offerId: string,
  now: ServerNow,
): Promise<Record<string, unknown> | undefined> {
  const [row] = await offerRows(tx, tx`o.id = ${offerId}`, now, { budget: true });
  if (row === undefined || !withinBudget(row)) return undefined;
  const answering = buyerAsks(row, now) && (await stillAnswering(tx, [row])).has(row.id);
  const photos = (await photosOf(tx, [row])).get(row.id) ?? [];
  const previous = comparablePrevious(row, (await previousVersions(tx, [row])).get(row.id));
  const details = (await detailsSentWith(tx, [row])).get(row.id);
  return buyerOfferOf(row, buyerState(row, now, answering), photos, previous, details, deps, now);
}

/**
 * One offer (getOffer; B09), for its request's buyer alone: its state now, its photos through URLs signed
 * after the transaction (T14), the version before. One above the budget now, and anyone else's, NOT_FOUND
 * exactly as a missing one (T7, T8).
 */
export async function getOffer(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { offer_id: offerId } = request.params as { offer_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const [owner] = await tx<{ user_id: string }[]>`
      SELECT i.user_id FROM app.offer o JOIN app.intent i ON i.id = o.intent_id WHERE o.id = ${offerId}
    `;
    const who = await mayAtRequest(deps, tx, request, owner?.user_id);
    if ("refusal" in who) return who;
    const offer = await buyerRead(tx, deps, offerId, who.now);
    return offer === undefined ? NOT_FOUND : { offer, now: who.now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  await signPrivatePhotos(deps, photoList(answer.offer["photos"]), answer.now);
  return send(reply, 200, "self", "BuyerOffer", answer.offer);
}

/**
 * Declines an offer (declineOffer; B09), for its request's buyer, with a key and `If-Match` the version read
 * (T54). Before the key, as on a replay: the policy, then an offer above the budget now NOT_FOUND exactly as
 * a missing one (T7, T8), so neither a missing key, a reused one nor a replay tells it apart. Then the
 * request `FOR SHARE`, so the budget compared is the one committed, the offer `FOR NO KEY UPDATE`, the clock;
 * the budget again (T8); `If-Match`; one the buyer reads withdrawn, declined, suspended or reserved
 * STATE_CONFLICT, and so one sold that its shop still reads as sold: only an offer whose request was opened
 * again can be declined after its sale, so that would tell the shop its buyer came back (T65). Declined for
 * good, readable to both (T27), and `offer.declined`, ids only (T46).
 */
export async function declineOffer(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { offer_id: offerId } = request.params as { offer_id: string };
  const may = async (tx: postgres.TransactionSql) => {
    const [owner] = await tx<{ user_id: string; intent_id: string; within: boolean }[]>`
      SELECT i.user_id, i.id AS intent_id, ov.total_xof <= i.max_total_xof AS within
      FROM app.offer o
      JOIN app.offer_version ov ON ov.offer_id = o.id AND ov.version = o.version
      JOIN app.intent i ON i.id = o.intent_id
      WHERE o.id = ${offerId}
    `;
    const who = await mayAtRequest(deps, tx, request, owner?.user_id);
    if ("refusal" in who) return who;
    return owner === undefined || !owner.within ? NOT_FOUND : { intentId: owner.intent_id };
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const found = await deps.sql.begin(may);
    if ("refusal" in found) return problem(reply, found.refusal, found.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "declineOffer",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const found = await may(tx);
      return "refusal" in found ? found : undefined;
    },
  };
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const found = await may(tx);
      if ("refusal" in found) return found;
      await tx`SELECT 1 FROM app.intent WHERE id = ${found.intentId} FOR SHARE`;
      await tx`SELECT 1 FROM app.offer WHERE id = ${offerId} FOR NO KEY UPDATE`;
      const now = await deps.clock.sample(tx);
      const before = await buyerRead(tx, deps, offerId, now);
      if (before === undefined) return NOT_FOUND;
      const versionRefusal = versionRefused(request, before["version"] as number);
      if (versionRefusal) return versionRefusal;
      if (!["active", "to_reconfirm", "expired"].includes(before["state"] as string)) return CONFLICT;
      if ((await branchReads(tx, offerId, now)) === "reserved") return CONFLICT;
      const at = pgInstant(now.epochMicroseconds);
      await tx`UPDATE app.offer SET state = 'declined', declined_at = ${at}, updated_at = ${at} WHERE id = ${offerId}`;
      const [declined] = await offerRows(tx, tx`o.id = ${offerId}`, now);
      if (declined === undefined) throw new Error("offers: an offer went missing in its own transaction");
      await outbox(tx, {
        type: "offer.declined",
        aggregateType: "offer",
        aggregateId: offerId,
        aggregateVersion: declined.version,
        requestId: request.id,
        now,
        payload: { offer_id: offerId, intent_id: declined.intent_id, branch_id: declined.branch_id },
      });
      const value = await buyerRead(tx, deps, offerId, now);
      if (value === undefined) throw new Error("offers: a declined offer left the buyer's reach");
      return { ok: { status: 201, audience: "self", schema: "BuyerOffer", value, now } };
    },
    finishBuyerOffer(deps),
  );
}

type Sort = "received" | "total" | "recent";

/** The order a comparison is read in (FQ61; T28), then by id (code points). */
function sortedBy(sort: Sort): (a: Listed, b: Listed) => number {
  const byId = (a: Listed, b: Listed) => (a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0);
  return (a, b) => {
    if (sort === "total" && a.row.total_xof !== b.row.total_xof) return a.row.total_xof - b.row.total_xof;
    if (sort === "received") {
      const [x, y] = [BigInt(a.row.created_us), BigInt(b.row.created_us)];
      if (x !== y) return x < y ? -1 : 1;
    }
    if (sort === "recent") {
      const [x, y] = [BigInt(a.row.sent_us), BigInt(b.row.sent_us)];
      if (x !== y) return x > y ? -1 : 1;
    }
    return byId(a, b);
  };
}

/**
 * The request's private offers (listIntentMatches; B09), for its buyer alone (FQ51; T66): every offer on it
 * within the budget now (T8), each checked again at this read and in its state now (T27), every card the
 * same fields in the same order (T73); in receipt order by default (FQ61), by comparable total, lowest
 * first, or by the latest send, newest first, then id (T28); `state` keeps one. The cursor is the last card
 * shown, read at its place now; one naming none of the request's offers starts again from the top, the
 * same whatever it names (T7). The photos are signed after the transaction (T14). Anyone else NOT_FOUND.
 */
export async function listIntentMatches(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const query = request.query as { sort?: Sort; state?: BuyerState; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const order = sortedBy(query.sort ?? "received");
  const answer = await deps.sql.begin(async (tx) => {
    const [owner] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.intent WHERE id = ${intentId}`;
    const who = await mayAtRequest(deps, tx, request, owner?.user_id);
    if ("refusal" in who) return who;
    if (query.cursor !== undefined && !ID.test(query.cursor)) return { invalid: "cursor" };
    const every = (await buyerOffersOn(tx, intentId, who.now)).sort(order);
    const after = every.find((one) => one.row.id === query.cursor);
    const listed = every
      .filter((one) => query.state === undefined || one.state === query.state)
      .filter((one) => after === undefined || order(one, after) > 0);
    const shown = listed.slice(0, limit);
    const last = listed.length > limit ? shown.at(-1) : undefined;
    const rows = shown.map((one) => one.row);
    const photos = await photosOf(tx, rows);
    const previous = await previousVersions(tx, rows);
    const details = await detailsSentWith(tx, rows);
    return {
      now: who.now,
      page: {
        items: shown.map((one) =>
          buyerOfferOf(
            one.row,
            one.state,
            photos.get(one.row.id) ?? [],
            comparablePrevious(one.row, previous.get(one.row.id)),
            details.get(one.row.id),
            deps,
            who.now,
          ),
        ),
        ...(last === undefined ? {} : { next_cursor: last.row.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  await signPrivatePhotos(
    deps,
    answer.page.items.flatMap((item) => photoList(item["photos"])),
    answer.now,
  );
  return send(reply, 200, "self", "IntentMatchPage", answer.page);
}
