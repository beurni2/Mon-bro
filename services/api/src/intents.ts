// Trouve-moi ça's requests, slice 3's first part (the contract's previewIntent, createIntent, getIntent,
// listMyIntents, updateIntent, renewIntent and closeIntent; B07, B08; spec §4, §28; ai §7.2, §7.3;
// cat §8.1; FQ25, FQ48, FQ66, FQ69, FQ74; ADR-042, ADR-045, ADR-051; T1, T6, T7, T8, T14, T17, T24, T26,
// T46, T54, T64, T65, T73; docs/plans/stage-2-requests.md).
//
// A request names a published catalog entry at the version the buyer saw (T64), with requirements on
// its category schema's attributes, or says a product the catalog doesn't know in the buyer's own words,
// for a category's shops (ADR-094; ./intent-terms.ts); the condition and quantity, the private budget for it (T8), what the
// buyer wrote (FQ66), photos, and the zones it reaches: Mes zones open when it was published (a later
// change to Mes zones touches none, T17) and the zones added then or since. It's its buyer's alone
// (`decide`'s `intent.own`): no shop reads it here; slice 3's second part reads it as a lead, through
// the predicate at every read.
//
// Publishing, a material edit, an added zone and a renewal ask the eligibility predicate
// (./authz/eligibility.ts, its one caller). With no branch admitted, NO_ELIGIBLE_BRANCH, and nothing is
// written (ai §7.2). Otherwise each branch it admits gets one dispatch row and one `intent.dispatched`
// event per routing, with ids alone (T46): a record of who was told, never a grant (ADR-045). A
// publication opens the first routing and a fulfilled request opened again the next; an edit or a
// renewal tells only a branch the routing hasn't told (the contract's "newly eligible"), so no branch
// hears of one open request twice. The budget goes into no event or row but the request's and its
// buyer's own receipts, and no answer but its buyer's.
//
// The predicate's answer is counted: previewIntent, and a publication or an edit that changes the
// product or the words, the category, the requirements, the condition or the zones (each tells whether any
// branch is admitted),
// share the account's `intent_preview` limit, taken before the command's transaction (./read-limits.ts).
//
// Expiry is seven days from the server's clock after the locks (FQ25; T1), read at every read: an
// active request at or past it reads `expired`, which is never stored.
//
// An account sends ten requests in twenty-four hours and keeps ten open at a time (FQ173): `roomFor` counts
// them under the account's lock, for a publication and for a renewal that opens a request again.
//
// Locks (T24, ADR-042): the receipt; the geography's and the switches' locks shared (the predicate reads
// both, so a zone closed or a switch turned off is either seen or waited for); the account, for those two;
// the request FOR NO KEY UPDATE; the buyer's uploads; then the clock. The catalog's published versions are read without a lock
// (ADR-051): one never changes once published, and an archive committed meanwhile is read by the
// predicate. The policy is asked first holding nothing, so no one else's call takes the request's lock.

import { randomInt } from "node:crypto";
import { MOST_ZONES } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import { eligibleBranches, type Demand } from "./authz/eligibility.ts";
import {
  canonicalJson,
  idempotencyKey,
  ifMatch,
  lockGeography,
  lockSwitches,
  outbox,
  receiptKept,
  requestHash,
  runCommand,
  type Finish,
  type Outcome,
  type Refusing,
} from "./command.ts";
import { contentOf, imageField, packJson, versionNumbered, type Kind, type VersionJson } from "./catalog-entries.ts";
import { valueDisplay } from "./catalog-entry-rules.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { ownAccount } from "./me.ts";
import { photoList, signPrivatePhotos } from "./photos.ts";
import { completeGuidance, lockGuidanceFor } from "./intent-guidance.ts";
import {
  askedIn,
  askedOf,
  categoryIn,
  namedProduct,
  reachOf,
  widerFor,
  wordsOf,
  type Asked,
  type AskedInput,
  type Condition,
  type Kept,
  type Named,
  type ProductInput,
  type Reach,
  type RequirementInput,
} from "./intent-terms.ts";
import { listedDearer } from "./listed-products.ts";
import { allowed, type Refused } from "./pro.ts";
import { secondsLeft, takeRead } from "./read-limits.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { newsOf } from "./news.ts";
import { buyerOffersOn, leftBehind, offersReceived } from "./offer-states.ts";
import { reservedUntilUs, stateAt, type IntentState, type StateFacts } from "./request-state.ts";
import { lockMyUploads } from "./uploads.ts";

/** A request's life from its publication or renewal (FQ25: seven days). */
export const INTENT_LIFE_US = 7n * 86_400_000_000n;
/** The most zones a request may add to Mes zones (the contract's `extra_zone_ids`), all edits together. */
export const ADDED_ZONES_MAX = MOST_ZONES;

/** A reference's letters and digits: none a person could misread (no 0, O, 1 or I). */
const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Draws before giving up on a free reference: 32^8 of them, so a second draw is already rare. */
export const REFERENCE_DRAWS = 8;

/** A fresh short reference, `RCH7-K4TX` (FQ48): a label only, unique among requests. */
export function drawReference(): string {
  const pick = () => REFERENCE_ALPHABET.charAt(randomInt(REFERENCE_ALPHABET.length));
  const half = () => Array.from({ length: 4 }, pick).join("");
  return `${half()}-${half()}`;
}

type Warranty = "required" | "preferred" | "not_needed";

/** The terms a draft, a publication and a preview share (the contract's termFields). */
interface Draft extends AskedInput {
  readonly category_id?: string;
  readonly condition: Condition;
  readonly quantity: number;
  readonly extra_zone_ids?: readonly string[];
}

interface CreateBody extends Draft {
  readonly max_total_xof: number;
  readonly description: string;
  readonly accepts_alternatives: boolean;
  readonly warranty: Warranty;
  readonly photo_upload_ids?: readonly string[];
  readonly guidance_id?: string;
}

interface ChangeBody {
  readonly product?: ProductInput;
  readonly wanted?: string;
  readonly category_id?: string;
  readonly requirements?: readonly RequirementInput[];
  readonly condition?: Condition;
  readonly quantity?: number;
  readonly extra_zone_ids?: readonly string[];
  readonly max_total_xof?: number;
  readonly description?: string;
  readonly accepts_alternatives?: boolean;
  readonly warranty?: Warranty;
  readonly photo_upload_ids?: readonly string[];
}

// ---- The terms checked.

/** The requirements as the contract sends them back in, from what a revision kept. */
const givenOf = (kept: readonly Kept[]): RequirementInput[] =>
  kept.map((requirement): RequirementInput => {
    const common = { key: requirement.key, importance: requirement.importance, source: requirement.source };
    if (requirement.type === "number") return { type: "number", ...common, value: requirement.value };
    return requirement.type === "choice"
      ? { type: "choice", ...common, value: requirement.value }
      : { type: "boolean", ...common, value: requirement.value };
  });

