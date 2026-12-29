// A shop's prices in Le Prix du Jour (the contract's listBranchPrices and confirmBranchPrices; M08; spec §6,
// §26; cat §9.2; ADR-045, ADR-071; T1, T2, T6, T7, T20, T24, T54, T55, T64, T72;
// docs/plans/stage-3-confirm-prices.md): for each followed pack the branch registered new, the price it last
// confirmed, and its confirmation, a line at a time.
//
// Whoever holds `confirm_prices` there (the owner, a manager, a sales clerk: FQ35) reads and confirms them.
// `app.retail_quote` holds what was last said of each line, and `app.retail_quote_version` everything said,
// for good. A confirmation says it's in stock at an amount, sent even when it hasn't changed, or that it
// isn't in stock now; nothing else ever sets when a price was confirmed (T2). Studio's check that takes one down
// makes a version of it too, which keeps that time (./price-checks.ts; FQ120). Whether it counts is decided
// at each read, by the one rule (./authz/prices.ts).
//
// Locks, in ADR-071's order: the variants shared, so no merge or archive moves under the batch; the
// followed packs shared, so none is stopped meanwhile; the branch's registrations, whole; then the prices,
// whole; each kind in code-point order. The registration is taken whole since a line's first price has no
// row of its own to wait on: a second person pricing it waits there, before the clock is read (T1), and
// finds the first one's price.

