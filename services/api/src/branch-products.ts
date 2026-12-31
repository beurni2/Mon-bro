// Mes produits (the contract's registerBranchProducts and updateBranchProducts; what its list and a product's own page read
// and save beside it, a price and a count, is ./branch-product-page.ts;
// M07; cat §5, §11.1, §12.1; ADR-044, ADR-053; T6, T7, T20, T54, T55, T64, T65;
// docs/plans/stage-2-registrations.md): the published variants a branch says it sells, each in a
// condition, each registration the branch's own.
//
// The branch's staff read them (`decide`'s `branch.read`); whoever holds a catalog task there (the
// owner, a manager, a sales clerk: `catalog.register`, FQ41's reading) registers and changes them, a
// batch at a time, as one command with one Idempotency-Key (cat §12.1: a retry returns the first
// answer and registers nothing twice). Rows are independent: a rejected row writes nothing for itself
// and the rest go on. A registration grants demand only through the eligibility predicate (T65; slice
// 2c's second part), which reads its state and availability, so a pause, unavailability or removal
// stops new demand at once and changes no reservation, receipt or catalog version (cat §5.3; CAT-06).
//
// Locks (T24, ADR-053): the variants named, shared, in id order, so no merge, archive or publication
// moves under the batch (each takes the variant whole first); then the registrations: a change's in
// id order, `FOR NO KEY UPDATE`; a new one by its insert, in variant then condition order, the
// partial unique key (db/migrations/0018 `branch_product_one`) making a second batch for the same
// line wait for the first and find it there. The policy again, and the clock, after the variants'
// locks: a registration's insert that waits on another batch's for the same line keeps that time,
// which records only when it was made.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { photosMoved } from "./branch-photo-jobs.ts";
import { versionOf, variantCard, type VersionJson } from "./catalog-entries.ts";
import { audit, idempotencyKey, outbox, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import { dispatchNewlyAdmitted } from "./leads.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { lockVariants, type Condition } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

export type State = "active" | "paused" | "removed";
export type Availability = "unknown" | "available" | "unavailable";
export type Rejection =
  "not_published" | "archived" | "family" | "condition_not_allowed" | "version_conflict" | "removed";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

const ACTIONS = {
  pause: "branch_product.pause",
  resume: "branch_product.resume",
  confirm: "branch_product.confirm",
  set_availability: "branch_product.set_availability",
  remove: "branch_product.remove",
} as const;

// ---- Reading.

export interface RegistrationRow {
  readonly id: string;
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly variant_id: string;
  readonly condition: Condition;
  readonly state: State;
  readonly availability: Availability;
  readonly version: number;
  readonly confirmed_us: string;
  readonly registered_us: string;
  readonly updated_us: string;
  /** Archived or merged: its entry archived, or its Stage 1 row no longer active (FQ78, cat §11.1). */
  readonly archived: boolean;
  /** Its latest published version; a registered variant always has one (db/migrations/0018). */
  readonly published: VersionJson | null;
  readonly title: string | null;
}

/**
 * The registrations `rest` selects: a fragment after `WHERE`, its condition then any `ORDER BY` and
 * `LIMIT`, on the registration `p` (its published version's title is `published_title`).
 */
export async function registrationRows(
  tx: postgres.TransactionSql,
  rest: postgres.PendingQuery<postgres.Row[]>,
): Promise<RegistrationRow[]> {
  return tx<RegistrationRow[]>`
    SELECT p.id, p.branch_id, b.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name,
           p.variant_id, p.condition, p.state, p.availability, p.version,
           (EXTRACT(EPOCH FROM p.confirmed_at) * 1000000)::int8::text AS confirmed_us,
           (EXTRACT(EPOCH FROM p.registered_at) * 1000000)::int8::text AS registered_us,
           (EXTRACT(EPOCH FROM p.updated_at) * 1000000)::int8::text AS updated_us,
           (e.archived_at IS NOT NULL OR v.status <> 'active') AS archived,
           published.version AS published, published_title AS title
    FROM app.branch_product p
    JOIN app.branch b ON b.id = p.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    JOIN app.variant v ON v.id = p.variant_id
    JOIN app.catalog_entry e ON e.id = p.variant_id
    LEFT JOIN LATERAL (${versionOf(tx, tx`p.variant_id`, "published")}) published ON true
    CROSS JOIN LATERAL (SELECT published.version OPERATOR(pg_catalog.->>) 'title' AS published_title) t
    WHERE ${rest}
  `;
}

/** A registration as the branch's staff read it (the contract's BranchProduct). */
export function registrationOf(deps: Deps, row: RegistrationRow): Record<string, unknown> {
  if (row.published === null) throw new Error("branch-products: a registered variant without a published version");
  return {
    id: row.id,
    branch: {
      id: row.branch_id,
      merchant_id: row.merchant_id,
      name: row.branch_name,
      zone: { id: row.zone_id, name: row.zone_name },
    },
    variant: variantCard(row.variant_id, row.published, deps.storage),
    variant_status: row.archived ? "archived" : "published",
    condition: row.condition,
    state: row.state,
    availability: row.availability,
    confirmed_at: contractInstant(fromMicros(row.confirmed_us) ?? 0n),
    version: row.version,
    registered_at: contractInstant(fromMicros(row.registered_us) ?? 0n),
    updated_at: contractInstant(fromMicros(row.updated_us) ?? 0n),
  };
}

/** The branch's facts, and the caller as the policy judges them for `action` there, at the clock now. */
export async function mayAt(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  action: "branch.read" | "catalog.register",
  hold = true,
): Promise<{ readonly person: Person; readonly now: ServerNow; readonly merchantId: string } | Refused> {
  const facts = await branchFacts(tx, branchId);
  if (facts === null) return { refusal: "NOT_FOUND" };
  const who = await allowed(deps, tx, request, { action, branch: facts }, hold);
  return "refusal" in who ? who : { ...who, merchantId: facts.merchantId };
}

/** Which of a branch's registrations a page shows, and from where. */
export interface RegistrationQuery {
  readonly state?: State;
  readonly availability?: Availability;
  readonly cursor?: string;
  readonly limit?: number;
}

/**
 * A page of a branch's registrations, for whoever the caller has let read them (Studio's BranchProductPage, and the
 * shop's own with prices and counts: ./branch-product-page.ts): by its variant's published title in French order, then condition (new first), then
 * id; filtered by state and availability. The cursor is the last registration's id; `invalid` when it
 * names none of the branch's.
 */
export async function registrationPage(
  tx: postgres.TransactionSql,
  branchId: string,
  query: RegistrationQuery,
): Promise<{ readonly rows: RegistrationRow[]; readonly nextCursor?: string } | { readonly invalid: "cursor" }> {
  const limit = query.limit ?? 20;
  let after: { title: string; condition: Condition; id: string } | null = null;
  if (query.cursor !== undefined) {
    if (!ID.test(query.cursor)) return { invalid: "cursor" };
    const [from] = await registrationRows(tx, tx`p.id = ${query.cursor} AND p.branch_id = ${branchId}`);
    if (from?.title == null) return { invalid: "cursor" };
    after = { title: from.title, condition: from.condition, id: from.id };
  }
  const rows = await registrationRows(
    tx,
    tx`p.branch_id = ${branchId}
       AND (${query.state === undefined} OR p.state = ${query.state ?? "active"})
       AND (${query.availability === undefined} OR p.availability = ${query.availability ?? "unknown"})
       AND (${after === null}
            OR (published_title COLLATE app.fr, p.condition COLLATE "C", p.id COLLATE "C")
               > (${after?.title ?? ""}::text COLLATE app.fr, ${after?.condition ?? "new"}::text COLLATE "C",
                  ${after?.id ?? ""}::text COLLATE "C"))
       ORDER BY published_title COLLATE app.fr, p.condition COLLATE "C", p.id COLLATE "C"
       LIMIT ${limit + 1}`,
  );
  const items = rows.slice(0, limit);
  const last = rows.length > limit ? items.at(-1) : undefined;
  return { rows: items, ...(last === undefined ? {} : { nextCursor: last.id }) };
}

// ---- Writing.

/** A registration as an outbox event carries it: ids, its state and availability (T55). */
export interface RegistrationFacts {
  readonly id: string;
  readonly branch_id: string;
  readonly variant_id: string;
  readonly condition: Condition;
  readonly state: State;
  readonly availability: Availability;
  readonly version: number;
}

/**
 * The outbox event of a registration made or changed (a batch's, or a merge's move), for slice 3's
 * recheck of the demand it opens or closes to the branch (cat §12.2).
 */
export async function registrationChanged(
  tx: postgres.TransactionSql,
  row: RegistrationFacts,
  at: { readonly requestId: string; readonly now: ServerNow; readonly made?: boolean },
): Promise<void> {
  await outbox(tx, {
    type: at.made === true ? "branch_product.registered" : "branch_product.changed",
    aggregateType: "branch_product",
    aggregateId: row.id,
    aggregateVersion: row.version,
    requestId: at.requestId,
    now: at.now,
    payload: {
      registration_id: row.id,
      branch_id: row.branch_id,
      variant_id: row.variant_id,
      condition: row.condition,
      state: row.state,
      availability: row.availability,
    },
  });
}

/** Who writes a registration, under which request, and when. */
export interface By {
  readonly personId: string;
  readonly requestId: string;
  readonly now: ServerNow;
}

/** What names a registration that stands: its branch, variant and condition. */
interface RegistrationKey {
  readonly branchId: string;
  readonly variantId: string;
  readonly condition: Condition;
}

/** The branch's registration of a variant in a condition, active or paused, locked for its change (T24); null with none. */
export async function lockRegistration(
  tx: postgres.TransactionSql,
  key: RegistrationKey,
): Promise<RegistrationFacts | null> {
  const [row] = await tx<RegistrationFacts[]>`
    SELECT id, branch_id, variant_id, condition, state, availability, version FROM app.branch_product
    WHERE branch_id = ${key.branchId} AND variant_id = ${key.variantId} AND condition = ${key.condition}
      AND state <> 'removed'
    FOR NO KEY UPDATE
  `;
  return row ?? null;
}

/**
 * Registers a variant at the branch, active and confirmed now, with its audit and its event; or answers false, writing
 * nothing, when one stands in the way, waiting first for a command that is making it.
 */
export async function addRegistration(
  tx: postgres.TransactionSql,
  row: RegistrationKey & { readonly id: string; readonly availability: Availability },
  by: By,
): Promise<boolean> {
  const at = pgInstant(by.now.epochMicroseconds);
  const inserted = await tx`
    INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                    registered_at, updated_at, version)
    VALUES (${row.id}, ${row.branchId}, ${row.variantId}, ${row.condition}, 'active', ${row.availability},
            ${at}, ${at}, ${at}, 1)
    ON CONFLICT (branch_id, variant_id, condition) WHERE state <> 'removed' DO NOTHING
    RETURNING id
  `;
  if (inserted.length === 0) return false;
  await audit(tx, {
    actorId: by.personId,
    action: "branch_product.register",
    targetType: "branch_product",
    targetId: row.id,
    reason: null,
    requestId: by.requestId,
    now: by.now,
  });
  await registrationChanged(
    tx,
    {
      id: row.id,
      branch_id: row.branchId,
      variant_id: row.variantId,
      condition: row.condition,
      state: "active",
      availability: row.availability,
      version: 1,
    },
    { requestId: by.requestId, now: by.now, made: true },
  );
  return true;
}

/**
 * Writes a locked registration's change, its audit and, when demand reads it otherwise, its event. Whether it may
 * grant again: the caller then calls `nowCounted`, once, after its writes.
 */
export async function changeRegistration(
  tx: postgres.TransactionSql,
  row: RegistrationFacts,
  next: { readonly state: State; readonly availability: Availability; readonly confirm: boolean },
  action: (typeof ACTIONS)[keyof typeof ACTIONS],
  by: By,
): Promise<boolean> {
  const at = pgInstant(by.now.epochMicroseconds);
  const [written] = await tx<RegistrationFacts[]>`
    UPDATE app.branch_product
    SET state = ${next.state}, availability = ${next.availability},
        confirmed_at = CASE WHEN ${next.confirm} THEN ${at}::timestamptz ELSE confirmed_at END,
        version = version + 1, updated_at = ${at}
    WHERE id = ${row.id}
    RETURNING id, branch_id, variant_id, condition, state, availability, version
  `;
  if (written === undefined) throw new Error("branch-products: a locked registration went missing");
  await audit(tx, {
    actorId: by.personId,
    action,
    targetType: "branch_product",
    targetId: row.id,
    reason: null,
    requestId: by.requestId,
    now: by.now,
  });
  // The outbox tells what demand reads (state, availability); a confirmation alone changes neither.
  if (written.state === row.state && written.availability === row.availability) return false;
  await registrationChanged(tx, written, { requestId: by.requestId, now: by.now });
  // A pause, a removal or "unavailable" admits nothing; a resume or availability again may.
  return written.state === "active" && written.availability !== "unavailable";
}

/**
 * What a count, or units received, say of the product the branch registered (ADR-090): none on hand, and it's
 * unavailable; some, and one marked unavailable is available again. A registration it already agrees with, or none, is
 * left as it is. The registration's lock comes before the stock line's (T24).
 */
export async function stockSays(
  tx: postgres.TransactionSql,
  row: RegistrationFacts | null,
  onHand: number,
  by: By,
): Promise<void> {
  if (row === null || (onHand === 0) === (row.availability === "unavailable")) return;
  const has = onHand > 0;
  const next = { state: row.state, availability: has ? "available" : "unavailable", confirm: has } as const;
  if (await changeRegistration(tx, row, next, ACTIONS.set_availability, by)) {
    await nowCounted(tx, row.branch_id, by.requestId, by.now);
  }
}

/** A batch's receipt: the policy again on a replay, so a caller who has lost the branch since gets the refusal (T7). */
function batchReceipt(
  deps: Deps,
  request: FastifyRequest,
  operationId: string,
  key: string,
  branchId: string,
): {
  callerId: string;
  operationId: string;
  key: string;
  hash: Buffer;
  mayReplay: (tx: postgres.TransactionSql) => Promise<Refusing>;
} {
  const actor = request.authenticated?.actor;
  return {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx) => {
      const who = await mayAt(deps, tx, request, branchId, "catalog.register");
      return "refusal" in who ? who : undefined;
    },
  };
}