/**
 * Two kept lists ask the same, whatever their order: where a requirement came from (`source`) is how it
 * was given, not a term, so a change of it alone makes no revision (T26).
 */
const sameRequirements = (a: readonly Kept[], b: readonly Kept[]): boolean => {
  const key = (list: readonly Kept[]) =>
    canonicalJson(
      [...list]
        .map((requirement) => ({ ...requirement, source: undefined }))
        .sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0)),
    );
  return key(a) === key(b);
};

/** Which of `ids` are open zones now: active, in an active locality (spec §2). */
async function openOf(tx: postgres.TransactionSql, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await tx<{ id: string }[]>`
    SELECT z.id FROM app.zone z JOIN app.locality l ON l.id = z.locality_id
    WHERE z.id = ANY (${[...ids]}::text[]) AND z.active AND l.active
  `;
  return new Set(rows.map((row) => row.id));
}

/** A product and the buyer's words at once: one or the other. */
const WANTED: Refused = { refusal: "INVALID_REQUEST", facts: { param: "wanted" } };

const NOT_ACTIVE: Refused = { refusal: "ZONE_NOT_ACTIVE", facts: { param: "extra_zone_ids" } };

/**
 * A draft's terms checked, with the category it may reach (./intent-terms.ts), and the zones it reaches: the buyer's open
 * Mes zones, then the zones it adds.
 */
interface Checked {
  readonly asked: Asked;
  readonly category: string | null;
  readonly mine: string[];
  readonly added: string[];
}

/**
 * The terms a preview and a publication share, checked in this order: the product or the buyer's words, the
 * requirements, the category, then the zones (an added zone not open now ZONE_NOT_ACTIVE, the contract's). Mes zones count only
 * while open, as the predicate reads them; an added zone that's already one of them adds nothing.
 */
async function checkedTerms(tx: postgres.TransactionSql, userId: string, terms: Draft): Promise<Checked | Refused> {
  const asked = await askedIn(tx, terms);
  if ("refusal" in asked) return asked;
  const category = await categoryIn(tx, asked, terms.category_id);
  if (category !== null && typeof category !== "string") return category;
  const extras = [...(terms.extra_zone_ids ?? [])];
  if ((await openOf(tx, extras)).size !== extras.length) return NOT_ACTIVE;
  const chosen = await tx<{ zone_id: string }[]>`SELECT zone_id FROM app.buyer_zone WHERE user_id = ${userId}`;
  const open = await openOf(
    tx,
    chosen.map((row) => row.zone_id),
  );
  const mine = [...open].sort();
  return { asked, category, mine, added: extras.filter((zone) => !open.has(zone)).sort() };
}

// ---- Photos.

const PHOTOS: Refused = { refusal: "NOT_FOUND", facts: { param: "photo_upload_ids" } };
const NOT_READY: Refused = { refusal: "MEDIA_NOT_READY", facts: { param: "photo_upload_ids" } };

/**
 * Whether `ids` may be attached to a request of the caller's: each the caller's own upload by the
 * authorization module (`decide`'s `upload.own`, T6), made for a request (`request_photo`), never
 * attached to a request before (one taken off stays with its request) and not discarded (FQ40), else
 * NOT_FOUND (T7); each ready, else MEDIA_NOT_READY. Read after the uploads' lock (`lockMyUploads`), in a
 * statement of its own, so it sees an attachment committed while this waited.
 */
async function photosRefused(
  tx: postgres.TransactionSql,
  who: { readonly person: Person; readonly now: ServerNow },
  ids: readonly string[],
): Promise<Refused | undefined> {
  if (ids.length === 0) return undefined;
  const rows = await tx<
    { merchant_id: string | null; uploader_id: string; purpose: string; status: string; attached: boolean }[]
  >`
    SELECT u.merchant_id, u.uploader_id, u.purpose, u.status,
           EXISTS (SELECT 1 FROM app.intent_photo p WHERE p.upload_id = u.id) AS attached
    FROM app.upload u WHERE u.id = ANY (${[...ids]})
  `;
  const attachable = rows.filter(
    (row) =>
      decide(
        who.person,
        { action: "upload.own", uploaderId: row.merchant_id === null ? row.uploader_id : "", purpose: row.purpose },
        who.now,
      ).allowed &&
      row.purpose === "request_photo" &&
      row.status !== "discarded" &&
      !row.attached,
  );
  if (attachable.length !== ids.length) return PHOTOS;
  return attachable.some((row) => row.status !== "ready") ? NOT_READY : undefined;
}

/** The photos the request shows now, in order. */
export async function currentPhotos(tx: postgres.TransactionSql, intentId: string): Promise<string[]> {
  const rows = await tx<{ upload_id: string }[]>`
    SELECT upload_id FROM app.intent_photo
    WHERE intent_id = ${intentId} AND detached_at IS NULL
    ORDER BY position, upload_id
  `;
  return rows.map((row) => row.upload_id);
}

/**
 * Makes `ids` the request's photos, in order: one it shows stays (moved if need be), one left out is
 * detached and kept (never attached again), a new one attached. `photosRefused` checked the new ones.
 */
async function writePhotos(
  tx: postgres.TransactionSql,
  intentId: string,
  current: readonly string[],
  ids: readonly string[],
  now: ServerNow,
): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  const gone = current.filter((id) => !ids.includes(id));
  if (gone.length > 0) {
    await tx`
      UPDATE app.intent_photo SET detached_at = ${at}
      WHERE intent_id = ${intentId} AND upload_id = ANY (${gone}) AND detached_at IS NULL
    `;
  }
  for (const [position, id] of ids.entries()) {
    if (current.includes(id)) {
      await tx`
        UPDATE app.intent_photo SET position = ${position}
        WHERE intent_id = ${intentId} AND upload_id = ${id} AND position <> ${position}
      `;
    } else {
      await tx`
        INSERT INTO app.intent_photo (intent_id, upload_id, position, attached_at)
        VALUES (${intentId}, ${id}, ${position}, ${at})
      `;
    }
  }
}

// ---- Dispatch.

/**
 * Records that each of `branches` was told of the request in this routing, once (ADR-045), with one
 * `intent.dispatched` event each, ids alone (T46). A branch already told in this routing isn't told
 * again. Answers how many were told now.
 */
export async function dispatch(
  tx: postgres.TransactionSql,
  to: {
    readonly intentId: string;
    readonly routing: number;
    readonly revision: number;
    readonly version: number;
    readonly branches: readonly string[];
    readonly requestId: string;
    readonly now: ServerNow;
  },
): Promise<number> {
  if (to.branches.length === 0) return 0;
  const told = await tx<{ branch_id: string }[]>`
    INSERT INTO app.intent_dispatch (intent_id, routing, branch_id, revision, dispatched_at)
    SELECT ${to.intentId}, ${to.routing}, b.id, ${to.revision}, ${pgInstant(to.now.epochMicroseconds)}
    FROM pg_catalog.unnest(${[...to.branches]}::text[]) AS b (id)
    ON CONFLICT DO NOTHING
    RETURNING branch_id
  `;
  const ids = told.map((row) => row.branch_id).sort();
  for (const branchId of ids) {
    await outbox(tx, {
      type: "intent.dispatched",
      aggregateType: "intent",
      aggregateId: to.intentId,
      aggregateVersion: to.version,
      requestId: to.requestId,
      now: to.now,
      payload: { intent_id: to.intentId, branch_id: branchId, routing: to.routing, revision: to.revision },
    });
  }
  return ids.length;
}