import { quoteExpiresAt } from "@monbro/domain/time";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { atOneTime, comparedPacks, priceLines, pricesHidden, type PriceStanding } from "./authz/prices.ts";
import { variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { idempotencyKey, outbox, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { readBranchRef } from "./reservations.ts";
import { send } from "./respond.ts";
import { lockVariants } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Availability = "in_stock" | "unavailable";
type Refusal = "version_conflict" | "not_followed" | "not_registered";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const PAGE = 20;

// ---- Reading.

/** A line, as `priceRows` reads it. */
export interface PriceRow {
  readonly variant_id: string;
  readonly title: string;
  readonly published: VersionJson;
  readonly standing: PriceStanding;
  readonly version: number | null;
  readonly availability: Availability | null;
  readonly amount_xof: number | null;
  readonly confirmed_us: string | null;
  /** What Studio's check found, when it took this price down and the shop has said nothing since (FQ120). */
  readonly withdrawn_for: "different_amount" | "unavailable" | null;
  readonly withdrawn_us: string | null;
}

/** Lines in the list's order: by published title in French order, then id. */
const byTitle = (tx: Tx) => tx`title COLLATE app.fr, variant_id COLLATE "C"`;

/**
 * The branch's lines at `now`, for `variantIds` or its whole price list when null, in the list's order: those
 * `rest` selects (a fragment after `WHERE`, on a line's `variant_id` and its published `title`, then any order
 * and limit), before anything else of them is read.
 */
export const priceRows = (
  tx: Tx,
  branchId: string,
  variantIds: readonly string[] | null,
  now: ServerNow,
  rest: postgres.PendingQuery<postgres.Row[]>,
) =>
  tx<PriceRow[]>`
    WITH titled AS (
      SELECT line.*, latest.title
      FROM ${priceLines(
        tx,
        { branches: tx`ARRAY[${branchId}]`, variants: variantIds === null ? null : tx`${variantIds as string[]}` },
        now,
      )} line
      CROSS JOIN LATERAL (SELECT title FROM app.catalog_version WHERE entry_id = line.variant_id AND state = 'published'
                          ORDER BY number DESC LIMIT 1) latest
    ),
    l AS MATERIALIZED (SELECT * FROM titled WHERE ${rest})
    SELECT l.variant_id, l.title, published.version AS published, l.standing, q.version, q.availability,
           q.amount_xof::int4 AS amount_xof,
           (EXTRACT(EPOCH FROM q.confirmed_at) * 1000000)::int8::text AS confirmed_us,
           w.outcome AS withdrawn_for, (EXTRACT(EPOCH FROM w.recorded_at) * 1000000)::int8::text AS withdrawn_us
    FROM l
    LEFT JOIN app.retail_quote q ON q.branch_id = l.branch_id AND q.variant_id = l.variant_id
    LEFT JOIN app.price_check w ON w.price_id = q.id AND w.withdrawn_version = q.version
    CROSS JOIN LATERAL (${versionOf(tx, tx`l.variant_id`, "published")}) published
    ORDER BY l.title COLLATE app.fr, l.variant_id COLLATE "C"
  `;

/** What the shop last said of a line, and whether it counts now. */
export type PriceSaid = Omit<PriceRow, "variant_id" | "title" | "published" | "standing"> & {
  /** Null for a product the branch doesn't sell now: its price counts for nobody, and nothing is wrong with it. */
  readonly standing: PriceStanding | null;
};

/** What a line says of its price, beside its product (the contract's BranchProductPrice). */
export function priceSaid(row: PriceSaid): Record<string, unknown> {
  const confirmed = fromMicros(row.confirmed_us);
  const withdrawn = fromMicros(row.withdrawn_us);
  return {
    version: row.version ?? 0,
    ...(confirmed === null || row.availability === null || row.amount_xof === null
      ? {}
      : {
          availability: row.availability,
          amount_xof: row.amount_xof,
          confirmed_at: contractInstant(confirmed),
          expires_at: contractInstant(quoteExpiresAt(confirmed)),
        }),
    current: row.standing === "current",
    ...(row.standing === "current" || row.standing === null ? {} : { not_current_reason: row.standing }),
    ...(withdrawn === null || row.withdrawn_for === null
      ? {}
      : { withdrawal: { reason: row.withdrawn_for, withdrawn_at: contractInstant(withdrawn) } }),
  };
}

/** A line as the branch's staff read it (the contract's BranchPrice). */
export function priceLine(deps: Deps, row: PriceRow): Record<string, unknown> {
  return { variant: variantCard(row.variant_id, row.published, deps.storage), ...priceSaid(row) };
}

/**
 * What the branch last said of its price for each of these variants, sold new, whether it sells them now or not
 * (./branch-product-page.ts): one it sells with where its price stands at `now`. Of a pack nobody compares yet, the
 * branch has said nothing, so its line has no standing either: the caller knows that its first price is awaited.
 */
export async function pricesSaid(
  tx: Tx,
  branchId: string,
  variantIds: readonly string[],
  now: ServerNow,
): Promise<Map<string, PriceSaid>> {
  const lines = { branches: tx`ARRAY[${branchId}]`, variants: tx`${variantIds as string[]}` };
  const rows = await tx<(PriceSaid & { variant_id: string })[]>`
    SELECT asked.id AS variant_id, l.standing, q.version, q.availability, q.amount_xof::int4 AS amount_xof,
           (EXTRACT(EPOCH FROM q.confirmed_at) * 1000000)::int8::text AS confirmed_us,
           w.outcome AS withdrawn_for, (EXTRACT(EPOCH FROM w.recorded_at) * 1000000)::int8::text AS withdrawn_us
    FROM pg_catalog.unnest(${variantIds as string[]}::text[]) AS asked (id)
    LEFT JOIN ${priceLines(tx, lines, now)} l ON l.variant_id = asked.id
    LEFT JOIN app.retail_quote q ON q.branch_id = ${branchId} AND q.variant_id = asked.id
    LEFT JOIN app.price_check w ON w.price_id = q.id AND w.withdrawn_version = q.version
  `;
  return new Map(rows.map((row) => [row.variant_id, row]));
}

/** The caller as the policy judges them for the branch's prices, at the clock now. A missing branch NOT_FOUND (T7). */
export async function mayPrice(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
  branchId: string,
  hold: boolean,
): Promise<{ readonly person: Person; readonly now: ServerNow } | Refused> {
  const branch = await branchFacts(tx, branchId);
  if (branch === null) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, hold);
    return "refusal" in who ? who : { refusal: "NOT_FOUND" };
  }
  return allowed(deps, tx, request, { action: "branch.capability", branch, capability: "confirm_prices" }, hold);
}

