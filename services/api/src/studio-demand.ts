// S13's demand pages (the contract's listStudioUnmetSearches and getStudioCatalogMeasures; ai §17's "Unmet
// catalog demand"; cat §3.1, §13.3; FQ94, FQ102; T1, T6, T9, T13, T65, T68; db/migrations/0044;
// docs/plans/stage-2a-studio-ai.md section 4): this month's searches that found nothing published, by
// category and term, for the admin and support; and the catalog's measures over a period, as counts, for the
// admin. Both read only and name no one: a term is listed once three accounts searched it, and no answer
// says how many did. Nothing is created from either: the founder decides in the catalog's editor (T67).

import { OPERATIONS } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { FEWEST_ACCOUNTS } from "./ai/unmet.ts";
import { periodBounds, type UsagePeriod } from "./ai/usage.ts";
import { problem } from "./answers.ts";
import { GUEST } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, dayOf, fromMicros, pgInstant } from "./time/instants.ts";

const rolesOf = (id: string) => OPERATIONS.find((op) => op.id === id)?.studioRoles ?? [];
const UNMET_ROLES = rolesOf("listStudioUnmetSearches");
const MEASURES_ROLES = rolesOf("getStudioCatalogMeasures");

/** The cursor: the last term's key, a keyed hash of its month, category and words, never the words themselves. */
const CURSOR = /^[0-9a-f]{64}$/u;

function refusalOf(request: FastifyRequest, roles: typeof UNMET_ROLES, now: ServerNow) {
  const decision = decide(request.authenticated?.actor ?? GUEST, { action: "studio.call", roles }, now);
  return decision.allowed ? undefined : decision.refusal;
}

/** A term this month's searches list. */
interface ListedRow {
  readonly key: string;
  readonly term: string;
  readonly searches: string;
  readonly last_day: string;
  readonly category_id: string | null;
  readonly category_name: string | null;
  readonly parent_id: string | null;
}