/** Without an Idempotency-Key: the policy first, so a caller who can't see the branch learns nothing (T7). */
async function withoutKey(deps: Deps, request: FastifyRequest, reply: FastifyReply, branchId: string) {
  const who = await deps.sql.begin((tx) => mayAt(deps, tx, request, branchId, "catalog.register"));
  if ("refusal" in who) return problem(reply, who.refusal, who.facts);
  return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
}

/** A batch's answer (the contract's BranchProductBatch), each row's registration read after the writes. */
async function batchAnswer(
  deps: Deps,
  tx: postgres.TransactionSql,
  branchId: string,
  results: readonly Result[],
  now: ServerNow,
): Promise<Outcome> {
  const ids = results.flatMap((result) => ("registrationId" in result ? [result.registrationId] : []));
  const rows = new Map(
    (await registrationRows(tx, tx`p.id = ANY(${[...new Set(ids)]})`)).map((row) => [
      row.id,
      registrationOf(deps, row),
    ]),
  );
  const [branch] = await tx<{ merchant_id: string; name: string; zone_id: string; zone_name: string }[]>`
    SELECT b.merchant_id, b.name, z.id AS zone_id, z.name AS zone_name
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id WHERE b.id = ${branchId}
  `;
  if (branch === undefined) throw new Error("branch-products: the batch's branch went missing");
  const registration = (id: string) => {
    const row = rows.get(id);
    if (row === undefined) throw new Error("branch-products: a row's registration went missing");
    return row;
  };
  return {
    ok: {
      status: 201,
      audience: "branch",
      schema: "BranchProductBatch",
      value: {
        id: newId("bpb"),
        branch: {
          id: branchId,
          merchant_id: branch.merchant_id,
          name: branch.name,
          zone: { id: branch.zone_id, name: branch.zone_name },
        },
        results: results.map((result) => {
          const row = result.row;
          if ("reason" in result) return { outcome: "rejected", ...row, reason: result.reason };
          return { outcome: result.outcome, ...row, registration: registration(result.registrationId) };
        }),
        server_time: contractInstant(now.epochMicroseconds),
      },
      now,
    },
  };
}