/** The published title of the variant a cursor names, or undefined when it names none. */
async function titleOf(tx: Tx, variantId: string): Promise<string | undefined> {
  const [row] = await tx<{ title: string }[]>`
    SELECT title FROM app.catalog_version
    WHERE entry_id = ${variantId} AND kind = 'variant' AND state = 'published' ORDER BY number DESC LIMIT 1
  `;
  return row?.title;
}

/**
 * A page of the branch's price list (listBranchPrices; M08), by the pack's published title in French order,
 * then id: each followed pack it registered new, active, with what it last said of its price, whether that
 * counts now and if not why; and why none of its prices reaches buyers, when that's so. The cursor is the
 * last line's variant, read again by its title, so a line gone since loses nothing.
 */
export async function listBranchPrices(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const { cursor, limit = PAGE } = request.query as { cursor?: string; limit?: number };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayPrice(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    const title = cursor === undefined || !ID.test(cursor) ? undefined : await titleOf(tx, cursor);
    if (cursor !== undefined && title === undefined) return { invalid: "cursor" };
    const { answer: page, now } = await atOneTime(deps.clock, tx, who.now, async (at) => {
      const rows = await priceRows(
        tx,
        branchId,
        null,
        at,
        tx`(${title === undefined}
            OR (title COLLATE app.fr, variant_id COLLATE "C")
               > (${title ?? ""}::text COLLATE app.fr, ${cursor ?? ""}::text COLLATE "C"))
           ORDER BY ${byTitle(tx)}
           LIMIT ${limit + 1}`,
      );
      return { rows, ahead: rows.some((row) => (fromMicros(row.confirmed_us) ?? 0n) > at.epochMicroseconds) };
    });
    const { rows } = page;
    const items = rows.slice(0, limit);
    const last = rows.length > limit ? items.at(-1) : undefined;
    const hidden = await pricesHidden(tx, branchId);
    return {
      list: {
        branch: await readBranchRef(tx, branchId),
        ...(hidden === null ? {} : { hidden_reason: hidden }),
        items: items.map((row) => priceLine(deps, row)),
        ...(last === undefined ? {} : { next_cursor: last.variant_id }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "branch", "BranchPriceList", answer.list);
}

/**
 * The branch's prices to confirm again (the contract's `prices_to_confirm`; M04): its lines last in stock
 * whose 24 hours have passed, or that Studio's check took down; null while none of its prices can reach
 * buyers. One confirmed after the dashboard's clock was read isn't one to confirm.
 */
export async function pricesToConfirm(tx: Tx, branchId: string, now: ServerNow): Promise<number | null> {
  if ((await pricesHidden(tx, branchId)) !== null) return null;
  const [row] = await tx<{ n: number }[]>`
    SELECT pg_catalog.count(*)::int4 AS n
    FROM ${priceLines(tx, { branches: tx`ARRAY[${branchId}]`, variants: null }, now)} l
    JOIN app.retail_quote q ON q.branch_id = l.branch_id AND q.variant_id = l.variant_id
    WHERE l.standing IN ('expired', 'withdrawn') AND q.availability = 'in_stock'
      AND q.confirmed_at <= ${pgInstant(now.epochMicroseconds)}
  `;
  return row?.n ?? 0;
}

// ---- Confirming.

/** One line as sent: in stock at an amount, or not in stock now, from the version read. */
type Change =
  | {
      readonly availability: "in_stock";
      readonly variant_id: string;
      readonly expected_version: number;
      readonly amount_xof: number;
    }
  | { readonly availability: "unavailable"; readonly variant_id: string; readonly expected_version: number };

/** The branch's price of a pack as its row holds it, under the caller's lock. */
export interface Quote {
  readonly id: string;
  readonly variant_id: string;
  readonly version: number;
  readonly amount_xof: number;
  readonly amount_version: number;
}

/** The branch's prices of these packs, locked whole, in id order (ADR-071). */
export const lockQuotes = (tx: Tx, branchId: string, variantIds: readonly string[]) =>
  tx<Quote[]>`
    SELECT id, variant_id, version, amount_xof::int4 AS amount_xof, amount_version FROM app.retail_quote
    WHERE branch_id = ${branchId} AND variant_id = ANY(${variantIds as string[]})
    ORDER BY id COLLATE "C"
    FOR UPDATE
  `;

/** What a shop says of a line: the change sent, the price it had, and the catalog version it's confirmed on. */
interface Said {
  readonly change: Change;
  readonly before: Quote | undefined;
  readonly catalogVersion: number;
}

/**
 * Writes what the shop says of these lines now: each line, its version, for good, and the events of those in
 * stock. A statement for each, whatever their number: a buyer reserving one of these products waits meanwhile.
 */
export async function say(
  tx: Tx,
  branchId: string,
  lines: readonly Said[],
  by: { readonly personId: string; readonly requestId: string; readonly now: ServerNow },
): Promise<void> {
  if (lines.length === 0) return;
  const confirmed_at = pgInstant(by.now.epochMicroseconds);
  const rows = lines.map(({ change, before, catalogVersion }) => {
    const amount = change.availability === "in_stock" ? change.amount_xof : before?.amount_xof;
    if (amount === undefined) throw new Error("branch-prices: a line never priced has nothing to take down");
    const version = (before?.version ?? 0) + 1;
    return {
      id: before?.id ?? newId("prc"),
      variant_id: change.variant_id,
      version,
      availability: change.availability,
      amount_xof: amount,
      amount_version: before?.amount_xof === amount ? before.amount_version : version,
      catalog_version: catalogVersion,
      confirmed_at,
    };
  });
  const first = rows.filter((row) => row.version === 1).map((row) => ({ ...row, branch_id: branchId }));
  const again = rows.filter((row) => row.version > 1);
  let written = 0;
  if (first.length > 0) written += (await tx`INSERT INTO app.retail_quote ${tx(first)} RETURNING 1`).length;
  if (again.length > 0) {
    const updated = await tx`
      UPDATE app.retail_quote q
      SET version = s.version, availability = s.availability, amount_xof = s.amount_xof,
          amount_version = s.amount_version, catalog_version = s.catalog_version, confirmed_at = s.confirmed_at
      FROM pg_catalog.jsonb_to_recordset(${tx.json(again)})
             AS s (id text, version int4, availability text, amount_xof int8, amount_version int4, catalog_version int4,
                   confirmed_at timestamptz)
      WHERE q.id = s.id
      RETURNING 1
    `;
    written += updated.length;
  }
  if (written !== rows.length) throw new Error("branch-prices: a line's price wasn't written");
  const versions = rows.map((row) => ({
    quote_id: row.id,
    version: row.version,
    availability: row.availability,
    amount_xof: row.amount_xof,
    amount_version: row.amount_version,
    catalog_version: row.catalog_version,
    confirmed_at,
    person_id: by.personId,
    request_id: by.requestId,
  }));
  await tx`INSERT INTO app.retail_quote_version ${tx(versions)}`;
  const priced = rows.filter((row) => row.availability === "in_stock");
  // The alerts they reach are looked for once this is kept, by the worker (./price-alert-jobs.ts).
  if (priced.length > 0) await jobDue(tx, "branch_prices.match", branchId, newId("job"), by.now);
  const [event, ...events] = priced.map((row) => ({
    type: "price.confirmed" as const,
    aggregateType: "retail_quote" as const,
    aggregateId: row.id,
    aggregateVersion: row.version,
    requestId: by.requestId,
    now: by.now,
    payload: { quote_id: row.id, branch_id: branchId, variant_id: row.variant_id },
  }));
  if (event !== undefined) await outbox(tx, event, ...events);
}

/**
 * Confirms the lines the staff member chose (confirmBranchPrices; M08; spec §6), as one command (T54): one
 * pack twice is INVALID_REQUEST naming `prices`; a branch none of whose prices can reach buyers,
 * STATE_CONFLICT, nothing written. Then each row on its own, in the order sent: `not_followed`,
 * `not_registered`, `version_conflict`, or confirmed, every one at the same server's time (T1, T2). The
 * answer reads each line again after the writes.
 */
export async function confirmBranchPrices(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const { prices } = request.body as { prices: Change[] };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  // Without a key or under one reused: the policy first, so a caller who can't see the branch learns nothing (T7).
  const mayReplay = async (tx: Tx) => {
    const who = await mayPrice(deps, tx, request, branchId, false);
    return "refusal" in who ? who : undefined;
  };
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    if (refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "confirmBranchPrices",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay,
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a caller it refuses holds nothing; again after the locks (T54).
    const first = await mayPrice(deps, tx, request, branchId, false);
    if ("refusal" in first) return first;
    const variantIds = prices.map((price) => price.variant_id);
    if (new Set(variantIds).size !== variantIds.length) {
      return { refusal: "INVALID_REQUEST", facts: { param: "prices" } };
    }
    await lockVariants(tx, variantIds, "share");
    await tx`
      SELECT 1 FROM app.daily_pack WHERE variant_id = ANY(${variantIds}) ORDER BY variant_id COLLATE "C" FOR SHARE
    `;
    const registered = await tx<{ variant_id: string }[]>`
      SELECT variant_id FROM app.branch_product
      WHERE branch_id = ${branchId} AND variant_id = ANY(${variantIds}) AND condition = 'new' AND state = 'active'
      ORDER BY id COLLATE "C"
      FOR NO KEY UPDATE
    `;
    const quotes = await lockQuotes(tx, branchId, variantIds);
    const who = await mayPrice(deps, tx, request, branchId, true);
    if ("refusal" in who) return who;
    if ((await pricesHidden(tx, branchId)) !== null) return { refusal: "STATE_CONFLICT" };
    const compared = await comparedPacks(tx, variantIds);
    const sold = new Set(registered.map((row) => row.variant_id));
    const held = new Map(quotes.map((quote) => [quote.variant_id, quote]));
    const refusals = new Map<string, Refusal>();
    const said: Said[] = [];
    for (const price of prices) {
      const before = held.get(price.variant_id);
      const catalogVersion = compared.get(price.variant_id);
      if (catalogVersion === undefined) refusals.set(price.variant_id, "not_followed");
      else if (!sold.has(price.variant_id)) refusals.set(price.variant_id, "not_registered");
      else if (price.expected_version !== (before?.version ?? 0)) refusals.set(price.variant_id, "version_conflict");
      else said.push({ change: price, before, catalogVersion });
    }
    await say(tx, branchId, said, { personId: who.person.userId, requestId: request.id, now: who.now });
    const rows = await priceRows(tx, branchId, variantIds, who.now, tx`true`);
    const lines = new Map(rows.map((row) => [row.variant_id, priceLine(deps, row)]));
    const results = variantIds.map((variantId) => {
      const line = lines.get(variantId);
      const reason = refusals.get(variantId);
      if (reason === undefined) {
        if (line === undefined) throw new Error("branch-prices: a line just confirmed has left the list");
        return { outcome: "confirmed", variant_id: variantId, price: line };
      }
      return {
        outcome: "refused",
        variant_id: variantId,
        reason,
        ...(line === undefined ? {} : { price: line }),
      };
    });
    return {
      ok: {
        status: 201,
        audience: "branch",
        schema: "BranchPriceResults",
        value: {
          branch: await readBranchRef(tx, branchId),
          results,
          server_time: contractInstant(who.now.epochMicroseconds),
        },
        now: who.now,
      },
    };
  });
}
