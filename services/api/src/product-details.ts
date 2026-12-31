// A shop's own details on a product, as the database keeps them (ADR-092; T9, T14, T54, T72; M07, B09, B11;
// docs/plans/stage-6-shop-details.md): a note, a recording, or both, on the branch's registration of it. And what a
// branch says of itself on its page, its presentation, kept the same way (ADR-099; db/migrations/0113). Each change is a
// new set with an id of its own (`app.product_details`, db/migrations/0108), so an offer keeps the one it was sent with
// and a report names what was read. Here: how each reader's answer says them, the reads that find them, and their save.
// Who may hear a recording, or report a set, is ./authz/shop-details.ts's; the four operations of their own are in
// ./shop-details.ts, and Studio's in ./studio-moderation.ts.
//
// None of it reaches an index, a prompt or a transcript (T63, T68), and none grants a branch anything (T65).

import type postgres from "postgres";
import { holdsLink, tidyNote } from "@monbro/domain/text";
import type { ErrorFacts } from "./answers.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

// ---- As each reader's answer says them.

/** The contract's `seconds`: a recording's length in whole seconds, from 1 to 30, as people count it. */
export const secondsOf = (ms: number): number => Math.min(30, Math.max(1, Math.round(ms / 1000)));

/** What a set says. */
interface Said {
  readonly id: string;
  readonly note: string | null;
  readonly sound_ms: number | null;
}

/** The contract's ShopDetails, for buyers and on offers: never the recording's own id (T14). */
const shopDetails = (row: Said): Record<string, unknown> => ({
  id: row.id,
  ...(row.note === null ? {} : { note: row.note }),
  ...(row.sound_ms === null ? {} : { voice: { seconds: secondsOf(row.sound_ms) } }),
});

/** A product's set now, or a branch's presentation, as the branch has it: hidden or not. */
export interface OwnDetails extends Said {
  /** The registration's id, or the branch's. */
  readonly on_id: string;
  readonly upload_id: string | null;
  readonly saved_us: string;
  readonly hidden_us: string | null;
}

const instant = (us: string) => contractInstant(fromMicros(us) ?? 0n);

/** The contract's BranchProductDetails, for the branch's staff: with the recording's id, which the page sends back. */
export const branchDetails = (row: OwnDetails): Record<string, unknown> => ({
  id: row.id,
  ...(row.note === null ? {} : { note: row.note }),
  ...(row.upload_id === null || row.sound_ms === null
    ? {}
    : { voice: { recording_id: row.upload_id, seconds: secondsOf(row.sound_ms) } }),
  saved_at: instant(row.saved_us),
  ...(row.hidden_us === null ? {} : { taken_off_at: instant(row.hidden_us) }),
});

// ---- Finding them.

/** What a set is on: a product the branch registered, or the branch itself, for its presentation. */
export type On = "registration_id" | "branch_id";

/** The set each of these registrations, or branches, has now, by its id: taken off by Studio or not. */
export async function ownDetails(tx: Tx, on: On, ids: readonly string[]): Promise<Map<string, OwnDetails>> {
  if (ids.length === 0) return new Map();
  const rows = await tx<OwnDetails[]>`
    SELECT d.id, d.${tx(on)} AS on_id, d.note, d.upload_id, u.sound_ms,
           (EXTRACT(EPOCH FROM d.saved_at) * 1000000)::int8::text AS saved_us,
           (EXTRACT(EPOCH FROM d.hidden_at) * 1000000)::int8::text AS hidden_us
    FROM app.product_details d LEFT JOIN app.upload u ON u.id = d.upload_id
    WHERE d.${tx(on)} = ANY(${[...ids]}) AND d.ended_at IS NULL
  `;
  return new Map(rows.map((row) => [row.on_id, row] as const));
}

/** What the branch says of itself to buyers, never one Studio took off (B31, W03). */
export async function presentationOf(tx: Tx, branchId: string): Promise<Record<string, unknown> | undefined> {
  const own = (await ownDetails(tx, "branch_id", [branchId])).get(branchId);
  return own === undefined || own.hidden_us !== null ? undefined : shopDetails(own);
}

/**
 * What the shops behind these prices of the day say of the pack, by the price's id (compareDailyPrices; B11): their
 * details now, never ones Studio took off. The caller says which prices count (./authz/prices.ts).
 */
export async function detailsBeside(
  tx: Tx,
  priceIds: readonly string[],
): Promise<Map<string, Record<string, unknown>>> {
  if (priceIds.length === 0) return new Map();
  const rows = await tx<(Said & { price_id: string })[]>`
    SELECT q.id AS price_id, d.id, d.note, u.sound_ms
    FROM app.retail_quote q
    JOIN app.branch_product p ON p.branch_id = q.branch_id AND p.variant_id = q.variant_id AND p.condition = 'new'
                             AND p.state = 'active'
    JOIN app.product_details d ON d.registration_id = p.id AND d.ended_at IS NULL AND d.hidden_at IS NULL
    LEFT JOIN app.upload u ON u.id = d.upload_id
    WHERE q.id = ANY(${[...priceIds]})
  `;
  return new Map(rows.map((row) => [row.price_id, shopDetails(row)] as const));
}