// ---- Reading.

export interface IntentRow extends StateFacts {
  readonly id: string;
  readonly user_id: string;
  readonly reference: string;
  readonly revision: number;
  readonly routing: number;
  readonly max_total_xof: number;
  readonly description: string;
  readonly version: number;
  readonly created_us: string;
  readonly updated_us: string;
  /** The catalog entry it names and its version; none for a request in its buyer's own words (`wanted`). */
  readonly entry_id: string | null;
  readonly entry_version: number | null;
  readonly kind: Kind | null;
  readonly archived: boolean;
  readonly product: VersionJson | null;
  readonly wanted: string | null;
  /** The category whose shops it reaches (ADR-094), when no shop had its product as it was sent. */
  readonly category_id: string | null;
  readonly category_name: string | null;
  /** Shops listed the product as it was sent, every one above the budget: all its shops read of that (T8). */
  readonly wants_cheaper: boolean;
  readonly requirements: Kept[];
  readonly condition: Condition;
  readonly quantity: number;
  readonly warranty: Warranty;
  readonly accepts_alternatives: boolean;
}

/**
 * Whether the entry `e` left the catalog, so that no branch can become eligible for a request naming it: archived,
 * unless Studio merged it into a variant still published, which its requests go on with (./authz/eligibility.ts).
 */
const goneFromCatalog = (tx: postgres.TransactionSql) => tx`(e.archived_at IS NOT NULL AND NOT EXISTS (
  SELECT FROM app.variant m JOIN app.catalog_entry kept ON kept.id = app.variant_now(m.id)
  WHERE m.id = e.id AND m.merged_into IS NOT NULL AND kept.archived_at IS NULL))`;

/**
 * The requests `rest` selects (a fragment after `WHERE`, on the request `i`), each with its current
 * revision's terms, or with revision `at`'s (a number) when given: a branch whose lead ended reads the
 * revision its offer answered (./leads.ts).
 */
export function intentRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>, at?: number) {
  return tx<IntentRow[]>`
    SELECT i.id, i.user_id, i.reference, i.state, i.revision, i.routing, i.max_total_xof::int4 AS max_total_xof,
           i.description, i.version,
           (EXTRACT(EPOCH FROM i.expires_at) * 1000000)::int8::text AS expires_us,
           ${reservedUntilUs(tx)} AS reserved_until_us,
           (EXTRACT(EPOCH FROM i.created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM i.updated_at) * 1000000)::int8::text AS updated_us,
           r.entry_id, r.entry_version, e.kind, ${goneFromCatalog(tx)} AS archived, v.version AS product,
           r.wanted, r.category_id, reached.name AS category_name, r.wants_cheaper, r.requirements, r.condition, r.quantity, r.warranty, r.accepts_alternatives
    FROM app.intent i
    JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = ${at === undefined ? tx`i.revision` : at}
    LEFT JOIN app.catalog_entry e ON e.id = r.entry_id
    LEFT JOIN LATERAL (${versionNumbered(tx, tx`r.entry_id`, tx`r.entry_version`)}) v ON true
    LEFT JOIN app.category reached ON reached.id = r.category_id
    WHERE ${rest}
  `;
}

/** A revision to write: what it asks, whom it reaches, and what its buyer would pay as it's written. */
interface Revision {
  readonly intentId: string;
  readonly revision: number;
  readonly asked: Asked;
  readonly condition: Condition;
  readonly zoneIds: readonly string[];
  readonly categoryId: string | null;
  readonly quantity: number;
  readonly maxTotalXof: number;
  readonly warranty: Warranty;
  readonly alternatives: boolean;
  /** What the revision before said of the prices listed, when this one asks for the same thing. */
  readonly said?: boolean;
  readonly now: ServerNow;
}

/**
 * Writes a revision (T26), with what its shops will read of the prices listed for it (`listedDearer`): said once, of the
 * prices and the budget as the product, its requirements, the condition or the quantity are first asked for. A revision
 * that asks for the same says the same: no change of the budget or of a price is told to a shop (T8).
 */
async function writeRevision(tx: postgres.TransactionSql, one: Revision): Promise<void> {
  const { named, wanted, requirements } = one.asked;
  await tx`
    INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, wanted, category_id, wants_cheaper,
                                     requirements, condition, quantity, warranty, accepts_alternatives, created_at)
    VALUES (${one.intentId}, ${one.revision}, ${named?.entryId ?? null}, ${named?.version.number ?? null}, ${wanted},
            ${one.categoryId}, ${one.said ?? (await listedDearer(tx, one, one.now))},
            ${tx.json(requirements.map((requirement) => ({ ...requirement })))}, ${one.condition}, ${one.quantity},
            ${one.warranty}, ${one.alternatives}, ${pgInstant(one.now.epochMicroseconds)})
  `;
}

/** The zones a request reaches, Mes zones first, then those added, each by name. */
async function zonesOf(
  tx: postgres.TransactionSql,
  intentId: string,
): Promise<{ id: string; name: string; source: "mes_zones" | "added" }[]> {
  return tx<{ id: string; name: string; source: "mes_zones" | "added" }[]>`
    SELECT z.id, z.name, iz.source
    FROM app.intent_zone iz JOIN app.zone z ON z.id = iz.zone_id
    WHERE iz.intent_id = ${intentId}
    ORDER BY iz.source = 'added', z.name COLLATE app.fr, z.id
  `;
}

/** The entry a request names, as its revision snapshotted it; null for one in its buyer's own words. */
export function namedIn(row: IntentRow): Named | null {
  const { entry_id: entryId, kind, product } = row;
  return entryId === null || kind === null || product === null ? null : { entryId, kind, version: product };
}

/** What a request asks for, as its revision keeps it. */
const askedIs = (row: IntentRow): Asked => {
  const named = namedIn(row);
  return named === null
    ? { named, wanted: row.wanted ?? "", requirements: [] }
    : { named, wanted: null, requirements: row.requirements };
};

/** A request's current terms as the predicate reads them (T65), its category's shops among them when it reaches some. */
export const demandOf = (row: IntentRow, zoneIds: readonly string[], open: boolean): Demand => ({
  entryId: row.entry_id,
  categoryId: row.category_id,
  requirements: row.requirements,
  condition: row.condition,
  zoneIds,
  open,
});

/** What a list calls a request, with its product's picture: the catalog's title, or the buyer's own words. */
export function headingOf(row: IntentRow, deps: Pick<Deps, "storage">): Record<string, unknown> {
  return row.product === null
    ? { title: row.wanted }
    : { title: contentOf(row.product).title, ...imageField(row.product, deps.storage) };
}