/** A row's result: its row as sent (a variant and condition, or a registration), then what happened. */
type Result =
  | {
      readonly outcome: "registered" | "changed" | "unchanged";
      readonly row: Readonly<Record<string, string>>;
      readonly registrationId: string;
    }
  | { readonly row: Readonly<Record<string, string>>; readonly reason: Rejection };

interface Selection {
  readonly variant_id: string;
  readonly condition: Condition;
  readonly availability?: Availability;
}

/**
 * What the catalog says of an entry now: its kind, whether it was ever published, whether it's
 * archived, its latest published version's conditions (none for a family), its Stage 1 row's status.
 */
export interface Named {
  readonly id: string;
  readonly kind: "family" | "variant";
  readonly published: boolean;
  readonly archived: boolean;
  readonly conditions: Condition[] | null;
  readonly stage_one: string | null;
}

/** What the catalog says of these entries now, by id; read under the caller's locks on the variants. */
export async function namedEntries(tx: postgres.TransactionSql, ids: readonly string[]): Promise<Map<string, Named>> {
  const rows = await tx<Named[]>`
    SELECT e.id, e.kind, e.archived_at IS NOT NULL AS archived, v.status AS stage_one,
           EXISTS (SELECT 1 FROM app.catalog_version cv WHERE cv.entry_id = e.id AND cv.state = 'published')
             AS published,
           (SELECT cv.conditions FROM app.catalog_version cv
            WHERE cv.entry_id = e.id AND cv.state = 'published'
            ORDER BY cv.number DESC LIMIT 1) AS conditions
    FROM app.catalog_entry e LEFT JOIN app.variant v ON v.id = e.id
    WHERE e.id = ANY(${ids as string[]})
  `;
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * The rejection a selection meets, or none: not published (no entry, or never published, a family's
 * draft too, so it answers as a missing id, T7), a family, archived, a condition it doesn't allow.
 */
export function rejectionOf(selection: Selection, named: Named | undefined): Rejection | undefined {
  if (named === undefined || !named.published) return "not_published";
  if (named.kind === "family") return "family";
  if (named.conditions === null || named.stage_one === null) return "not_published";
  if (named.archived || named.stage_one !== "active") return "archived";
  if (!named.conditions.includes(selection.condition)) return "condition_not_allowed";
  return undefined;
}

/**
 * Whether a stock line of this variant may hold units in `condition`: one its latest published catalog
 * version allows, or new alone for a variant never published (Stage 1's goods were all new). Asked by a
 * movement (./stock.ts) and a merge (./studio-merge.ts), so no units sit where nothing can move them.
 */
export function stockConditionAllowed(named: Named | undefined, condition: Condition): boolean {
  return named?.published === true && named.conditions !== null
    ? named.conditions.includes(condition)
    : condition === "new";
}

/** Whether a registration in `condition` may stand on this entry: a published variant, active, not archived, allowing it. */
export function registrable(named: Named | undefined, condition: Condition): boolean {
  return rejectionOf({ variant_id: named?.id ?? "", condition }, named) === undefined;
}

const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Registers published variants at a branch (registerBranchProducts; M07; cat §5.2, §12.1), as one
 * command (T54). Each row, in the order sent: `family`, `not_published`, `archived`,
 * `condition_not_allowed`, else `registered` (active, the availability sent or unknown, confirmed
 * now) or `unchanged` (already active or paused in that condition: `updateBranchProducts` resumes or
 * changes it). A variant twice in one condition is INVALID_REQUEST naming `selections`.
 */
export async function registerBranchProducts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const body = request.body as { selections: Selection[] };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return withoutKey(deps, request, reply, branchId);
  const receipt = batchReceipt(deps, request, "registerBranchProducts", key, branchId);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a caller it refuses holds nothing; again after the locks (T54).
    const first = await mayAt(deps, tx, request, branchId, "catalog.register");
    if ("refusal" in first) return first;
    const lines = new Set(body.selections.map((selection) => `${selection.variant_id} ${selection.condition}`));
    if (lines.size !== body.selections.length) return { refusal: "INVALID_REQUEST", facts: { param: "selections" } };
    const variantIds = [...new Set(body.selections.map((selection) => selection.variant_id))];
    await lockVariants(tx, variantIds, "share");
    const who = await mayAt(deps, tx, request, branchId, "catalog.register");
    if ("refusal" in who) return who;
    const named = await namedEntries(tx, variantIds);
    const by = { personId: who.person.userId, requestId: request.id, now: who.now };
    const made = new Map<string, { id: string; made: boolean }>();
    let written = false;
    // The inserts in variant, then condition, order, so two batches at one branch never wait on each
    // other in a cycle; the answer keeps the order sent.
    const writable = body.selections
      .filter((selection) => rejectionOf(selection, named.get(selection.variant_id)) === undefined)
      .sort((a, b) => byCodePoint(a.variant_id, b.variant_id) || byCodePoint(a.condition, b.condition));
    for (const selection of writable) {
      const id = newId("bpr");
      const availability = selection.availability ?? "unknown";
      // The insert, or the registration in the way. A change batch holds the variant shared too, so it
      // may remove that one between the two reads: then the insert is tried again, and finds room.
      let held: { id: string } | undefined;
      let inserted = false;
      for (let attempt = 0; held === undefined; attempt += 1) {
        if (attempt === 3) throw new Error("branch-products: a registration in the way kept going missing");
        inserted = await addRegistration(
          tx,
          { id, branchId, variantId: selection.variant_id, condition: selection.condition, availability },
          by,
        );
        if (inserted) break;
        [held] = await tx<{ id: string }[]>`
          SELECT id FROM app.branch_product
          WHERE branch_id = ${branchId} AND variant_id = ${selection.variant_id}
            AND condition = ${selection.condition} AND state <> 'removed'
        `;
      }
      if (inserted) {
        made.set(`${selection.variant_id} ${selection.condition}`, { id, made: true });
        // Only a registration that may grant can admit the branch to anything; the predicate decides what.
        written ||= availability !== "unavailable";
        continue;
      }
      if (held === undefined) throw new Error("branch-products: a registration in the way went missing");
      made.set(`${selection.variant_id} ${selection.condition}`, { id: held.id, made: false });
    }
    const results: Result[] = body.selections.map((selection) => {
      const row = { variant_id: selection.variant_id, condition: selection.condition };
      const reason = rejectionOf(selection, named.get(selection.variant_id));
      if (reason !== undefined) return { row, reason };
      const done = made.get(`${selection.variant_id} ${selection.condition}`);
      if (done === undefined) throw new Error("branch-products: a selection went unwritten");
      return { outcome: done.made ? "registered" : "unchanged", row, registrationId: done.id };
    });
    // The open requests the branch is admitted to now and wasn't told of in their routing are told of it
    // (T46), after the writes: the predicate decides which.
    if (written) await nowCounted(tx, branchId, request.id, who.now);
    return batchAnswer(deps, tx, branchId, results, who.now);
  });
}