/** What each offer's current version was sent with, by offer id: never details Studio took off since. */
export async function detailsSentWith(
  tx: Tx,
  offers: readonly { readonly id: string; readonly version: number }[],
): Promise<Map<string, Record<string, unknown>>> {
  if (offers.length === 0) return new Map();
  const rows = await tx<(Said & { offer_id: string })[]>`
    SELECT ov.offer_id, d.id, d.note, u.sound_ms
    FROM ROWS FROM (pg_catalog.unnest(${offers.map((offer) => offer.id)}::text[]),
                   pg_catalog.unnest(${offers.map((offer) => offer.version)}::int4[]))
      AS asked (offer_id, version)
    JOIN app.offer_version ov ON ov.offer_id = asked.offer_id AND ov.version = asked.version
    JOIN app.product_details d ON d.id = ov.details_id AND d.hidden_at IS NULL
    LEFT JOIN app.upload u ON u.id = d.upload_id
  `;
  return new Map(rows.map((row) => [row.offer_id, shopDetails(row)] as const));
}

/**
 * The set a version sent now takes with it (T72): the product's, unless Studio took it off; null for none. The caller
 * holds the registration, which every change of its details takes whole.
 */
export async function detailsToSend(tx: Tx, registrationId: string): Promise<string | null> {
  const [row] = await tx<{ id: string }[]>`
    SELECT id FROM app.product_details
    WHERE registration_id = ${registrationId} AND ended_at IS NULL AND hidden_at IS NULL
  `;
  return row?.id ?? null;
}

/** An answer kept by a receipt, whole but for details Studio took off since it was given. */
export async function withoutHiddenDetails(deps: Pick<Deps, "sql">, answer: Record<string, unknown>): Promise<void> {
  const id = (answer["details"] as { id?: unknown } | undefined)?.id;
  if (typeof id !== "string") return;
  const shown = await deps.sql.begin(async (tx) => {
    const [row] = await tx`SELECT 1 FROM app.product_details WHERE id = ${id} AND hidden_at IS NULL`;
    return row !== undefined;
  });
  if (!shown) delete answer["details"];
}

// ---- Saving them (saveBranchProduct; updateBranch for a presentation).

/** What the save sends (the contract's BranchProductDetailsSave): the whole of them. */
export interface DetailsSave {
  readonly note?: string;
  readonly recording_id?: string;
  /** A product's alone, never a presentation's (ADR-104). */
  readonly photo_upload_ids?: readonly string[];
}

/** The most a note holds, in characters as the contract and the database count them. */
const NOTE_MAX = 300;

/** The details a save asks for, its note as others will read it. */
export interface Asked {
  readonly note: string | null;
  readonly uploadId: string | null;
}

/** What `save` asks for; or null when its note can't be kept: nothing to read in it, too long, a link or an address. */
export function askedDetails(save: DetailsSave): Asked | null {
  const uploadId = save.recording_id ?? null;
  if (save.note === undefined) return { note: null, uploadId };
  const note = tidyNote(save.note);
  return note === "" || Array.from(note).length > NOTE_MAX || holdsLink(note) ? null : { note, uploadId };
}

type Judged =
  { readonly change: boolean } | { readonly refusal: "NOT_FOUND" | "MEDIA_NOT_READY"; readonly facts: ErrorFacts };

/**
 * Whether `asked` changes what the product or the branch has (`before`), or why its recording can't be saved: one that's
 * neither theirs, still shown, nor the caller's own for this branch, never saved before, NOT_FOUND, the same for each
 * (T7); one the worker hasn't passed, MEDIA_NOT_READY; both naming `param`. The same as before changes nothing, taken off
 * or not. Read under the registration's lock, or the branch's, and the upload's (`lockUploads`).
 */
export async function judgeDetails(
  tx: Tx,
  asked: Asked,
  before: OwnDetails | undefined,
  by: { readonly personId: string; readonly branchId: string },
  param: "details.recording_id" | "presentation.recording_id",
): Promise<Judged> {
  if (asked.note === (before?.note ?? null) && asked.uploadId === (before?.upload_id ?? null)) return { change: false };
  if (asked.uploadId === null || (asked.uploadId === before?.upload_id && before.hidden_us === null)) {
    return { change: true };
  }
  const [upload] = await tx<{ ready: boolean }[]>`
    SELECT u.status = 'ready' AS ready FROM app.upload u
    WHERE u.id = ${asked.uploadId} AND u.purpose = 'product_voice' AND u.branch_id = ${by.branchId}
      AND u.uploader_id = ${by.personId} AND u.status <> 'discarded'
      AND NOT EXISTS (SELECT 1 FROM app.product_details d WHERE d.upload_id = u.id)
  `;
  if (upload === undefined) return { refusal: "NOT_FOUND", facts: { param } };
  return upload.ready ? { change: true } : { refusal: "MEDIA_NOT_READY", facts: { param } };
}

/** Ends what the product or the branch had, and gives it what's asked, if anything is: a new set. */
export async function changeDetails(
  tx: Tx,
  on: On,
  id: string,
  asked: Asked,
  by: { readonly personId: string; readonly now: ServerNow },
): Promise<void> {
  const at = pgInstant(by.now.epochMicroseconds);
  await tx`
    UPDATE app.product_details SET ended_at = GREATEST(${at}::timestamptz, saved_at)
    WHERE ${tx(on)} = ${id} AND ended_at IS NULL
  `;
  if (asked.note === null && asked.uploadId === null) return;
  await tx`
    INSERT INTO app.product_details (id, ${tx(on)}, note, upload_id, saved_by, saved_at)
    VALUES (${newId("pdt")}, ${id}, ${asked.note}, ${asked.uploadId}, ${by.personId}, ${at})
  `;
}
