// Demandes: a branch's leads, slice 3's second part (the contract's listLeads, getLead and reportIntent;
// M05, M06; spec §4, §5, §18, §19; ai §7.2; cat §8.1 to §8.3, §12.2; FQ48, FQ69; ADR-045; T1, T6, T7, T8,
// T10, T14, T20, T46, T54, T65; docs/plans/stage-2-leads.md).
//
// A lead is a buyer's request as an eligible branch's staff read it. Every call asks the policy first
// (`decide`'s `branch.capability` for `answer_requests`: the branch's other staff FORBIDDEN, anyone else
// NOT_FOUND as for a missing branch), then the eligibility predicate (./authz/eligibility.ts, its one
// caller) at the server's clock (T1): a request it doesn't admit the branch to answers NOT_FOUND exactly as
// a missing one, whatever a dispatch said (ADR-045; T7, T65). The list is the full current set, paged,
// never a delta, so a copy kept offline is replaced at each refresh.
//
// What a lead carries is the `lead` audience's whitelist (./authz/projections.ts): never the budget, a
// buyer's name or phone (a request holds none), the request's other zones, or another branch's
// registrations (T8, T10). Its photos are signed after the transaction (T14), once the predicate admitted
// the branch, and kept in no receipt.
//
// A lead the predicate admits the branch to reads `open`, with the branch's matching registrations and,
// when the request welcomes them, its alternatives (FQ82). One sent to a category's shops (ADR-094) says so
// (`category`), and may read `open` with none: the branch sells the category, not the product yet. A branch that offered on a request keeps reading
// it once the predicate no longer admits it, whatever ended it (FQ69): `ended`, at the revision its latest
// offer answered and the request's expiry that offer saw, with no matches, its own offers, and no
// description or photos, which the buyer may have changed since for other shops (T65). While a request is
// reserved (./request-state.ts), no branch is admitted to it: one that offered reads it `ended`, as after a
// close or an expiry, and the others no longer find it, so no branch learns of a reservation elsewhere
// (T10); once it's cancelled or lapses, it reads as before, as after a renewal. `paused` is never answered.
//
// A command that can admit a branch to open requests tells it of them (`dispatchNewlyAdmitted`, in that
// command, after its writes): a registration made, resumed, available again or moved by a merge; Studio
// permitting a merchant to answer requests; a merge or a new published version changing what a request's
// product reads as. Once per routing, ids only (T46), the predicate deciding who. It takes no request's
// lock: each dispatch row's foreign key takes the request's key-share lock, which a request command's
// FOR NO KEY UPDATE doesn't block, so T24's order is unchanged. A feature switch, a zone or locality
// opened, or a suspension lifted tells no one before Stage 5's sweep; such a branch reads the request as
// received at its revision's time (docs/plans/stage-2-leads.md section 2).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { admits, admittedIntents, eligibleBranches, requestMatches, type AdmittedIntent } from "./authz/eligibility.ts";
import { idempotencyKey, outbox, receiptKept, requestHash, runCommand, type Outcome } from "./command.ts";
import { variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import {
  categoryOf,
  currentPhotos,
  demandOf,
  dispatch,
  headingOf,
  intentRows,
  productOf,
  requirementsOf,
  type IntentRow,
} from "./intents.ts";
import {
  alternativesOf,
  branchState,
  offerRows,
  requestOpen,
  standings,
  type BranchState,
  type OfferRow,
} from "./offer-states.ts";
import { photoList, signPrivatePhotos } from "./photos.ts";
import { allowed, type Refused } from "./pro.ts";
import { takeRead } from "./read-limits.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Reason = "prohibited" | "contact_details" | "abusive" | "spam" | "other" | "not_relevant";

/** The asking branch as a lead names it (the contract's BranchRef): its zone is the one the lead reaches it in. */
export interface BranchRef {
  readonly id: string;
  readonly merchant_id: string;
  readonly name: string;
  readonly zone: { readonly id: string; readonly name: string };
}

/** The caller the policy let through at the branch, at the clock sampled after their grants. */
export interface Asked {
  readonly person: Person;
  readonly now: ServerNow;
  readonly branch: BranchRef;
}

/** A branch as answers name it (the contract's BranchRef), with its own zone; none when it isn't there. */
export async function branchRef(tx: postgres.TransactionSql, branchId: string): Promise<BranchRef | undefined> {
  const [row] = await tx<{ merchant_id: string; name: string; zone_id: string; zone_name: string }[]>`
    SELECT b.merchant_id, b.name, z.id AS zone_id, z.name AS zone_name
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
    WHERE b.id = ${branchId}
  `;
  return row === undefined
    ? undefined
    : { id: branchId, merchant_id: row.merchant_id, name: row.name, zone: { id: row.zone_id, name: row.zone_name } };
}

/**
 * The policy on the branch's leads (`answer_requests`; spec §18; T20): the branch's other staff
 * FORBIDDEN; anyone else, and anyone at a branch that isn't there, NOT_FOUND (T7), a guest UNAUTHENTICATED
 * either way. `hold` keeps the caller's grants held to the end of a command (./pro.ts `caller`).
 */
export async function mayAnswer(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  hold: boolean,
): Promise<Asked | Refused> {
  const branch = await branchRef(tx, branchId);
  if (branch === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, hold);
    return "refusal" in who ? who : { refusal: "NOT_FOUND" };
  }
  const who = await allowed(
    deps,
    tx,
    request,
    {
      action: "branch.capability",
      branch: { id: branchId, merchantId: branch.merchant_id },
      capability: "answer_requests",
    },
    hold,
  );
  return "refusal" in who ? who : { ...who, branch };
}