/**
 * What a registration that may grant again brings the branch: the open requests it's admitted to and wasn't told of
 * (T46), and the worker's look at the alerts its prices reach, since one kept from before counts again
 * (./price-alert-jobs.ts).
 */
export async function nowCounted(
  tx: postgres.TransactionSql,
  branchId: string,
  requestId: string,
  now: ServerNow,
): Promise<void> {
  await dispatchNewlyAdmitted(tx, { branchIds: [branchId], requestId, now });
  await jobDue(tx, "branch_prices.match", branchId, newId("job"), now);
}

type Change =
  | {
      readonly action: "pause" | "resume" | "confirm" | "remove";
      readonly registration_id: string;
      readonly expected_version: number;
    }
  | {
      readonly action: "set_availability";
      readonly registration_id: string;
      readonly expected_version: number;
      readonly availability: Availability;
    };

interface Locked extends RegistrationFacts {
  readonly archived: boolean;
}

/** What a change makes of a registration: its new state, availability and confirmation, or nothing for what already holds. */
function changed(change: Change, row: Locked): { state: State; availability: Availability; confirm: boolean } | null {
  switch (change.action) {
    case "pause":
      return row.state === "paused" ? null : { state: "paused", availability: row.availability, confirm: false };
    case "resume":
      return row.state === "active" ? null : { state: "active", availability: row.availability, confirm: false };
    case "confirm":
      return { state: row.state, availability: row.availability, confirm: true };
    case "set_availability":
      return row.availability === change.availability
        ? null
        : { state: row.state, availability: change.availability, confirm: change.availability === "available" };
    case "remove":
      return { state: "removed", availability: row.availability, confirm: false };
  }
}