/** The category whose shops a request reaches (the contract's `category`), when it's through one. */
export const categoryOf = (row: IntentRow): Record<string, unknown> =>
  row.category_id === null ? {} : { category: { id: row.category_id, name: row.category_name } };

/**
 * The contract's IntentProduct: the version the revision names, its image as shown now, archived or not; or the buyer's
 * words, of kind `wanted`, which name no entry.
 */
export function productOf(row: IntentRow, deps: Pick<Deps, "storage">): Record<string, unknown> {
  if (row.product === null) return { kind: "wanted", title: row.wanted, archived: false };
  const content = contentOf(row.product);
  return {
    kind: row.kind,
    entry_id: row.entry_id,
    version: row.entry_version,
    title: content.title,
    ...(content.brand === undefined ? {} : { brand: content.brand }),
    ...(content.model === undefined ? {} : { model: content.model }),
    ...(content.grade === undefined ? {} : { grade: content.grade }),
    ...(content.pack === undefined ? {} : { pack: packJson(content.pack) }),
    ...imageField(row.product, deps.storage),
    archived: row.archived,
  };
}

/** The contract's Requirement: each kept requirement with its label and value as the version's schema shows them. */
export function requirementsOf(row: IntentRow): Record<string, unknown>[] {
  return row.requirements.map((requirement) => {
    const attribute = row.product?.schema.find((each) => each.key === requirement.key);
    if (attribute === undefined) throw new Error("intents: a kept requirement outside its version's schema");
    return {
      type: requirement.type,
      key: requirement.key,
      label: attribute.label,
      display: valueDisplay(attribute, requirement),
      importance: requirement.importance,
      source: requirement.source,
      value: requirement.value,
      ...(requirement.type === "number" ? { comparison: requirement.comparison } : {}),
    };
  });
}

/**
 * The contract's Intent, for its buyer: with the budget (T8), the photos by id (their URLs are signed
 * after the transaction, `signPrivatePhotos`), how many branches the predicate admits now, and how many
 * offers the buyer can list (./offer-states.ts `offersReceived`).
 */