/**
 * The predicate on one request for a branch the policy let through (`who`): the request it admits the
 * branch to, held `FOR SHARE` once admitted, with the clock read again and the predicate asked again
 * (T1), so no edit or close commits between that and the reads after it, and what the branch reads is
 * the revision it was admitted to (T65); undefined for one it doesn't admit the branch to, as for none.
 * Only an admitted branch ever waits for the lock, behind a request command's `FOR NO KEY UPDATE`, so a
 * refused one learns nothing from a wait (T7); a dispatch's key-share lock doesn't conflict. In a read the
 * request's lock is the only one held, so no one holding this waits on it.
 */
async function pinAdmitted(
  deps: Deps,
  tx: postgres.TransactionSql,
  who: Asked,
  branchId: string,
  intentId: string,
): Promise<(AdmittedIntent & { readonly now: ServerNow }) | undefined> {
  const [admitted] = await admittedIntents(tx, branchId, pgInstant(who.now.epochMicroseconds), [intentId]);
  if (admitted === undefined) return undefined;
  await tx`SELECT 1 FROM app.intent WHERE id = ${intentId} FOR SHARE`;
  const now = await deps.clock.sample(tx);
  const [held] = await admittedIntents(tx, branchId, pgInstant(now.epochMicroseconds), [intentId]);
  return held === undefined ? undefined : { ...held, now };
}

/** The policy, then the predicate on one request, unpinned: NOT_FOUND for one it doesn't admit the branch to. */
async function mayRead(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  intentId: string,
  hold: boolean,
): Promise<(Asked & { readonly admitted: AdmittedIntent }) | Refused> {
  const who = await mayAnswer(deps, tx, request, branchId, hold);
  if ("refusal" in who) return who;
  const [admitted] = await admittedIntents(tx, branchId, pgInstant(who.now.epochMicroseconds), [intentId]);
  return admitted === undefined ? { refusal: "NOT_FOUND" } : { ...who, admitted };
}

function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

// ---- Reading.

/**
 * When the branch received each request: its first dispatch to the branch, in any routing; for a branch
 * admitted without one (a switch or a zone opened since, a registration racing the publication), the time
 * of the revision it reads or of its first offer on it, whichever came first, the earliest it could have
 * been told. With the entry's category, or the one its buyer named for a product in their own words, and the
 * categories above it (three deep at most, as every category filter reads them), for the list's filter. Read at the revision `at` names for a request (an ended
 * lead's), else at the current one.
 */
async function receivedOf(
  tx: postgres.TransactionSql,
  branchId: string,
  ids: readonly string[],
  at: ReadonlyMap<string, number> = new Map(),
): Promise<{ id: string; received_us: string; categories: string[] }[]> {
  if (ids.length === 0) return [];
  return tx<{ id: string; received_us: string; categories: string[] }[]>`
    SELECT i.id,
           pg_catalog.array_remove(ARRAY[c.id, c.parent_id, up.parent_id]::text[], NULL) AS categories,
           (EXTRACT(EPOCH FROM COALESCE(
              (SELECT pg_catalog.min(d.dispatched_at) FROM app.intent_dispatch d
               WHERE d.intent_id = i.id AND d.branch_id = ${branchId}),
              LEAST(r.created_at,
                    (SELECT pg_catalog.min(o.created_at) FROM app.offer o
                     WHERE o.intent_id = i.id AND o.branch_id = ${branchId})))) * 1000000)::int8::text AS received_us
    FROM ROWS FROM (pg_catalog.unnest(${[...ids]}::text[]), pg_catalog.unnest(${ids.map((id) => at.get(id) ?? 0)}::int4[]))
      AS asked (id, revision)
    JOIN app.intent i ON i.id = asked.id
    JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = COALESCE(NULLIF(asked.revision, 0), i.revision)
    LEFT JOIN app.catalog_entry e ON e.id = r.entry_id
    JOIN app.category c ON c.id = COALESCE(e.category_id, r.category_id)
    LEFT JOIN app.category up ON up.id = c.parent_id
  `;
}