/** S13 / Recherches sans résultat: by count, then the latest day, then term, then category. */
export async function listStudioUnmetSearches(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { category_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const refusal = refusalOf(request, UNMET_ROLES, now);
    if (refusal !== undefined) return { refusal };
    const month = periodBounds("this_month", now.epochMicroseconds);
    const category = query.category_id ?? null;
    const listed = tx`
      SELECT t.category_id, t.term, count(*) AS searches, max(u.day) AS last_day,
             pg_catalog.encode(t.key, 'hex') AS key
      FROM app.unmet_term t JOIN app.unmet_search u ON u.term_key = t.key
      WHERE t.month = ${dayOf(month.fromUs)}::date AND t.term IS NOT NULL
        AND (${category}::text IS NULL OR t.category_id IN (
               SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
               WHERE ${category} IN (c.id, c.parent_id, up.parent_id)))
      GROUP BY t.key
      HAVING count(DISTINCT u.account) >= ${FEWEST_ACCOUNTS}`;
    // Where each stands: the most searched first, the latest day first, then by term and category.
    const place = (row: postgres.Fragment) => tx`
      -${row}.searches, DATE '2000-01-01' - ${row}.last_day, ${row}.term COLLATE "C",
      COALESCE(${row}.category_id, '') COLLATE "C"`;
    if (query.cursor !== undefined) {
      // The term it names, where it stands now; one that isn't listed any more names nothing.
      const [from] = CURSOR.test(query.cursor)
        ? await tx`WITH listed AS (${listed}) SELECT 1 FROM listed WHERE key = ${query.cursor}`
        : [];
      if (from === undefined) return { invalid: "cursor" } as const;
    }
    const rows = await tx<ListedRow[]>`
      WITH listed AS (${listed})
      SELECT l.key, l.term, l.searches::text AS searches, to_char(l.last_day, 'YYYY-MM-DD') AS last_day,
             c.id AS category_id, c.name AS category_name, c.parent_id
      FROM listed l LEFT JOIN app.category c ON c.id = l.category_id
      WHERE ${query.cursor === undefined} OR (${place(tx`l`)})
              > (SELECT ${place(tx`f`)} FROM listed f WHERE f.key = ${query.cursor ?? ""})
      ORDER BY ${place(tx`l`)}
      LIMIT ${limit + 1}`;
    return { now, rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const shown = answer.rows.slice(0, limit);
  const last = answer.rows.length > limit ? shown.at(-1) : undefined;
  return send(reply, 200, "studio", "StudioUnmetSearchPage", {
    items: shown.map((row) => ({
      ...(row.category_id === null
        ? {}
        : {
            category: {
              id: row.category_id,
              name: row.category_name,
              ...(row.parent_id === null ? {} : { parent_id: row.parent_id }),
            },
          }),
      term: row.term,
      searches: Number(row.searches),
      last_searched_on: row.last_day,
    })),
    ...(last === undefined ? {} : { next_cursor: last.key }),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}

/** What the measures' statement answers: counts, and the oldest submission's instant. */
interface MeasuresRow {
  readonly published_entries: number;
  readonly registered_entries: number;
  readonly selection_sessions: number;
  readonly selection_completed: number;
  readonly unmet_searches: number;
  readonly submissions_open: number;
  readonly oldest_us: string | null;
  readonly duplicates_merged: number;
  readonly irrelevant_reports: number;
  readonly eligibility_denials: number;
}

/**
 * S13 / Catalogue et demande. As they stand now: the published entries, archived ones left out; those of
 * them registered at a branch whose merchant is verified and whose zone and locality are open; and the
 * submissions waiting for Studio, the shops' proposals and the buyers' suggestions, as the Bureau's queue
 * counts them. Over the period: Mes produits' sessions started, and those of them that ended in a
 * registration, a product of the session's last list registered at its branch while the session lived, until
 * it expired or was let go (read from what is kept already: a registration doesn't name the session it came
 * from; one a merge moved to another variant is still the listed one's); the unmet searches; the variants
 * merged; the reports of a request as not for the shop; the attempts the predicate refused.
 */
export async function getStudioCatalogMeasures(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { period } = request.query as { period: UsagePeriod };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const refusal = refusalOf(request, MEASURES_ROLES, now);
    if (refusal !== undefined) return { refusal };
    const bounds = periodBounds(period, now.epochMicroseconds);
    const from = pgInstant(bounds.fromUs);
    const to = pgInstant(bounds.toUs);
    // A period starts at a day's 00:00; the days counted end with the one its last instant is in.
    const days = tx`BETWEEN ${dayOf(bounds.fromUs)}::date AND ${dayOf(bounds.toUs - 1n)}::date`;
    const [row] = await tx<MeasuresRow[]>`
      WITH waiting AS (
        SELECT created_at FROM app.catalog_proposal WHERE status = 'submitted'
        UNION ALL
        SELECT created_at FROM app.catalog_suggestion WHERE status = 'submitted'
      ),
      session AS (
        SELECT s.branch_id, s.candidates, s.created_at,
               CASE WHEN s.status IN ('discarded', 'failed') THEN s.updated_at ELSE s.expires_at END AS ended_at
        FROM app.ai_session s
        WHERE s.mode = 'merchant_product_selection'
          AND s.created_at >= ${from}::timestamptz AND s.created_at < ${to}::timestamptz
      )
      SELECT
        (SELECT count(*)::int FROM app.catalog_search) AS published_entries,
        (SELECT count(*)::int FROM app.catalog_search s
         WHERE s.kind = 'variant' AND EXISTS (
           SELECT 1 FROM app.branch_product r
           JOIN app.branch b ON b.id = r.branch_id
           JOIN app.verification m ON m.merchant_id = b.merchant_id AND m.status IN ('approved', 'restricted')
           JOIN app.zone z ON z.id = b.zone_id AND z.active
           JOIN app.locality l ON l.id = b.locality_id AND l.active
           WHERE r.variant_id = s.entry_id AND r.state = 'active')) AS registered_entries,
        (SELECT count(*)::int FROM session) AS selection_sessions,
        (SELECT count(*)::int FROM session s
         WHERE EXISTS (
           WITH RECURSIVE listed (id) AS (
             SELECT (each.shown ->> 'entry_id')::text FROM pg_catalog.jsonb_array_elements(s.candidates) AS each (shown)
             UNION
             SELECT v.merged_into::text FROM listed l JOIN app.variant v ON v.id = l.id WHERE v.merged_into IS NOT NULL
           )
           SELECT 1 FROM app.branch_product r JOIN listed l ON l.id = r.variant_id
           WHERE r.branch_id = s.branch_id AND r.registered_at >= s.created_at AND r.registered_at < s.ended_at)
        ) AS selection_completed,
        (SELECT count(*)::int FROM app.unmet_search u WHERE u.day ${days}) AS unmet_searches,
        (SELECT count(*)::int FROM waiting) AS submissions_open,
        (SELECT (EXTRACT(EPOCH FROM min(created_at)) * 1000000)::int8::text FROM waiting) AS oldest_us,
        (SELECT count(*)::int FROM app.variant_merge m
         WHERE m.merged_at >= ${from}::timestamptz AND m.merged_at < ${to}::timestamptz) AS duplicates_merged,
        (SELECT count(*)::int FROM app.irrelevant_report x
         WHERE x.created_at >= ${from}::timestamptz AND x.created_at < ${to}::timestamptz) AS irrelevant_reports,
        (SELECT count(*)::int FROM app.eligibility_denial d WHERE d.day ${days}) AS eligibility_denials`;
    if (row === undefined) throw new Error("studio-demand: the measures answered no row");
    return { now, row };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const { oldest_us: oldestUs, ...counts } = answer.row;
  const oldest = fromMicros(oldestUs);
  return send(reply, 200, "studio", "StudioCatalogMeasures", {
    period,
    ...counts,
    ...(oldest === null ? {} : { oldest_submission_at: contractInstant(oldest) }),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}