async function intentOf(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "storage">,
  intentId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const [row] = await intentRows(tx, tx`i.id = ${intentId}`);
  if (row === undefined) throw new Error("intents: a request went missing in its own transaction");
  const zones = await zonesOf(tx, intentId);
  const photos = await currentPhotos(tx, intentId);
  const expires = fromMicros(row.expires_us) ?? 0n;
  const state = stateAt(row, now);
  const eligible = await eligibleBranches(
    tx,
    demandOf(
      row,
      zones.map((zone) => zone.id),
      state === "active",
    ),
  );
  return {
    id: row.id,
    reference: row.reference,
    state,
    revision: row.revision,
    product: productOf(row, deps),
    ...categoryOf(row),
    requirements: requirementsOf(row),
    condition: row.condition,
    quantity: row.quantity,
    max_total_xof: row.max_total_xof,
    zones: zones.map((zone) => ({ id: zone.id, name: zone.name })),
    description: row.description,
    accepts_alternatives: row.accepts_alternatives,
    warranty: row.warranty,
    photos: photos.map((id) => ({ id })),
    eligible_branches: eligible.length,
    offers_received: (await offersReceived(tx, [intentId])).get(intentId) ?? 0,
    version: row.version,
    expires_at: contractInstant(expires),
    created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
    updated_at: contractInstant(fromMicros(row.updated_us) ?? 0n),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** `runCommand`'s finish for an answer holding an Intent, itself or at `field`: its photos' URLs signed. */
function finishIntent(deps: Deps, field?: "intent"): Finish {
  return async (answer) => {
    const out = structuredClone(answer) as Record<string, unknown>;
    const holder = field === undefined ? out : out[field];
    if (holder !== null && typeof holder === "object" && !Array.isArray(holder)) {
      await signPrivatePhotos(deps, photoList((holder as Record<string, unknown>)["photos"]));
    }
    return out;
  };
}

function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

/** The request's buyer, read without a lock, and the policy on it (`intent.own`); NOT_FOUND for none (T7). */
async function mayAtIntent(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  intentId: string,
): Promise<Refusing> {
  const [row] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.intent WHERE id = ${intentId}`;
  if (row === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : { refusal: "NOT_FOUND" };
  }
  const who = await allowed(deps, tx, request, { action: "intent.own", buyerId: row.user_id }, false);
  return "refusal" in who ? who : undefined;
}

/** A request locked (T24's request place, ADR-042), as a command reads it. */
export interface Locked extends StateFacts {
  readonly user_id: string;
  readonly version: number;
  readonly revision: number;
  readonly routing: number;
}

export async function lockIntent(tx: postgres.TransactionSql, intentId: string): Promise<Locked | undefined> {
  const [row] = await tx<Locked[]>`
    SELECT i.user_id, i.state, i.version, i.revision, i.routing,
           (EXTRACT(EPOCH FROM i.expires_at) * 1000000)::int8::text AS expires_us,
           ${reservedUntilUs(tx)} AS reserved_until_us
    FROM app.intent i WHERE i.id = ${intentId} FOR NO KEY UPDATE
  `;
  return row;
}

/**
 * Locks the request a reservation was made for, or null when it has none: only one made at an offer does (ADR-072),
 * and nothing else of a request moves with the others.
 */
export async function lockIntentOf(tx: postgres.TransactionSql, intentId: string | null): Promise<Locked | null> {
  if (intentId === null) return null;
  const intent = await lockIntent(tx, intentId);
  if (intent === undefined) throw new Error("intents: a reservation's request went missing");
  return intent;
}

/**
 * The account's turn at the predicate's answer for a command (./read-limits.ts, `intent_preview`): a
 * publication, and an edit that changes the product, the requirements, the condition or the zones, each
 * tell whether any branch is admitted for terms the caller chose (NO_ELIGIBLE_BRANCH, the answer's
 * `eligible_branches`), so they share previewIntent's limit, or the limit would count nothing. Taken in
 * a short transaction of its own, before the command's, which locks only the limit's row; a key whose
 * receipt has committed passes untouched, so a replay is never limited (the read-limits header's rule).
 */
async function predicateTurn(
  deps: Deps,
  userId: string,
  receipt?: { readonly callerId: string; readonly operationId: string; readonly key: string },
): Promise<Refusing> {
  return deps.sql.begin(async (tx) => {
    if (receipt !== undefined && (await receiptKept(tx, receipt))) return undefined;
    const read = await takeRead(deps, tx, userId, "intent_preview");
    return "refusal" in read ? read : undefined;
  });
}

/**
 * How many requests an account sends in twenty-four hours, and keeps open at a time (FQ173: ten and ten, the
 * founder's rule of 1 January 2027).
 */
const MOST_IN_A_DAY = 10;
const MOST_OPEN = 10;
const DAY_US = 86_400_000_000n;

/**
 * Locks the account after the shared locks and before any other row (T24, ADR-042), so two commands of its requests
 * at once are counted one after the other.
 */
const lockBuyer = (tx: postgres.TransactionSql, userId: string) => tx`
  SELECT 1 FROM app.app_user WHERE id = ${userId} FOR NO KEY UPDATE`;

/**
 * Whether the account, locked, has room for one more open request at `now`, and for one more sent when it's a
 * publication (`sending`): every request counts from its publication, whatever became of it, and an open one while
 * shops may answer it or while it's reserved, since it opens again when its reservation ends. The day is said first,
 * with its wait: closing a request can't be undone, and wouldn't help yet.
 */
async function roomFor(
  tx: postgres.TransactionSql,
  userId: string,
  now: ServerNow,
  sending: boolean,
): Promise<Refusing> {
  const at = pgInstant(now.epochMicroseconds);
  const since = pgInstant(now.epochMicroseconds - DAY_US);
  const [row] = await tx<{ open: number; tenth_us: string | null }[]>`
    SELECT (SELECT pg_catalog.count(*)::int4 FROM app.intent i
            WHERE i.user_id = ${userId}
              AND app.intent_state(i.state, i.expires_at, i.reserved_until, ${at}) IN ('active', 'reserved')) AS open,
           (SELECT (EXTRACT(EPOCH FROM i.created_at) * 1000000)::int8::text FROM app.intent i
            WHERE i.user_id = ${userId} AND i.created_at > ${since}
            ORDER BY i.created_at DESC OFFSET ${MOST_IN_A_DAY - 1} LIMIT 1) AS tenth_us`;
  const tenth = fromMicros(row?.tenth_us);
  if (sending && tenth !== null) {
    const wait = secondsLeft(tenth + DAY_US, now.epochMicroseconds, Number(DAY_US / 1000n));
    return { refusal: "INTENT_LIMIT", facts: { retry_after_seconds: wait } };
  }
  return (row?.open ?? 0) >= MOST_OPEN ? { refusal: "INTENT_LIMIT" } : undefined;
}

/** Whether an edit asks the predicate for new terms: a product or words, a category, requirements, a condition or zones. */
const asksPredicate = (body: ChangeBody): boolean =>
  body.product !== undefined ||
  body.wanted !== undefined ||
  body.category_id !== undefined ||
  body.requirements !== undefined ||
  body.condition !== undefined ||
  (body.extra_zone_ids !== undefined && body.extra_zone_ids.length > 0);

// ---- The operations.

/**
 * How many branches the predicate admits for a draft's terms now (previewIntent; B07 / Vérifie ta
 * recherche; ai §7.3; T65, T73): a count, naming none; nothing kept or sent. The account's turn at the
 * `intent_preview` read limit first, in a short transaction of its own, before anything it asks is
 * looked up (./read-limits.ts); then the terms checked as a publication checks them, and the count.
 */
export async function previewIntent(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as Draft;
  const turn = await deps.sql.begin(async (tx) => {
    const own = await ownAccount(deps, tx, request);
    if ("refusal" in own) return own;
    const read = await takeRead(deps, tx, own.userId, "intent_preview");
    return "refusal" in read ? read : { userId: own.userId };
  });
  if ("refusal" in turn) return problem(reply, turn.refusal, "facts" in turn ? turn.facts : undefined);
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const terms = await checkedTerms(tx, turn.userId, body);
    if ("refusal" in terms) return terms;
    const wish = { asked: terms.asked, condition: body.condition, zoneIds: [...terms.mine, ...terms.added] };
    // For a product, its own shops: what its category's would be is said apart, and never counted as theirs.
    const { branches } = await reachOf(tx, wish, terms.asked.named === null ? terms.category : null);
    return { count: branches.length, wider: branches.length === 0 ? await widerFor(tx, wish) : undefined, now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "IntentPreview", {
    eligible_branches: answer.count,
    ...(answer.wider === undefined ? {} : { category: answer.wider }),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}

/**
 * Publishes a request (createIntent; B07 / Publier ma recherche; spec §4; ai §7.3): the policy (an
 * account signed in to the app) and the account's turn at the predicate (`predicateTurn`; a key already
 * answered passes), holding nothing; then one command (T54): the receipt; the shared locks, the account's, the Trouve-moi
 * ça session it names if the policy allows it (`lockGuidanceFor`: `guidance.own`, ADR-061) and the photos'
 * (`lockMyUploads`); the clock and the policy again; the account's room (`roomFor`), INTENT_LIMIT without; a session that isn't the buyer's, NOT_FOUND naming
 * `guidance_id`; the terms (`checkedTerms`; with no zone at all, INVALID_REQUEST naming `extra_zone_ids`); the photos (`photosRefused`); then the predicate: with
 * no branch admitted, NO_ELIGIBLE_BRANCH and nothing written. Otherwise the request (a fresh reference, seven days by the
 * server's clock), its first revision, its zones and photos, a dispatch to each branch admitted,
 * `intent.published`, and the session completed if it's still open (`completeGuidance`; nothing is read
 * from it: the body states every term, T67). Text that looks like contact details isn't refused: the app
 * warns (T14).
 */
export async function createIntent(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as CreateBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const who = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "app.call" }, false));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const caller = callerId(request);
  const receipt = {
    callerId: caller,
    operationId: "createIntent",
    key,
    hash: requestHash(request.method, request.url, body),
    // The request is the caller's own: the same caller, signed in, replays it (`intent.own` once made).
    mayReplay: async (tx: postgres.TransactionSql, answer: string): Promise<Refusing> => {
      const made = (JSON.parse(answer) as { id?: unknown }).id;
      if (typeof made === "string") return mayAtIntent(deps, tx, request, made);
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : undefined;
    },
  };
  const before = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "app.call" }, false));
  if ("refusal" in before) return problem(reply, before.refusal, before.facts);
  const turn = await predicateTurn(deps, before.person.userId, receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  const photos = [...(body.photo_upload_ids ?? [])];
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      await lockGeography(tx, "shared");
      await lockSwitches(tx, "shared");
      await lockBuyer(tx, before.person.userId);
      const guidance = body.guidance_id === undefined ? undefined : await lockGuidanceFor(tx, body.guidance_id, before);
      await lockMyUploads(tx, caller, photos);
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      if ("refusal" in who) return who;
      if (guidance !== undefined && "refusal" in guidance) return guidance;
      const userId = who.person.userId;
      const full = await roomFor(tx, userId, who.now, true);
      if (full) return full;
      const terms = await checkedTerms(tx, userId, body);
      if ("refusal" in terms) return terms;
      const zoneIds = [...terms.mine, ...terms.added];
      if (zoneIds.length === 0) return { refusal: "INVALID_REQUEST", facts: { param: "extra_zone_ids" } };
      const refused = await photosRefused(tx, who, photos);
      if (refused) return refused;
      const wish = { asked: terms.asked, condition: body.condition, zoneIds };
      const { branches, categoryId } = await reachOf(tx, wish, terms.category);
      if (branches.length === 0) return { refusal: "NO_ELIGIBLE_BRANCH" };
      const now = who.now;
      const at = pgInstant(now.epochMicroseconds);
      const intentId = newId("int");
      let made = false;
      for (let draw = 0; draw < REFERENCE_DRAWS && !made; draw += 1) {
        const inserted = await tx`
          INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description,
                                  version, expires_at, created_at, updated_at)
          VALUES (${intentId}, ${userId}, ${drawReference()}, 'active', 1, 1, ${body.max_total_xof},
                  ${body.description}, 1, ${pgInstant(now.epochMicroseconds + INTENT_LIFE_US)}, ${at}, ${at})
          ON CONFLICT (reference) DO NOTHING
          RETURNING 1
        `;
        made = inserted.length > 0;
      }
      if (!made) throw new Error("intents: no free reference after every draw");
      await writeRevision(tx, {
        intentId,
        revision: 1,
        ...wish,
        categoryId,
        quantity: body.quantity,
        maxTotalXof: body.max_total_xof,
        warranty: body.warranty,
        alternatives: body.accepts_alternatives,
        now,
      });
      const sources = zoneIds.map((zone) => (terms.mine.includes(zone) ? "mes_zones" : "added"));
      await tx`
        INSERT INTO app.intent_zone (intent_id, zone_id, source, added_at)
        SELECT ${intentId}, z.id, z.source, ${at}
        FROM ROWS FROM (pg_catalog.unnest(${zoneIds}::text[]), pg_catalog.unnest(${sources}::text[])) AS z (id, source)
      `;
      await writePhotos(tx, intentId, [], photos, now);
      await outbox(tx, {
        type: "intent.published",
        aggregateType: "intent",
        aggregateId: intentId,
        aggregateVersion: 1,
        requestId: request.id,
        now,
        payload: { intent_id: intentId, revision: 1, routing: 1 },
      });
      await dispatch(tx, {
        intentId,
        routing: 1,
        revision: 1,
        version: 1,
        branches,
        requestId: request.id,
        now,
      });
      if (guidance !== undefined) await completeGuidance(tx, guidance, intentId, now);
      const value = await intentOf(tx, deps, intentId, now);
      return { ok: { status: 201, audience: "self", schema: "Intent", value, now } };
    },
    finishIntent(deps),
  );
}

/** One request, for its buyer (getIntent; B08): another's, or a missing one, NOT_FOUND (T7). */
export async function getIntent(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const refused = await mayAtIntent(deps, tx, request, intentId);
    if (refused) return refused;
    const now = await deps.clock.sample(tx);
    return { intent: await intentOf(tx, deps, intentId, now), now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  await signPrivatePhotos(deps, photoList(answer.intent["photos"]), answer.now);
  return send(reply, 200, "self", "Intent", answer.intent);
}

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/**
 * The buyer's own requests (listMyIntents; B08): active and reserved first, then by last change, then
 * id, each state as read now (T1: an active one past its expiry is expired, and filters as such). The
 * cursor is the last request's id, among the caller's own; its place is read again now.
 */
export async function listMyIntents(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const query = request.query as { state?: IntentState; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const userId = who.person.userId;
    const at = pgInstant(who.now.epochMicroseconds);
    // Whether a request is among the first: active (unexpired) or reserved.
    const now = tx`app.intent_state(i.state, i.expires_at, i.reserved_until, ${at})`;
    const first = tx`(${now} IN ('reserved', 'active'))`;
    const state = query.state ?? null;
    const filter = state === null ? tx`true` : tx`${now} = ${state}`;
    let after: { first: boolean; updatedUs: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ first: boolean; updated_us: string }[]>`
        SELECT ${first} AS first, (EXTRACT(EPOCH FROM i.updated_at) * 1000000)::int8::text AS updated_us
        FROM app.intent i WHERE i.id = ${query.cursor} AND i.user_id = ${userId}
      `;
      if (!from) return { invalid: "cursor" };
      after = { first: from.first, updatedUs: from.updated_us, id: query.cursor };
    }
    const rows = await intentRows(
      tx,
      tx`i.user_id = ${userId} AND ${filter}
         AND (${after === null}
              OR (${first}::int, (EXTRACT(EPOCH FROM i.updated_at) * 1000000)::int8, i.id COLLATE "C")
                 < (${after?.first === true ? 1 : 0}::int, ${after?.updatedUs ?? "0"}::int8, ${after?.id ?? ""}::text COLLATE "C"))
         ORDER BY ${first} DESC, i.updated_at DESC, i.id COLLATE "C" DESC
         LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    const ids = shown.map((row) => row.id);
    const received = await offersReceived(tx, ids);
    const news = await newsOf(tx, ids, who.now);
    return {
      page: {
        items: shown.map((row) => ({
          id: row.id,
          reference: row.reference,
          state: stateAt(row, who.now),
          ...headingOf(row, deps),
          quantity: row.quantity,
          offers_received: received.get(row.id) ?? 0,
          ...(news.has(row.id) ? { news: news.get(row.id) } : {}),
          expires_at: contractInstant(fromMicros(row.expires_us) ?? 0n),
          updated_at: contractInstant(fromMicros(row.updated_us) ?? 0n),
        })),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "self", "IntentPage", answer.page);
}

/** What a reserved, closed, fulfilled or removed request answers to an edit, and an expired one. */
function editRefused(state: IntentState): Refused | undefined {
  if (state === "expired") return { refusal: "INTENT_EXPIRED" };
  return state === "active" ? undefined : { refusal: "STATE_CONFLICT" };
}

/**
 * Edits a request (updateIntent; B08 / Modifier ma recherche; spec §4, §28), as one command with
 * `If-Match` (T54): the policy first, holding nothing, then, for an edit that asks the predicate
 * (`asksPredicate`), the account's turn at it (`predicateTurn`); the shared locks, the request, the
 * photos' uploads; the clock and the policy again; `If-Match` (missing INVALID_REQUEST, stale
 * VERSION_CONFLICT); an expired request INTENT_EXPIRED, any other not active STATE_CONFLICT.
 *
 * A material edit (the product or the buyer's words, the requirements, the condition, the quantity, the warranty,
 * whether alternatives are welcome or the category it reaches, when one differs from the current revision) makes a new
 * revision (T26); a
 * new product is checked as a publication's, and the requirements, given or kept, against the product's
 * schema. Zones are only added (one it reaches already adds nothing, whatever it is now; each other open,
 * else ZONE_NOT_ACTIVE; at most `ADDED_ZONES_MAX` added in all, else INVALID_REQUEST naming `extra_zone_ids`). A material edit or an
 * added zone asks the predicate for the new terms: none admitted, NO_ELIGIBLE_BRANCH and nothing
 * changed; otherwise each branch admitted that this routing hasn't told yet is told. The budget, the
 * description and the photos aren't material: they make no revision and no dispatch, and the budget
 * reaches no event (T8). A photo the caller can't attach answers NOT_FOUND exactly as a missing request
 * does, naming nothing (T7). A material edit names the offers the buyer can list after it (within the
 * budget then, T8) that now wait for their shop's reconfirmation (T26), and those it withdrew because the
 * new terms no longer take them from their registration (FQ69; ./offer-states.ts `stillAnswering`); an
 * edit that isn't material names none.
 */
export async function updateIntent(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const body = request.body as ChangeBody;
  const expected = ifMatch(request.headers["if-match"]);
  const photos = body.photo_upload_ids === undefined ? undefined : [...body.photo_upload_ids];
  if (expected !== undefined && asksPredicate(body)) {
    const refused = await deps.sql.begin((tx) => mayAtIntent(deps, tx, request, intentId));
    if (refused) return problem(reply, refused.refusal, refused.facts);
    const turn = await predicateTurn(deps, callerId(request));
    if (turn) return problem(reply, turn.refusal, turn.facts);
  }
  return runCommand(
    deps,
    reply,
    undefined,
    async (tx): Promise<Outcome> => {
      const refused = await mayAtIntent(deps, tx, request, intentId);
      if (refused) return refused;
      await lockGeography(tx, "shared");
      await lockSwitches(tx, "shared");
      const locked = await lockIntent(tx, intentId);
      if (locked === undefined) return { refusal: "NOT_FOUND" };
      await lockMyUploads(tx, locked.user_id, photos);
      const who = await allowed(deps, tx, request, { action: "intent.own", buyerId: locked.user_id }, false);
      if ("refusal" in who) return who;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected)
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      const now = who.now;
      const stateRefused = editRefused(stateAt(locked, now));
      if (stateRefused) return stateRefused;
      const [row] = await intentRows(tx, tx`i.id = ${intentId}`);
      if (row === undefined) return { refusal: "NOT_FOUND" };

      // What it asks for: the product or the buyer's words, with the requirements, checked again whenever one changes.
      const was = askedIs(row);
      const productChanged =
        body.product !== undefined &&
        (body.product.entry_id !== row.entry_id || body.product.version !== row.entry_version);
      let asked = was;
      if (body.wanted !== undefined) {
        const words = body.product === undefined ? wordsOf(body.wanted, body.requirements ?? []) : WANTED;
        if ("refusal" in words) return words;
        asked = words;
      } else if (productChanged || body.requirements !== undefined) {
        const named = productChanged ? await namedProduct(tx, body.product) : was.named;
        if (named === null) return { refusal: "INVALID_REQUEST", facts: { param: "requirements" } };
        if ("refusal" in named) return named;
        const checked = askedOf(named, body.requirements ?? givenOf(row.requirements));
        if ("refusal" in checked) return checked;
        asked = checked;
      }
      // Still for the same product, or still in the buyer's words: it keeps the category it reaches.
      const same = asked.named?.entryId === was.named?.entryId;
      const through = same ? (row.category_id ?? undefined) : undefined;
      const category =
        body.category_id === undefined && through !== undefined ? null : await categoryIn(tx, asked, body.category_id);
      if (category !== null && typeof category !== "string") return category;
      const condition = body.condition ?? row.condition;
      const quantity = body.quantity ?? row.quantity;
      const warranty = body.warranty ?? row.warranty;
      const alternatives = body.accepts_alternatives ?? row.accepts_alternatives;
      // Another thing asked for, which works out `wants_cheaper` again (T8); the same product's next version isn't one.
      const asksOther =
        !same ||
        asked.wanted !== was.wanted ||
        !sameRequirements(asked.requirements, row.requirements) ||
        condition !== row.condition ||
        quantity !== row.quantity;
      const edited =
        asksOther || productChanged || warranty !== row.warranty || alternatives !== row.accepts_alternatives;

      // The zones: only added; one the request reaches already is no change, whatever it is now.
      const extras = [...new Set(body.extra_zone_ids ?? [])];
      const zones = await zonesOf(tx, intentId);
      const reached = new Set(zones.map((zone) => zone.id));
      const added = extras.filter((zone) => !reached.has(zone)).sort();
      if ((await openOf(tx, added)).size !== added.length) return NOT_ACTIVE;
      if (zones.filter((zone) => zone.source === "added").length + added.length > ADDED_ZONES_MAX) {
        return { refusal: "INVALID_REQUEST", facts: { param: "extra_zone_ids" } };
      }

      // The photos: the list given replaces the one shown.
      const shown = await currentPhotos(tx, intentId);
      if (photos !== undefined) {
        const fresh = photos.filter((id) => !shown.includes(id));
        const photoRefusal = await photosRefused(tx, who, fresh);
        // On a request's own path, a photo the caller can't attach answers exactly as a missing request,
        // naming nothing (T7: the privacy matrix compares it with a guessed request id).
        if (photoRefusal?.refusal === "NOT_FOUND") return { refusal: "NOT_FOUND" };
        if (photoRefusal) return photoRefusal;
      }

      // The predicate, for an edit that changes who may answer. A category named while shops have the product changes
      // nothing (`reachOf`), so it makes no revision by itself.
      const wish = { asked, condition, zoneIds: [...reached, ...added] };
      let reach: Reach = { branches: [], categoryId: row.category_id };
      if (edited || (category !== null && category !== row.category_id) || added.length > 0) {
        reach = await reachOf(tx, wish, category, through);
        if (reach.branches.length === 0) return { refusal: "NO_ELIGIBLE_BRANCH" };
      }
      const material = edited || reach.categoryId !== row.category_id;

      // The offers' states before the edit, for the ones a material edit withdraws (FQ69).
      const before = material
        ? new Map((await buyerOffersOn(tx, intentId, now)).map((one) => [one.row.id, one.state] as const))
        : new Map<string, string>();

      const at = pgInstant(now.epochMicroseconds);
      const version = locked.version + 1;
      const revision = material ? locked.revision + 1 : locked.revision;
      await tx`
        UPDATE app.intent
        SET version = ${version}, revision = ${revision}, max_total_xof = ${body.max_total_xof ?? row.max_total_xof},
            description = ${body.description ?? row.description}, updated_at = ${at}
        WHERE id = ${intentId}
      `;
      if (material) {
        await writeRevision(tx, {
          intentId,
          revision,
          ...wish,
          categoryId: reach.categoryId,
          quantity,
          maxTotalXof: body.max_total_xof ?? row.max_total_xof,
          warranty,
          alternatives,
          ...(asksOther ? {} : { said: row.wants_cheaper }),
          now,
        });
        await outbox(tx, {
          type: "intent.revised",
          aggregateType: "intent",
          aggregateId: intentId,
          aggregateVersion: version,
          requestId: request.id,
          now,
          payload: { intent_id: intentId, revision },
        });
      }
      if (added.length > 0) {
        await tx`
          INSERT INTO app.intent_zone (intent_id, zone_id, source, added_at)
          SELECT ${intentId}, z.id, 'added', ${at} FROM pg_catalog.unnest(${added}::text[]) AS z (id)
        `;
      }
      if (photos !== undefined) await writePhotos(tx, intentId, shown, photos, now);
      await dispatch(tx, {
        intentId,
        routing: locked.routing,
        revision,
        version,
        branches: reach.branches,
        requestId: request.id,
        now,
      });
      // After it, within the budget now: those waiting for their shop, and those the buyer could see before
      // that it withdrew: left behind by its terms alone, never one its shop withdrew or paused meanwhile
      // (FQ69, FQ83).
      const after = material ? await buyerOffersOn(tx, intentId, now) : [];
      const offerIds = (state: "to_reconfirm" | "withdrawn") =>
        after
          .filter((one) =>
            state === "to_reconfirm"
              ? one.state === state
              : leftBehind(one) && before.has(one.row.id) && before.get(one.row.id) !== "withdrawn",
          )
          .map((one) => one.row.id)
          .sort();
      const value = {
        intent: await intentOf(tx, deps, intentId, now),
        material,
        reconfirm_offer_ids: offerIds("to_reconfirm"),
        withdrawn_offer_ids: offerIds("withdrawn"),
        server_time: contractInstant(now.epochMicroseconds),
      };
      return { ok: { status: 200, audience: "self", schema: "IntentRevision", value, now } };
    },
    finishIntent(deps, "intent"),
  );
}

/** The command path both a renewal and a close take: the receipt, the locks, the policy and `If-Match`. */
async function versionedCommand(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: "renewIntent" | "closeIntent",
  act: (tx: postgres.TransactionSql, locked: Locked, now: ServerNow) => Promise<Outcome>,
): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the request learns nothing from the header (T7).
    const refused = await deps.sql.begin((tx) => mayAtIntent(deps, tx, request, intentId));
    if (refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: (tx: postgres.TransactionSql) => mayAtIntent(deps, tx, request, intentId),
  };
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const refused = await mayAtIntent(deps, tx, request, intentId);
      if (refused) return refused;
      if (operationId === "renewIntent") {
        await lockGeography(tx, "shared");
        await lockSwitches(tx, "shared");
        const [own] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.intent WHERE id = ${intentId}`;
        if (own === undefined) return { refusal: "NOT_FOUND" };
        await lockBuyer(tx, own.user_id);
      }
      const locked = await lockIntent(tx, intentId);
      if (locked === undefined) return { refusal: "NOT_FOUND" };
      const who = await allowed(deps, tx, request, { action: "intent.own", buyerId: locked.user_id }, false);
      if ("refusal" in who) return who;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected)
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      return act(tx, locked, who.now);
    },
    finishIntent(deps),
  );
}

/**
 * Extends a request (renewIntent; B08 / Prolonger; spec §4; T1, T26, T46), with a key and `If-Match`:
 * seven days from the server's clock after the locks. Reserved (while its hold lasts), closed or removed:
 * STATE_CONFLICT; one whose hold has passed reads as unreserved, and is stored active again. One that isn't open
 * now needs room among the account's (`roomFor`), INTENT_LIMIT without. The
 * predicate again for the current terms: none admitted, NO_ELIGIBLE_BRANCH and nothing changed. An
 * active or expired request keeps its routing, and only a branch it hasn't told is told (the contract's
 * "newly eligible"), so renewing again tells no shop twice; a fulfilled one opens again, explicitly, as a
 * new revision of the same terms in a new routing, which tells each branch admitted now (each earlier
 * offer needs its shop's reconfirmation). Then `intent.renewed`.
 */
export async function renewIntent(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  return versionedCommand(deps, request, reply, "renewIntent", async (tx, locked, now) => {
    const state = stateAt(locked, now);
    if (!["active", "expired", "fulfilled"].includes(state)) return { refusal: "STATE_CONFLICT" };
    const full = state === "active" ? undefined : await roomFor(tx, locked.user_id, now, false);
    if (full) return full;
    const [row] = await intentRows(tx, tx`i.id = ${intentId}`);
    if (row === undefined) return { refusal: "NOT_FOUND" };
    const zones = await zonesOf(tx, intentId);
    const zoneIds = zones.map((zone) => zone.id);
    const branches = await eligibleBranches(tx, demandOf(row, zoneIds, true));
    if (branches.length === 0) return { refusal: "NO_ELIGIBLE_BRANCH" };
    const at = pgInstant(now.epochMicroseconds);
    const version = locked.version + 1;
    const reopened = locked.state === "fulfilled";
    const routing = reopened ? locked.routing + 1 : locked.routing;
    const revision = reopened ? locked.revision + 1 : locked.revision;
    await tx`
      UPDATE app.intent
      SET state = 'active', reserved_until = NULL, version = ${version}, revision = ${revision}, routing = ${routing},
          expires_at = ${pgInstant(now.epochMicroseconds + INTENT_LIFE_US)}, updated_at = ${at}
      WHERE id = ${intentId}
    `;
    if (reopened) {
      await writeRevision(tx, {
        intentId,
        revision,
        asked: askedIs(row),
        condition: row.condition,
        zoneIds,
        categoryId: row.category_id,
        quantity: row.quantity,
        maxTotalXof: row.max_total_xof,
        warranty: row.warranty,
        alternatives: row.accepts_alternatives,
        said: row.wants_cheaper,
        now,
      });
    }
    await outbox(tx, {
      type: "intent.renewed",
      aggregateType: "intent",
      aggregateId: intentId,
      aggregateVersion: version,
      requestId: request.id,
      now,
      payload: { intent_id: intentId, revision, routing },
    });
    await dispatch(tx, { intentId, routing, revision, version, branches, requestId: request.id, now });
    const value = await intentOf(tx, deps, intentId, now);
    return { ok: { status: 201, audience: "self", schema: "Intent", value, now } };
  });
}

/**
 * Closes a request (closeIntent; B08 / Clôturer; spec §4), with a key and `If-Match`: closed for good, no
 * new lead or offer; its leads end for their branches, who aren't told why (part 2 reads it), and
 * `intent.closed`. An active (expired or not) or fulfilled request closes; a reserved one answers
 * STATE_CONFLICT while its hold lasts (./reservations.ts), and a closed or removed one always (FQ74).
 */
export async function closeIntent(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  return versionedCommand(deps, request, reply, "closeIntent", async (tx, locked, now) => {
    if (!["active", "expired", "fulfilled"].includes(stateAt(locked, now))) return { refusal: "STATE_CONFLICT" };
    const version = locked.version + 1;
    await tx`
      UPDATE app.intent
      SET state = 'closed', reserved_until = NULL, version = ${version},
          updated_at = ${pgInstant(now.epochMicroseconds)}
      WHERE id = ${intentId}
    `;
    await outbox(tx, {
      type: "intent.closed",
      aggregateType: "intent",
      aggregateId: intentId,
      aggregateVersion: version,
      requestId: request.id,
      now,
      payload: { intent_id: intentId },
    });
    const value = await intentOf(tx, deps, intentId, now);
    return { ok: { status: 201, audience: "self", schema: "Intent", value, now } };
  });
}