/**
 * Where a lead the branch was told of stands in its order, by its first dispatch to the branch: the place
 * a cursor names once its request has left the list. None for a request never told to it.
 */
async function toldPlace(tx: postgres.TransactionSql, branchId: string, intentId: string): Promise<bigint | undefined> {
  const [row] = await tx<{ us: string | null }[]>`
    SELECT (EXTRACT(EPOCH FROM pg_catalog.min(dispatched_at)) * 1000000)::int8::text AS us
    FROM app.intent_dispatch WHERE intent_id = ${intentId} AND branch_id = ${branchId}
  `;
  return row?.us === null || row?.us === undefined ? undefined : BigInt(row.us);
}

/** The zones each request reaches, by id: the predicate's accepted zones. */
async function zoneIdsOf(tx: postgres.TransactionSql, ids: readonly string[]): Promise<Map<string, string[]>> {
  const rows = await tx<{ intent_id: string; zone_id: string }[]>`
    SELECT intent_id, zone_id FROM app.intent_zone WHERE intent_id = ANY (${[...ids]}::text[])
    ORDER BY intent_id, zone_id COLLATE "C"
  `;
  const zones = new Map<string, string[]>();
  for (const row of rows) zones.set(row.intent_id, [...(zones.get(row.intent_id) ?? []), row.zone_id]);
  return zones;
}

/** What a branch may answer a request from now, and whether the predicate admits it at all. */
export interface LeadMatches {
  readonly admitted: boolean;
  readonly exact: readonly string[];
  readonly alternatives: readonly string[];
}

/**
 * The branch's registrations an offer on the request may come from now (ai §7.2; FQ82): `exact`, those
 * that satisfy its current revision's terms by the predicate's own function, none when the predicate
 * doesn't admit the branch; and, when the request welcomes them and the branch is admitted, its
 * `alternatives` (./offer-states.ts `alternativesOf`). Each in code-point order of its ids. A shop of the category a
 * request reaches (ADR-094) may be admitted with neither: it has other products of that category, which this buyer
 * doesn't welcome, and answers once it has added the one asked for to its own.
 */
export async function leadMatches(
  tx: postgres.TransactionSql,
  branchId: string,
  row: IntentRow,
  zoneIds: readonly string[],
): Promise<LeadMatches> {
  const own = await requestMatches(tx, branchId, demandOf(row, zoneIds, true));
  const alternatives =
    admits(own) && row.accepts_alternatives ? await alternativesOf(tx, branchId, row.entry_id, row.condition, own) : [];
  return { admitted: admits(own), exact: own.exact, alternatives };
}

/** The most registrations a lead that reaches a category's shops names: in the list, and on its own page. */
export const NAMED = { list: 5, lead: 50 } as const;

/**
 * The first `most` of a lead's registrations: those the branch already offered from on this request, then the exact ones
 * before the alternatives, each by its product's title.
 */
export async function firstByTitle(
  tx: postgres.TransactionSql,
  intentId: string,
  { exact, alternatives }: LeadMatches,
  most: number,
): Promise<string[]> {
  const ids = [...exact, ...alternatives];
  if (ids.length === 0) return [];
  const rows = await tx<{ id: string }[]>`
    SELECT p.id
    FROM app.branch_product p
    CROSS JOIN LATERAL (SELECT cv.title FROM app.catalog_version cv
                        WHERE cv.entry_id = p.variant_id AND cv.state = 'published'
                        ORDER BY cv.number DESC LIMIT 1) latest
    WHERE p.id = ANY (${ids}::text[])
    ORDER BY EXISTS (SELECT 1 FROM app.offer o WHERE o.intent_id = ${intentId} AND o.registration_id = p.id) DESC,
             p.id = ANY (${[...exact]}::text[]) DESC, latest.title COLLATE app.fr, p.id COLLATE "C"
    LIMIT ${most}
  `;
  return rows.map((row) => row.id);
}

/**
 * The lead's `matches` (the contract's LeadMatch): `leadMatches`' registrations, each with its variant's
 * published card and its condition, the exact ones first and then the alternatives, each in variant then
 * condition order. Of a request that reaches a category's shops (ADR-094), which may match all a shop sells there, the
 * first few alone, in their own order: `firstByTitle`, `NAMED`. Undefined when the predicate doesn't admit the branch.
 */
