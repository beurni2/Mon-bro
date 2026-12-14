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
// No offer exists before slice 4, so every lead reads `open`: slice 4 adds the ended leads a branch offered
// on, as of the revision its offer answered, and slice 5 the paused ones while a request is reserved.
//
// A registration made active and not unavailable tells its branch of the open requests the predicate now
// admits it to (`dispatchToBranch`, in the registration's command): once per routing, ids only (T46). It
// takes no request's lock: each dispatch row's foreign key takes the request's key-share lock, which a
// request command's FOR NO KEY UPDATE doesn't block, so T24's order is unchanged.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { admittedIntents, matchingRegistrations, type AdmittedIntent } from "./authz/eligibility.ts";
import { idempotencyKey, outbox, requestHash, runCommand, type Outcome } from "./command.ts";
import { contentOf, variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { catalogImageOf } from "./catalog-images.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import {
  currentPhotos,
  dispatch,
  intentRows,
  productOf,
  requirementsOf,
  withPhotoUrls,
  type IntentRow,
} from "./intents.ts";
import { photoList } from "./photos.ts";
import { allowed, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Reason = "prohibited" | "contact_details" | "abusive" | "spam" | "other";

/** The asking branch as a lead names it (the contract's BranchRef): its zone is the one the lead reaches it in. */
interface BranchRef {
  readonly id: string;
  readonly merchant_id: string;
  readonly name: string;
  readonly zone: { readonly id: string; readonly name: string };
}

/** The caller the policy let through at the branch, at the clock sampled after their grants. */
interface Asked {
  readonly person: Person;
  readonly now: ServerNow;
  readonly branch: BranchRef;
}

async function branchRef(tx: postgres.TransactionSql, branchId: string): Promise<BranchRef | undefined> {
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
async function mayAnswer(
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

/** The policy, then the predicate on one request: NOT_FOUND for one it doesn't admit the branch to, as for none. */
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
 * admitted without one (its merchant approved, a switch or a zone opened since, a registration racing the
 * publication), the current revision's time, the earliest it could have been told. With the entry's
 * category, for the list's filter.
 */
async function receivedOf(
  tx: postgres.TransactionSql,
  branchId: string,
  ids: readonly string[],
): Promise<{ id: string; received_us: string; category_id: string }[]> {
  if (ids.length === 0) return [];
  return tx<{ id: string; received_us: string; category_id: string }[]>`
    SELECT i.id, e.category_id,
           (EXTRACT(EPOCH FROM COALESCE(
              (SELECT pg_catalog.min(d.dispatched_at) FROM app.intent_dispatch d
               WHERE d.intent_id = i.id AND d.branch_id = ${branchId}),
              r.created_at)) * 1000000)::int8::text AS received_us
    FROM app.intent i
    JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = i.revision
    JOIN app.catalog_entry e ON e.id = r.entry_id
    WHERE i.id = ANY (${[...ids]}::text[])
  `;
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

/**
 * The branch's registrations the request matched (the contract's LeadMatch; ai §7.2): those that satisfy
 * its current revision's terms by the predicate's own function, each with its variant's published card
 * and its condition, in variant then condition order. `alternative` is false until slice 4 brings them.
 */
async function matchesOf(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "storage">,
  branchId: string,
  row: IntentRow,
  zoneIds: readonly string[],
): Promise<Record<string, unknown>[]> {
  const ids = await matchingRegistrations(tx, branchId, {
    entryId: row.entry_id,
    requirements: row.requirements,
    condition: row.condition,
    zoneIds,
    open: true,
  });
  if (ids.length === 0) return [];
  const rows = await tx<{ id: string; variant_id: string; condition: "new" | "used"; published: VersionJson | null }[]>`
    SELECT p.id, p.variant_id, p.condition, published.version AS published
    FROM app.branch_product p
    LEFT JOIN LATERAL (${versionOf(tx, tx`p.variant_id`, "published")}) published ON true
    WHERE p.id = ANY (${ids}::text[])
    ORDER BY p.variant_id COLLATE "C", p.condition, p.id COLLATE "C"
  `;
  return rows.map((match) => {
    if (match.published === null) throw new Error("leads: a matched registration without a published version");
    return {
      registration_id: match.id,
      variant: variantCard(match.variant_id, match.published, deps.storage),
      condition: match.condition,
      alternative: false,
    };
  });
}

/** The fields a lead's summary and detail share (the contract's leadFields). */
function leadFields(row: IntentRow, branch: BranchRef, receivedUs: string): Record<string, unknown> {
  return {
    id: row.id,
    reference: row.reference,
    branch,
    state: "open",
    quantity: row.quantity,
    condition: row.condition,
    zone: branch.zone,
    expires_at: contractInstant(fromMicros(row.expires_us) ?? 0n),
    received_at: contractInstant(fromMicros(receivedUs) ?? 0n),
  };
}

/** A cursor: the last lead's place, by when it was received and its id. It names a place, never a request. */
const CURSOR = /^(\d{1,20})\.([A-Za-z0-9_-]{1,64})$/u;

/** Newest received first, then by id (code points), so the page's order is total. */
function byPlace(a: { us: bigint; id: string }, b: { us: bigint; id: string }): number {
  if (a.us !== b.us) return a.us > b.us ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * A branch's Demandes (listLeads; M05): the requests the predicate admits the branch to now, open first
 * (all of them until slice 4), then the newest received, then id. `state` paused or ended answers an
 * empty page until slices 4 and 5; `category_id` keeps the requests whose entry is in that category. The
 * cursor is the last lead's place, so a request leaving meanwhile skips nothing after it.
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
    let after: { us: bigint; id: string } | null = null;
    if (query.cursor !== undefined) {
      const match = CURSOR.exec(query.cursor);
      if (match === null) return { invalid: "cursor" };
      after = { us: BigInt(match[1] ?? "0"), id: match[2] ?? "" };
    }
    const admitted =
      query.state === undefined || query.state === "open"
        ? await admittedIntents(tx, branchId, pgInstant(who.now.epochMicroseconds))
        : [];
    const places = (
      await receivedOf(
        tx,
        branchId,
        admitted.map((one) => one.intentId),
      )
    )
      .filter((one) => query.category_id === undefined || one.category_id === query.category_id)
      .map((one) => ({ us: BigInt(one.received_us), id: one.id, received_us: one.received_us }))
      .sort(byPlace)
      .filter((one) => after === null || byPlace(one, after) > 0);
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
      if (row === undefined) throw new Error("leads: an admitted request went missing in its own transaction");
      items.push({
        ...leadFields(row, who.branch, place.received_us),
        title: contentOf(row.product).title,
        ...(row.product.shown_image === null ? {} : { image: catalogImageOf(deps.storage, row.product.shown_image) }),
        requirements: requirementsOf(row),
        matches: await matchesOf(tx, deps, branchId, row, zones.get(row.id) ?? []),
      });
    }
    const last = places.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items,
        ...(last === undefined ? {} : { next_cursor: `${last.received_us}.${last.id}` }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "lead", "LeadPage", answer.page);
}

/**
 * A lead (getLead; M06): the request as the branch may read it now, its current revision while the
 * predicate admits the branch (slice 4 keeps an offering branch's revision once it doesn't), with its
 * description, its photos by id (signed after the transaction), the branch's matching registrations and
 * its own offers (none before slice 4). A request the predicate doesn't admit the branch to, NOT_FOUND.
 */
export async function getLead(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, intent_id: intentId } = request.params as { branch_id: string; intent_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, branchId, intentId, false);
    if ("refusal" in who) return who;
    const [row] = await intentRows(tx, tx`i.id = ${intentId}`);
    const [received] = await receivedOf(tx, branchId, [intentId]);
    if (row === undefined || received === undefined) {
      throw new Error("leads: an admitted request went missing in its own transaction");
    }
    const zones = await zoneIdsOf(tx, [intentId]);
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
      matches: await matchesOf(tx, deps, branchId, row, zones.get(intentId) ?? []),
      // The branch's own offers on it: slice 4's.
      offers: [],
      server_time: contractInstant(who.now.epochMicroseconds),
    };
    return { lead, now: who.now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  await withPhotoUrls(deps, photoList(answer.lead["photos"]), answer.now);
  return send(reply, 200, "lead", "Lead", answer.lead);
}

// ---- Reporting.

/**
 * Reports a request to Studio's moderation (reportIntent; S05 in slice 8; spec §19): the policy and the
 * predicate, then a row with the branch, the reporting account, the revision it read, the reason and the
 * note (Studio's alone, T13), and an `intent.reported` event with ids only (T46). The buyer is never told
 * who. One command (T54): a retry with the key answers its receipt, asking the policy and the predicate
 * again first, so a branch that lost the request since answers NOT_FOUND; each new key is a new report.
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
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const who = await mayRead(deps, tx, request, branchId, intentId, true);
    if ("refusal" in who) return who;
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

// ---- Telling a branch newly eligible.

/** Whether a registration as written may admit its branch to demand: active, and not marked unavailable. */
export const opensDemand = (row: { readonly state: string; readonly availability: string }): boolean =>
  row.state === "active" && row.availability !== "unavailable";

/**
 * Tells `branchId` of each open request the predicate admits it to now that its routing hasn't told it
 * (T46; ADR-045): one dispatch row and one `intent.dispatched` event each, ids only. Called by a command
 * that made one of the branch's registrations active and not unavailable, after its writes, in its
 * transaction, at its clock. Answers how many were told.
 */
export async function dispatchToBranch(
  tx: postgres.TransactionSql,
  to: { readonly branchId: string; readonly requestId: string; readonly now: ServerNow },
): Promise<number> {
  let told = 0;
  for (const admitted of await admittedIntents(tx, to.branchId, pgInstant(to.now.epochMicroseconds))) {
    told += await dispatch(tx, {
      intentId: admitted.intentId,
      routing: admitted.routing,
      revision: admitted.revision,
      version: admitted.version,
      branches: [to.branchId],
      requestId: to.requestId,
      now: to.now,
    });
  }
  return told;
}