/**
 * Changes a branch's registrations (updateBranchProducts; M07; cat §5.2, §5.3), as one command (T54).
 * Each change, in the order sent: its version moved since it was read, `version_conflict`; removed,
 * `removed`; its variant archived or merged, anything but a removal `archived`; what already holds,
 * `unchanged`; else `changed`. A registration that isn't the branch's answers the batch NOT_FOUND,
 * naming nothing, exactly as a missing one or a missing branch (T7); one registration twice
 * INVALID_REQUEST naming `changes`.
 */
export async function updateBranchProducts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const body = request.body as { changes: Change[] };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return withoutKey(deps, request, reply, branchId);
  const receipt = batchReceipt(deps, request, "updateBranchProducts", key, branchId);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await mayAt(deps, tx, request, branchId, "catalog.register");
    if ("refusal" in first) return first;
    const ids = body.changes.map((change) => change.registration_id);
    if (new Set(ids).size !== ids.length) return { refusal: "INVALID_REQUEST", facts: { param: "changes" } };
    // The variants first (shared), as they stand before the locks; a merge that moved a registration
    // since moved its version too, so the row answers `version_conflict` below.
    const seen = await tx<{ variant_id: string }[]>`
      SELECT variant_id FROM app.branch_product WHERE id = ANY(${ids}) AND branch_id = ${branchId}
    `;
    await lockVariants(
      tx,
      seen.map((row) => row.variant_id),
      "share",
    );
    const locked = await tx<Locked[]>`
      SELECT p.id, p.branch_id, p.variant_id, p.condition, p.state, p.availability, p.version,
             (e.archived_at IS NOT NULL OR v.status <> 'active') AS archived
      FROM app.branch_product p
      JOIN app.variant v ON v.id = p.variant_id
      JOIN app.catalog_entry e ON e.id = p.variant_id
      WHERE p.id = ANY(${ids}) AND p.branch_id = ${branchId}
      ORDER BY p.id COLLATE "C"
      FOR NO KEY UPDATE OF p
    `;
    const who = await mayAt(deps, tx, request, branchId, "catalog.register");
    if ("refusal" in who) return who;
    if (locked.length !== ids.length) return { refusal: "NOT_FOUND" };
    const byId = new Map(locked.map((row) => [row.id, row]));
    const by = { personId: who.person.userId, requestId: request.id, now: who.now };
    const results: Result[] = [];
    let moved = false;
    for (const change of body.changes) {
      const row = byId.get(change.registration_id);
      if (row === undefined) throw new Error("branch-products: a locked registration went missing");
      const sent = { registration_id: row.id };
      const reject = (reason: Rejection) => results.push({ row: sent, reason });
      if (change.expected_version !== row.version) {
        reject("version_conflict");
        continue;
      }
      if (row.state === "removed") {
        reject("removed");
        continue;
      }
      if (row.archived && change.action !== "remove") {
        reject("archived");
        continue;
      }
      const next = changed(change, row);
      if (next === null) {
        results.push({ outcome: "unchanged", row: sent, registrationId: row.id });
        continue;
      }
      if (await changeRegistration(tx, row, next, ACTIONS[change.action], by)) moved = true;
      results.push({ outcome: "changed", row: sent, registrationId: row.id });
    }
    // A registration resumed or available again: the open requests the branch is admitted to now and
    // wasn't told of in their routing are told of it (T46), after the writes; the predicate decides which.
    if (moved) await nowCounted(tx, branchId, request.id, who.now);
    // One taken out of the shop has its own photos no more: their public copies go (ADR-104), the job rows last.
    const gone = body.changes.filter((change) => change.action === "remove").map((change) => change.registration_id);
    if (gone.length > 0) await photosMoved(tx, { registrationIds: gone }, who.now);
    return batchAnswer(deps, tx, branchId, results, who.now);
  });
}