async function matchesOf(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "storage">,
  branchId: string,
  row: IntentRow,
  zoneIds: readonly string[],
  where: keyof typeof NAMED,
): Promise<Record<string, unknown>[] | undefined> {
  const all = await leadMatches(tx, branchId, row, zoneIds);
  if (!all.admitted) return undefined;
  const few = row.category_id === null ? undefined : await firstByTitle(tx, row.id, all, NAMED[where]);
  const ids = few ?? [...all.exact, ...all.alternatives];
  if (ids.length === 0) return [];
  const rows = await tx<{ id: string; variant_id: string; condition: "new" | "used"; published: VersionJson | null }[]>`
    SELECT p.id, p.variant_id, p.condition, published.version AS published
    FROM app.branch_product p
    LEFT JOIN LATERAL (${versionOf(tx, tx`p.variant_id`, "published")}) published ON true
    WHERE p.id = ANY (${ids}::text[])
    ORDER BY p.variant_id COLLATE "C", p.condition, p.id COLLATE "C"
  `;
  const alternative = new Set(all.alternatives);
  const ordered =
    few === undefined
      ? [...rows.filter((match) => !alternative.has(match.id)), ...rows.filter((match) => alternative.has(match.id))]
      : [...rows].sort((a, b) => few.indexOf(a.id) - few.indexOf(b.id));
  return ordered.map((match) => {
    if (match.published === null) throw new Error("leads: a matched registration without a published version");
    return {
      registration_id: match.id,
      variant: variantCard(match.variant_id, match.published, deps.storage),
      condition: match.condition,
      alternative: alternative.has(match.id),
    };
  });
}

/** One of the branch's own offers on a lead, with its state for the branch now. */
interface Own {
  readonly row: OfferRow;
  readonly state: BranchState;
}

/**
 * The branch's own offers, by request (all of its requests, or those of `only`), first made first, each
 * with its state for the branch now (./offer-states.ts `branchState`): one on a request no longer open, or
 * that its terms no longer take (`standings`), reads `ended` (FQ69), and one sold still reads `reserved`.
 */
async function ownOffers(
  tx: postgres.TransactionSql,
  branchId: string,
  now: ServerNow,
  only?: readonly string[],
): Promise<Map<string, Own[]>> {
  const rows = (
    await offerRows(
      tx,
      tx`o.branch_id = ${branchId} AND (${only === undefined} OR o.intent_id = ANY (${[...(only ?? [])]}::text[]))`,
      now,
    )
  ).sort(firstMade);
  const standing = await standings(
    tx,
    rows.filter((row) => requestOpen(row, now)),
  );
  const offers = new Map<string, Own[]>();
  for (const row of rows) {
    const own = { row, state: branchState(row, now, standing.get(row.id)) };
    offers.set(row.intent_id, [...(offers.get(row.intent_id) ?? []), own]);
  }
  return offers;
}

/** First made first, then by id (code points). */
function firstMade(a: OfferRow, b: OfferRow): number {
  const [x, y] = [BigInt(a.created_us), BigInt(b.created_us)];
  if (x !== y) return x < y ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The latest sent of a branch's offers on a lead: an ended lead's revision. */
function latestOf(offers: readonly Own[] | undefined): Own | undefined {
  let latest: Own | undefined;
  for (const own of offers ?? []) {
    if (latest === undefined) {
      latest = own;
      continue;
    }
    const [a, b] = [BigInt(own.row.sent_us), BigInt(latest.row.sent_us)];
    if (a > b || (a === b && own.row.id > latest.row.id)) latest = own;
  }
  return latest;
}

/**
 * The lead's `offer_state`: the state of the branch's live offer on it, if any (sent, then to reconfirm,
 * then expired, the latest sent among each), else its latest sent offer's, so an open lead never reads
 * "historique" while one of its offers still waits on the branch.
 */
function leadOfferState(offers: readonly Own[] | undefined): BranchState | undefined {
  for (const state of ["sent", "to_reconfirm", "expired"] as const) {
    const live = latestOf(offers?.filter((own) => own.state === state));
    if (live !== undefined) return live.state;
  }
  return latestOf(offers)?.state;
}

/** The contract's LeadOfferSummary. */
const offerSummary = (own: Own) => ({ id: own.row.id, version: own.row.version, state: own.state });

/** The fields a lead's summary and detail share (the contract's leadFields). */
function leadFields(
  row: IntentRow,
  branch: BranchRef,
  receivedUs: string,
  ended?: { readonly expiresUs: string },
): Record<string, unknown> {
  return {
    id: row.id,
    reference: row.reference,
    branch,
    state: ended === undefined ? "open" : "ended",
    quantity: row.quantity,
    condition: row.condition,
    zone: branch.zone,
    ...categoryOf(row),
    wants_cheaper: row.wants_cheaper,
    expires_at: contractInstant(fromMicros(ended?.expiresUs ?? row.expires_us) ?? 0n),
    received_at: contractInstant(fromMicros(receivedUs) ?? 0n),
  };
}

/**
 * A cursor: the last lead shown, by whether it was open or ended (`o.` or `e.`; none reads as open) and its
 * id: the contract's cursor is opaque and carries no time. Its place is where the lead stands now in the
 * branch's list, or, once it has left, its first dispatch to the branch, read with the rank it was shown
 * at, so a lead that ended between two pages skips nothing still open. One that names no place (a lead
 * that left with no dispatch recorded, a request the branch was never told of, an id that names nothing)
 * starts the list again from its top: a page may then repeat leads, never skip one, and the answer is the
 * same whatever the id names (T7).
 */
const CURSOR = /^(?:([oe])\.)?([A-Za-z0-9_-]{1,64})$/u;

interface Place {
  /** 0 for an open lead, 1 for an ended one: open first. */
  readonly rank: number;
  readonly us: bigint;
  readonly id: string;
}

/** Open first, then the newest received, then by id (code points), so the page's order is total. */
function byPlace(a: Place, b: Place): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.us !== b.us) return a.us > b.us ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * A branch's Demandes (listLeads; M05): the requests the predicate admits the branch to now, `open`, then
 * those it offered on that it no longer admits it to, `ended` (FQ69), each by the newest received, then id.
 * `state` keeps one of them (paused answers an empty page: a reserved request reads as above); `category_id` keeps the requests
 * whose entry, at the revision the branch reads, is in that category or one under it. The cursor names the
 * last lead shown, read at its place, so a request leaving meanwhile skips nothing after it; one naming no
 * place starts again from the top. A request that arrives, or whose first dispatch comes, while a branch
 * pages through shows at the top of the next first page, as anything new does in a newest-first list.
 */
export async function listLeads(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as {
    state?: "open" | "paused" | "ended";
    category_id?: string;
    cursor?: string;
    limit?: number;
  };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayAnswer(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    const cursor = query.cursor === undefined ? undefined : CURSOR.exec(query.cursor);
    if (cursor === null) return { invalid: "cursor" };
    const admitted = await admittedIntents(tx, branchId, pgInstant(who.now.epochMicroseconds));
    const admittedIds = new Set(admitted.map((one) => one.intentId));
    const versions = new Map(admitted.map((one) => [one.intentId, one.version] as const));
    const offers = await ownOffers(tx, branchId, who.now);
    // An ended lead reads the revision its latest offer answered.
    const endedAt = new Map<string, number>();
    for (const [intentId, own] of offers) {
      const latest = latestOf(own);
      if (!admittedIds.has(intentId) && latest !== undefined) endedAt.set(intentId, latest.row.intent_revision);
    }
    const openIds = query.state === undefined || query.state === "open" ? [...admittedIds] : [];
    const endedIds = query.state === undefined || query.state === "ended" ? [...endedAt.keys()] : [];
    const everyPlace = [
      ...(await receivedOf(tx, branchId, openIds)).map((one) => ({ ...one, rank: 0 })),
      ...(await receivedOf(tx, branchId, endedIds, endedAt)).map((one) => ({ ...one, rank: 1 })),
    ]
      .map((one) => ({ ...one, us: BigInt(one.received_us) }))
      .sort(byPlace);
    let after: Place | undefined;
    if (cursor !== undefined) {
      const id = cursor[2] ?? "";
      const us = everyPlace.find((one) => one.id === id)?.us ?? (await toldPlace(tx, branchId, id));
      after = us === undefined ? undefined : { rank: cursor[1] === "e" ? 1 : 0, us, id };
    }
    const places = everyPlace
      .filter((one) => query.category_id === undefined || one.categories.includes(query.category_id))
      .filter((one) => after === undefined || byPlace(one, after) > 0);
    const shown = places.slice(0, limit);
    const ids = shown.map((one) => one.id);
    const rows = new Map(
      ids.length === 0
        ? []
        : (await intentRows(tx, tx`i.id = ANY (${ids}::text[])`)).map((row) => [row.id, row] as const),
    );
    const zones = await zoneIdsOf(tx, ids);
    const items: Record<string, unknown>[] = [];
    for (const place of shown) {
      const row = rows.get(place.id);
      if (row === undefined) continue;
      const latest = latestOf(offers.get(place.id));
      const state = leadOfferState(offers.get(place.id));
      const offerState = state === undefined ? {} : { offer_state: state };
      if (place.rank === 1 && latest !== undefined) {
        const [terms] = await intentRows(tx, tx`i.id = ${place.id}`, latest.row.intent_revision);
        if (terms === undefined) continue;
        // The request's expiry its latest offer saw: nothing the buyer did after the branch lost it (T65).
        items.push({
          ...leadFields(terms, who.branch, place.received_us, { expiresUs: latest.row.terms_expires_us }),
          ...headingOf(terms, deps),
          requirements: requirementsOf(terms),
          matches: [],
          ...offerState,
        });
        continue;
      }
      // Each statement reads what had committed when it began (READ COMMITTED): a request edited or closed
      // since the predicate admitted it is left out of this page rather than shown at a revision the
      // predicate didn't read, and one whose matches are gone since (a registration paused meanwhile) too.
      // The next read shows it as it is then (T65).
      if (row.state !== "active" || row.version !== versions.get(place.id)) continue;
      const matches = await matchesOf(tx, deps, branchId, row, zones.get(row.id) ?? [], "list");
      if (matches === undefined) continue;
      items.push({
        ...leadFields(row, who.branch, place.received_us),
        ...headingOf(row, deps),
        requirements: requirementsOf(row),
        matches,
        ...offerState,
      });
    }
    const last = places.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items,
        ...(last === undefined ? {} : { next_cursor: `${last.rank === 1 ? "e" : "o"}.${last.id}` }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "lead", "LeadPage", answer.page);
}

/**
 * A lead (getLead; M06): the request as the branch may read it now. While the predicate admits the branch,
 * its current revision, with its description, its photos by id (signed after the transaction), the
 * branch's matching registrations with its alternatives (FQ82), and its own offers. Once it doesn't, for a
 * branch that offered on it, `ended` (FQ69): the revision its latest offer answered, no matches, its own
 * offers, and neither the description nor the photos, which the buyer may have changed since for other
 * shops (T65). For any other branch, NOT_FOUND, as for a missing request (T7).
 */
export async function getLead(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, intent_id: intentId } = request.params as { branch_id: string; intent_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayAnswer(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    const admitted = await pinAdmitted(deps, tx, who, branchId, intentId);
    const now = admitted?.now ?? who.now;
    const offers = (await ownOffers(tx, branchId, now, [intentId])).get(intentId) ?? [];
    const zones = await zoneIdsOf(tx, [intentId]);
    const [row] = await intentRows(tx, tx`i.id = ${intentId}`);
    // The branch's thread with the buyer, once open (./threads.ts): read as the lead is, open or ended.
    const [thread] = await tx<{ id: string }[]>`
      SELECT id FROM app.thread WHERE intent_id = ${intentId} AND branch_id = ${branchId}
    `;
    const threadId = thread === undefined ? {} : { thread_id: thread.id };
    if (admitted !== undefined && row !== undefined) {
      // The predicate asked once more: nothing left that it takes since it answered (a registration paused
      // meanwhile, which the request's lock doesn't hold) reads as not admitted (T65).
      const matches = await matchesOf(tx, deps, branchId, row, zones.get(intentId) ?? [], "lead");
      if (matches !== undefined) {
        const [received] = await receivedOf(tx, branchId, [intentId]);
        if (received === undefined) throw new Error("leads: an admitted request went missing in its own transaction");
        const photos = await currentPhotos(tx, intentId);
        const lead: Record<string, unknown> = {
          ...leadFields(row, who.branch, received.received_us),
          revision: row.revision,
          product: productOf(row, deps),
          requirements: requirementsOf(row),
          description: row.description,
          accepts_alternatives: row.accepts_alternatives,
          warranty: row.warranty,
          photos: photos.map((id) => ({ id })),
          matches,
          offers: offers.map(offerSummary),
          ...threadId,
          server_time: contractInstant(now.epochMicroseconds),
        };
        return { lead, now };
      }
    }
    // Ended for this branch: only one that offered on it reads it.
    const latest = latestOf(offers);
    if (latest === undefined || row === undefined) return { refusal: "NOT_FOUND" as const };
    const ended = offers.map((own) => ({ ...own, state: branchState(own.row, now, undefined) }));
    const revision = latest.row.intent_revision;
    const [terms] = await intentRows(tx, tx`i.id = ${intentId}`, revision);
    const [received] = await receivedOf(tx, branchId, [intentId], new Map([[intentId, revision]]));
    if (terms === undefined || received === undefined) {
      throw new Error("leads: an offered request went missing in its own transaction");
    }
    const lead: Record<string, unknown> = {
      ...leadFields(terms, who.branch, received.received_us, { expiresUs: latest.row.terms_expires_us }),
      revision,
      product: productOf(terms, deps),
      requirements: requirementsOf(terms),
      description: "",
      accepts_alternatives: terms.accepts_alternatives,
      warranty: terms.warranty,
      photos: [],
      matches: [],
      offers: ended.map(offerSummary),
      ...threadId,
      server_time: contractInstant(now.epochMicroseconds),
    };
    return { lead, now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  await signPrivatePhotos(deps, photoList(answer.lead["photos"]), answer.now);
  return send(reply, 200, "lead", "Lead", answer.lead);
}

// ---- Reporting.

/**
 * The account's turn at `intent_reports` (./read-limits.ts), in its own transaction before the command's and
 * before anything is looked up: RATE_LIMITED past 20 reports in ten minutes; a key already answered passes, so
 * a replay is never limited (the app lane's rule, 14 December). A guest answers UNAUTHENTICATED as the
 * command would.
 */
function reportTurn(
  deps: Deps,
  request: FastifyRequest,
  receipt: { readonly callerId: string; readonly operationId: string; readonly key: string },
): Promise<Refused | undefined> {
  return deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (await receiptKept(tx, receipt)) return undefined;
    const read = await takeRead(deps, tx, who.person.userId, "intent_reports");
    return "refusal" in read ? read : undefined;
  });
}

/**
 * Reports a request to Studio's moderation (reportIntent; S05 in slice 8; spec §19): the account's turn at the
 * limit first (`reportTurn`); then one command (T54): the policy with the grants held and the predicate, the
 * request held `FOR SHARE` once admitted, with the clock, the policy and the predicate again after it
 * (`pinAdmitted`, then `mayRead`; T1), so a
 * Studio decision on the request waits for the report or the report waits for it, and a request Studio
 * removed is no lead the branch can read (NOT_FOUND, as any other); then a row with the branch, the reporting
 * account, the revision it read, the reason and the note (Studio's alone, T13), and an `intent.reported`
 * event with ids only (T46). The buyer is never told who. A retry with the key answers its receipt, asking
 * the policy and the predicate again first, so a branch that lost the request since answers NOT_FOUND; each
 * new key is a new report. One that says the request isn't for the shop (`not_relevant`; cat §13.3; FQ102)
 * is no moderation: it takes no note, is kept once per branch and request in a table of its own (migration
 * 0044), without who sent it and with no event, and is only counted, in S13's measures; a second one answers
 * the first.
 */
export async function reportIntent(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, intent_id: intentId } = request.params as { branch_id: string; intent_id: string };
  const body = request.body as { reason: Reason; note?: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const who = await deps.sql.begin((tx) => mayRead(deps, tx, request, branchId, intentId, false));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "reportIntent",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const who = await mayRead(deps, tx, request, branchId, intentId, false);
      return "refusal" in who ? who : undefined;
    },
  };
  const turn = await reportTurn(deps, request, receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await mayRead(deps, tx, request, branchId, intentId, true);
    if ("refusal" in first) return first;
    const pinned = await pinAdmitted(deps, tx, first, branchId, intentId);
    if (pinned === undefined) return { refusal: "NOT_FOUND" };
    // The policy and the predicate again at a clock read after the request's lock (T1, T54), as
    // reportThreadMessage asks them after the message's: a grant that ended while the report waited on a
    // Studio decision or an edit refuses it, as any branch without the request.
    const again = await mayRead(deps, tx, request, branchId, intentId, false);
    if ("refusal" in again) return again;
    const who = { person: again.person, now: again.now, admitted: again.admitted };
    if (body.reason === "not_relevant") {
      if (body.note !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: "note" } };
      return notRelevant(tx, branchId, intentId, who.now);
    }
    const id = newId("rpt");
    await tx`
      INSERT INTO app.intent_report (id, intent_id, branch_id, user_id, revision, reason, note, created_at)
      VALUES (${id}, ${intentId}, ${branchId}, ${who.person.userId}, ${who.admitted.revision}, ${body.reason},
              ${body.note ?? null}, ${pgInstant(who.now.epochMicroseconds)})
    `;
    await outbox(tx, {
      type: "intent.reported",
      aggregateType: "intent",
      aggregateId: intentId,
      aggregateVersion: who.admitted.version,
      requestId: request.id,
      now: who.now,
      payload: { report_id: id, intent_id: intentId, branch_id: branchId },
    });
    return {
      ok: {
        status: 201,
        audience: "lead",
        schema: "ReportReceipt",
        value: { id, received_at: contractInstant(who.now.epochMicroseconds) },
        now: who.now,
      },
    };
  });
}

/** Keeps a branch's report that the request isn't for it, once; its receipt, the first one's when it's there. */
async function notRelevant(
  tx: postgres.TransactionSql,
  branchId: string,
  intentId: string,
  now: ServerNow,
): Promise<Outcome> {
  await tx`
    INSERT INTO app.irrelevant_report (id, intent_id, branch_id, created_at)
    VALUES (${newId("rpt")}, ${intentId}, ${branchId}, ${pgInstant(now.epochMicroseconds)})
    ON CONFLICT ON CONSTRAINT irrelevant_report_one DO NOTHING`;
  const [kept] = await tx<{ id: string; at_us: string }[]>`
    SELECT id, (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS at_us
    FROM app.irrelevant_report WHERE intent_id = ${intentId} AND branch_id = ${branchId}`;
  if (kept === undefined) throw new Error("leads: a report went missing in its own transaction");
  const value = { id: kept.id, received_at: contractInstant(BigInt(kept.at_us)) };
  return { ok: { status: 201, audience: "lead", schema: "ReportReceipt", value, now } };
}

// ---- Telling a branch newly eligible.

/** Code-point order, for ids (ASCII: the same as the database's `COLLATE "C"`). */
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The dispatches a command records: by request, its routing, revision and version, and the branches to tell. */
type Admissions = Map<string, { routing: number; revision: number; version: number; branches: Set<string> }>;

function admit(into: Admissions, intent: AdmittedIntent, branchId: string): void {
  const held = into.get(intent.intentId);
  if (held === undefined) {
    const { routing, revision, version } = intent;
    into.set(intent.intentId, { routing, revision, version, branches: new Set([branchId]) });
  } else {
    held.branches.add(branchId);
  }
}

/**
 * Tells each branch the predicate admits now, and that its routing hasn't told, of an open request (T46;
 * ADR-045): one dispatch row and one `intent.dispatched` event each, ids only. Called by a command after
 * its writes, in its transaction, at its clock, naming what it changed; the predicate decides which
 * requests and branches, never the caller:
 * - `branchIds`: branches whose registration a command wrote so that it may grant (made, resumed,
 *   available again, moved onto a merge's target) or whose merchant Studio permitted to answer requests;
 *   each is told of the open requests it is admitted to now;
 * - `entryIds`: catalog entries a change can make requests read otherwise (a merge's duplicate, which its
 *   requests now read as the target; a new published version, which can state an attribute or allow a
 *   condition); each branch the predicate admits to an open request naming one of them, a variant merged
 *   into one (as the predicate's `became` reads it), or the family of one, or reaching the shops of a category one is
 *   in (ADR-094), is told of it.
 * All the dispatches go in one order, by request and then branch in code-point order, the order a
 * request's own publication tells its branches in, so two commands recording dispatches at once never
 * wait on each other's rows in a cycle. Answers how many were told.
 */
export async function dispatchNewlyAdmitted(
  tx: postgres.TransactionSql,
  to: {
    readonly branchIds?: readonly string[];
    readonly entryIds?: readonly string[];
    readonly requestId: string;
    readonly now: ServerNow;
  },
): Promise<number> {
  const at = pgInstant(to.now.epochMicroseconds);
  const admissions: Admissions = new Map();
  for (const branchId of [...(to.branchIds ?? [])].sort(byCodePoint)) {
    for (const admitted of await admittedIntents(tx, branchId, at)) admit(admissions, admitted, branchId);
  }
  const entryIds = [...(to.entryIds ?? [])];
  if (entryIds.length > 0) {
    const named = await tx<{ id: string }[]>`
      WITH RECURSIVE became_from (id) AS (
        SELECT u.id FROM pg_catalog.unnest(${entryIds}::text[]) AS u (id)
        UNION
        SELECT v.id FROM app.variant v JOIN became_from f ON v.merged_into = f.id
      ),
      line (id) AS (
        SELECT e.category_id::text FROM app.catalog_entry e WHERE e.id = ANY (${entryIds}::text[])
        UNION
        SELECT c.parent_id::text FROM app.category c JOIN line l ON c.id = l.id WHERE c.parent_id IS NOT NULL
      )
      SELECT i.id
      FROM app.intent i
      JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = i.revision
      WHERE app.intent_state(i.state, i.expires_at, i.reserved_until, ${at}) = 'active'
        AND (r.category_id IN (SELECT l.id FROM line l)
             OR r.entry_id IN (SELECT f.id FROM became_from f)
             OR r.entry_id IN (SELECT e.family_id FROM app.catalog_entry e
                               WHERE e.id IN (SELECT f.id FROM became_from f) AND e.family_id IS NOT NULL))
      ORDER BY i.id COLLATE "C"
    `;
    const ids = named.map((row) => row.id);
    if (ids.length > 0) {
      const zones = await zoneIdsOf(tx, ids);
      for (const row of await intentRows(tx, tx`i.id = ANY (${ids}::text[])`)) {
        const branches = await eligibleBranches(tx, demandOf(row, zones.get(row.id) ?? [], true));
        const intent = { intentId: row.id, routing: row.routing, revision: row.revision, version: row.version };
        for (const branchId of branches) admit(admissions, intent, branchId);
      }
    }
  }
  let told = 0;
  for (const intentId of [...admissions.keys()].sort(byCodePoint)) {
    const one = admissions.get(intentId);
    if (one === undefined) continue;
    told += await dispatch(tx, {
      intentId,
      routing: one.routing,
      revision: one.revision,
      version: one.version,
      branches: [...one.branches].sort(byCodePoint),
      requestId: to.requestId,
      now: to.now,
    });
  }
  return told;
}
