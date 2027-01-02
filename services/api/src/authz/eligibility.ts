// The eligibility predicate's one caller (cat §8.1 to §8.3; T6, T7, T65; ADR-045;
// docs/plans/stage-2-registrations.md section 6). Whether a branch may see or answer a demand is the
// database's `app.eligible` (db/migrations/0019_eligibility.sql), written once over cat §8.1's terms;
// this module is the only code that asks it, and no route, job, match, notification or count
// re-implements a term. Slices 3 and 4 ask it at every demand surface (dispatch, Demandes, a request's
// detail and photos, notification payloads, an offer's draft and submission); an ineligible branch then
// answers NOT_FOUND, exactly like a missing object (T7).
//
// A request may reach a category's shops (ADR-094): one sent for a product no shop of its zones had, or for a product
// its buyer describes in their own words. The same predicate then takes any registration of a product of that category
// too, and nothing else of it changes (db/migrations/0109).
//
// It covers Trouve-moi ça's demand (a request: the `requests` switch and the `answer_requests` activity), Demander le
// prix's (a price asked for: `daily_prices` and `confirm_daily_prices`; db/migrations/0051) and a Plan d'achat's
// (`buying_plans`, and `offer_plans`, which Plans d'offre ask for; db/migrations/0122), the demand naming its feature.
//
// It reads at the caller's statement time and takes no lock. A command that acts on the answer takes its
// locks first, in T24's order (ADR-053: the registration after the catalog variant), and asks after them,
// so a pause, an archive or a merge committed meanwhile is seen.

import type postgres from "postgres";

/** The conditions a demand accepts (the contract's IntentCondition). */
export type AcceptedCondition = "new" | "used" | "either";

/**
 * One requirement as a request keeps it (the contract's Requirement: its key, type and value, how it
 * matters, and for a number the comparison its category's schema gave it). Only `required` ones are
 * terms; a preferred one is shown, never a filter (cat §8.1; ai §5.2).
 */
export type DemandRequirement =
  | { readonly type: "choice"; readonly key: string; readonly value: string; readonly importance: Importance }
  | { readonly type: "boolean"; readonly key: string; readonly value: boolean; readonly importance: Importance }
  | {
      readonly type: "number";
      readonly key: string;
      readonly value: number;
      readonly importance: Importance;
      readonly comparison: "equal" | "at_least" | "at_most";
    };
type Importance = "required" | "preferred";

/** A demand's terms, as the predicate reads them. */
export interface Demand {
  /** Whose demand it is, for the switch and the activity it needs: a request's unless it says otherwise. */
  readonly feature?: "requests" | "daily_prices" | "buying_plans";
  /**
   * The catalog entry it names: a published family or exact variant (a merged variant reads as what it became). Null
   * for a request in its buyer's own words, which names a category instead.
   */
  readonly entryId: string | null;
  /** The category whose shops it reaches too (ADR-094): none unless it says so. */
  readonly categoryId?: string | null;
  readonly requirements: readonly DemandRequirement[];
  readonly condition: AcceptedCondition;
  /** The zones it accepts: a request's Mes zones when published, with the zones it adds. */
  readonly zoneIds: readonly string[];
  /** Whether it's open to offers now (a request `active`; slice 3 says which states are). */
  readonly open: boolean;
}

/**
 * Whether `branchId` may see and answer the demand now (cat §8.1). False for a branch or an entry that
 * isn't there. The ids are ones the contract has checked: one outside `app.id`'s form is an error.
 */
export async function isEligible(tx: postgres.TransactionSql, branchId: string, demand: Demand): Promise<boolean> {
  const [row] = await tx<{ eligible: boolean }[]>`
    SELECT app.eligible(${branchId}, ${demand.entryId}, ${tx.json(requirementsOf(demand))},
                        ${demand.condition}, ${[...demand.zoneIds]}::text[], ${demand.open},
                        ${demand.feature ?? "requests"}, ${demand.categoryId ?? null}) IS TRUE AS eligible`;
  return row?.eligible === true;
}

/**
 * The branch's registrations that satisfy the demand now (`app.matching_registrations`, whose existence is
 * the predicate itself), in code-point order of their ids: those of the product it names, and those of the
 * category it reaches. None when the predicate doesn't admit the branch, whatever term fails.
 */
export async function matchingRegistrations(
  tx: postgres.TransactionSql,
  branchId: string,
  demand: Demand,
): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    SELECT m.id
    FROM app.matching_registrations(${branchId}, ${demand.entryId}, ${tx.json(requirementsOf(demand))},
                                    ${demand.condition}, ${[...demand.zoneIds]}::text[], ${demand.open},
                                    ${demand.feature ?? "requests"}, ${demand.categoryId ?? null}) AS m (id)
    ORDER BY m.id COLLATE "C"`;
  return rows.map((row) => row.id);
}

/** What the predicate takes from one branch for a request: nothing when it doesn't admit the branch. */
export interface Matches {
  /** The product asked for; for a request in its buyer's words, any of its category. */
  readonly exact: readonly string[];
  /** The other products of the category it reaches, when it names a product too: an alternative at best (FQ82). */
  readonly others: readonly string[];
}

/** Whether the predicate admits the branch: exactly when it takes one of its registrations. */
export const admits = (matches: Matches | undefined): boolean =>
  matches !== undefined && (matches.exact.length > 0 || matches.others.length > 0);

/** What the predicate takes from `branchId` for a request's terms now, each in code-point order of the ids. */
export async function requestMatches(tx: postgres.TransactionSql, branchId: string, demand: Demand): Promise<Matches> {
  const taken = await matchingRegistrations(tx, branchId, demand);
  if (taken.length === 0 || demand.entryId === null || (demand.categoryId ?? null) === null) {
    return { exact: taken, others: [] };
  }
  const exact = new Set(await matchingRegistrations(tx, branchId, { ...demand, categoryId: null }));
  return { exact: taken.filter((id) => exact.has(id)), others: taken.filter((id) => !exact.has(id)) };
}

/** A branch and a request, as `currentMatches` asks of them. */
export interface BranchRequest {
  readonly branchId: string;
  readonly intentId: string;
}

/**
 * For each branch and request asked, what the predicate takes from the branch for the request's current
 * revision's terms now, read as if the request were open (`app.matching_registrations`, the predicate's
 * own; `requestMatches`): whether an offer from one of them still answers the request (slice 4; T26, FQ69). None
 * for a pair the predicate doesn't admit, whatever term fails or whether the request exists. Keyed by `pairKey`,
 * each in code-point order of the registrations' ids.
 */
export async function currentMatches(
  tx: postgres.TransactionSql,
  asked: readonly BranchRequest[],
): Promise<Map<string, Matches>> {
  if (asked.length === 0) return new Map();
  const rows = await tx<{ branch_id: string; intent_id: string; id: string; exact: boolean }[]>`
    SELECT asked.branch_id, asked.intent_id, m.id, named.ids IS NULL OR m.id = ANY (named.ids) AS exact
    FROM ROWS FROM (pg_catalog.unnest(${asked.map((one) => one.branchId)}::text[]),
                   pg_catalog.unnest(${asked.map((one) => one.intentId)}::text[]))
      AS asked (branch_id, intent_id)
    JOIN app.intent i ON i.id = asked.intent_id
    JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = i.revision
    CROSS JOIN LATERAL (SELECT ARRAY(SELECT z.zone_id::text FROM app.intent_zone z WHERE z.intent_id = i.id) AS ids) zone
    -- The product's own, apart, for a request that names one and reaches a category's shops too.
    CROSS JOIN LATERAL (
      SELECT CASE WHEN r.entry_id IS NOT NULL AND r.category_id IS NOT NULL
                  THEN ARRAY(SELECT n.id::text FROM app.matching_registrations(
                    asked.branch_id::app.id, r.entry_id, r.requirements, r.condition, zone.ids, true, 'requests',
                    NULL) AS n (id)) END AS ids
    ) named
    CROSS JOIN LATERAL app.matching_registrations(
      asked.branch_id::app.id, r.entry_id, r.requirements, r.condition, zone.ids, true, 'requests',
      r.category_id) AS m (id)
    ORDER BY m.id COLLATE "C"`;
  const matches = new Map<string, { exact: string[]; others: string[] }>();
  for (const row of rows) {
    const key = pairKey({ branchId: row.branch_id, intentId: row.intent_id });
    const held = matches.get(key) ?? { exact: [], others: [] };
    (row.exact ? held.exact : held.others).push(row.id);
    matches.set(key, held);
  }
  return matches;
}

/** `currentMatches`' key for a branch and a request. */
export const pairKey = (pair: BranchRequest): string => `${pair.branchId} ${pair.intentId}`;

/** An open request the predicate admits a branch to: its id, its routing, its current revision and version. */
export interface AdmittedIntent {
  readonly intentId: string;
  readonly routing: number;
  readonly revision: number;
  readonly version: number;
}

/**
 * The open requests the predicate admits `branchId` to at `at` (a database instant: the server's clock,
 * T1), among `only` when given (Demandes' list, detail and report; a registration's dispatch): a request
 * active and unexpired, reaching the branch's zone, whose current revision's terms admit the branch. A request it
 * doesn't admit is left out, the same whatever term fails or whether it exists (T7). In code-point order of the
 * requests' ids. The predicate is asked once for each different set of terms, not for each request: every request here
 * accepts the branch's own zone, which is all that the predicate reads of a demand's zones. For the planner: each step
 * is materialized, or the predicate is asked of every request first.
 */
export async function admittedIntents(
  tx: postgres.TransactionSql,
  branchId: string,
  at: string,
  only?: readonly string[],
): Promise<AdmittedIntent[]> {
  const rows = await tx<{ id: string; routing: number; revision: number; version: number }[]>`
    WITH reaching AS MATERIALIZED (
      SELECT i.id, i.routing, i.revision, i.version, b.zone_id, r.requirements, r.condition,
             COALESCE(r.entry_id::text, '') AS entry, COALESCE(r.category_id::text, '') AS category
      FROM app.branch b
      JOIN app.intent_zone reach ON reach.zone_id = b.zone_id
      JOIN app.intent i ON i.id = reach.intent_id
      JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = i.revision
      WHERE b.id = ${branchId}
        AND (${only === undefined} OR i.id = ANY (${[...(only ?? [])]}::text[]))
        AND app.intent_state(i.state, i.expires_at, i.reserved_until, ${at}) = 'active'
    ),
    terms AS MATERIALIZED (SELECT DISTINCT zone_id, entry, category, requirements, condition FROM reaching),
    admitted AS MATERIALIZED (
      SELECT t.entry, t.category, t.requirements, t.condition FROM terms t
      WHERE app.eligible(${branchId}, NULLIF(t.entry, ''), t.requirements, t.condition, ARRAY[t.zone_id]::text[], true,
                         'requests', NULLIF(t.category, '')) IS TRUE
    )
    SELECT o.id, o.routing, o.revision, o.version
    FROM reaching o JOIN admitted USING (entry, category, requirements, condition)
    ORDER BY o.id COLLATE "C"`;
  return rows.map((row) => ({ intentId: row.id, routing: row.routing, revision: row.revision, version: row.version }));
}

/** A piece of a statement. */
type Term = postgres.PendingQuery<postgres.Row[]>;

/**
 * The branches in `zones` that have something a demand for `entry` or `category` (either may be null) could take, as SQL
 * to read from: `branch_id`, each once. A registration in use of the product named, of what it became, of one of its
 * family, or under the category. Only what the predicate is asked of, never its answer: it may say no to any of them, and
 * whatever `app.matching_registrations` comes to admit has to be in here too, or its shop would be passed over in silence
 * (tests/src/authz/eligibility.test.ts asks both ways each time). Asked of every shop of the zones, the predicate took
 * seconds over thousands of them. For the planner: the last step is materialized, or the predicate is asked first.
 */
const couldAnswer = (
  tx: postgres.TransactionSql,
  entry: Term,
  category: Term,
  zones: readonly string[],
): postgres.PendingQuery<postgres.Row[]> => tx`
  (WITH RECURSIVE became (id) AS (
     SELECT v.id::text FROM app.variant v WHERE v.id = ${entry}
     UNION
     SELECT v.merged_into::text FROM app.variant v JOIN became b ON v.id = b.id WHERE v.merged_into IS NOT NULL
   ),
   under (id) AS (
     SELECT c.id::text FROM app.category c WHERE c.id = ${category}
     UNION
     SELECT c.id::text FROM app.category c JOIN under u ON c.parent_id = u.id
   ),
   answering AS MATERIALIZED (
     SELECT b.id FROM became b
     UNION
     SELECT e.id::text FROM app.catalog_entry e WHERE e.family_id = ${entry}
     UNION
     SELECT e.id::text FROM app.catalog_entry e WHERE e.category_id IN (SELECT u.id FROM under u)
   ),
   listing AS MATERIALIZED (
     SELECT DISTINCT r.branch_id
     FROM answering a
     JOIN app.branch_product r ON r.variant_id = a.id AND r.state = 'active' AND r.availability <> 'unavailable'
     JOIN app.branch b ON b.id = r.branch_id AND b.zone_id = ANY (${[...zones]}::text[])
   )
   SELECT branch_id FROM listing)`;

/**
 * Every branch eligible for the demand now, in code-point order of their ids (T24's order, for a command
 * that locks them next): of the branches that could answer (`couldAnswer`), those the predicate admits (T65).
 */
export async function eligibleBranches(tx: postgres.TransactionSql, demand: Demand): Promise<string[]> {
  const zones = [...demand.zoneIds];
  const category = demand.categoryId ?? null;
  const rows = await tx<{ id: string }[]>`
    SELECT c.branch_id AS id
    FROM ${couldAnswer(tx, tx`${demand.entryId}::text`, tx`${category}::text`, zones)} c
    WHERE app.eligible(c.branch_id, ${demand.entryId}, ${tx.json(requirementsOf(demand))}, ${demand.condition},
                       ${zones}::text[], ${demand.open}, ${demand.feature ?? "requests"}, ${category}) IS TRUE
    ORDER BY c.branch_id COLLATE "C"`;
  return rows.map((row) => row.id);
}

/** What every buyer asking for a pack's price asks for alike (B12; FQ108: new goods alone). */
const PRICE_TERMS = { feature: "daily_prices", requirements: [], condition: "new" } as const;

/** The demand of a buyer asking for a pack's price in these zones, while Le Prix du Jour compares it. */
export const priceDemand = (variantId: string, zoneIds: readonly string[], compared: boolean): Demand => ({
  ...PRICE_TERMS,
  entryId: variantId,
  zoneIds,
  open: compared,
});

/** The same demand on a statement's own columns: whether the predicate admits `branch` to it, as a term of SQL. */
const admitsToPrice = (
  tx: postgres.TransactionSql,
  asked: { readonly branch: Term; readonly pack: Term; readonly zone: Term; readonly open: Term },
): Term => tx`
  app.eligible(${asked.branch}, ${asked.pack}, ${tx.json([...PRICE_TERMS.requirements])}, ${PRICE_TERMS.condition},
               ARRAY[${asked.zone}]::text[], ${asked.open}, ${PRICE_TERMS.feature}) IS TRUE`;

/**
 * Whether an answer `branch` gave about `pack` still has its shop behind it, as a term of SQL on a statement's own
 * columns: the predicate, for a buyer asking in the branch's zone (T65). As with an offer (cat §5.3), a shop that
 * paused the product, marked it unavailable or was suspended no longer proposes it. A pack Studio stopped following
 * can't be asked for any more, but an answer given before holds for its time (the contract's PriceInquiryState).
 */
export const answerStands = (
  tx: postgres.TransactionSql,
  given: { readonly branch: Term; readonly pack: Term },
): Term =>
  admitsToPrice(tx, {
    ...given,
    zone: tx`(SELECT b.zone_id FROM app.branch b WHERE b.id = ${given.branch})`,
    open: tx`true`,
  });

/**
 * The prices buyers ask for that the predicate admits `branchId` to, as SQL to read from: `id`, `pack` (what its
 * variant reads as now), `asked_at` and `expires_at`, those asked by `at` (a database instant: the server's
 * clock, T1). Open ones, and with `ended` those whose time has passed too, read as if they were open, or with
 * `answered` those of them the branch's own answer to still holds; `only` one when given. The predicate is asked
 * once for each pack: every question asked in the branch's zone accepts that zone, and nothing else in its terms
 * differs from one buyer to the next. For the planner: `packs` is materialized, or the predicate is asked of
 * every question first; and a term that doesn't apply is left out, not switched off by a value, or the plan kept
 * for every value reads every question ever asked.
 */
export const admittedInquiries = (
  tx: postgres.TransactionSql,
  branchId: string,
  at: string,
  which: { readonly only?: string; readonly ended?: boolean; readonly answered?: boolean } = {},
): postgres.PendingQuery<postgres.Row[]> => tx`
  (WITH asked AS MATERIALIZED (
     SELECT i.id, app.variant_now(i.variant_id) AS pack, i.asked_at, i.expires_at, z.zone_id
     FROM app.branch b
     JOIN app.price_inquiry_zone z ON z.zone_id = b.zone_id
     JOIN app.price_inquiry i ON i.id = z.inquiry_id
     WHERE b.id = ${branchId} AND i.asked_at <= ${at}
       ${
         which.ended === true
           ? tx``
           : which.answered === true
             ? // An answer is given before its question ends: one that still holds has a question that ended within the day.
               tx`AND z.expires_at > ${at}::timestamptz - interval '24 hours'
                  AND (z.expires_at > ${at}
                       OR EXISTS (SELECT FROM app.price_answer a
                                  WHERE a.inquiry_id = i.id AND a.branch_id = b.id AND a.state = 'held'
                                    AND a.answered_at > ${at}::timestamptz - interval '24 hours'))`
             : tx`AND z.expires_at > ${at}`
       }
       ${which.only === undefined ? tx`` : tx`AND i.id = ${which.only}`}
   ),
   packs AS MATERIALIZED (SELECT DISTINCT pack, zone_id FROM asked),
   admitted AS MATERIALIZED (
     SELECT p.pack FROM packs p
     WHERE ${admitsToPrice(tx, {
       branch: tx`${branchId}`,
       pack: tx`p.pack`,
       zone: tx`p.zone_id`,
       open: tx`app.pack_compared(p.pack)`,
     })}
   )
   SELECT a.id, a.pack, a.asked_at, a.expires_at FROM asked a JOIN admitted USING (pack))`;

/**
 * For each entry, how many branches in `zoneIds` the predicate admits for a demand that names it, accepts
 * either condition and requires no attribute (the contract's countCatalogRegistrations). For an exact
 * variant that is the real eligible branches; for a family, the potentially matching coverage before the
 * buyer's requirements and condition, which ai §7.3 lets B05 and B07 show labelled as such, and which
 * previewIntent (slice 3) narrows to the request's own count. The branch-side terms (merchant, switches, zone, an active registration not marked
 * unavailable, of a variant its catalog still publishes, in a condition its latest version allows),
 * counted from records and naming no branch (T73). An id that names no published entry, or an archived
 * one (a merged variant included: a new request names what it became, `CatalogVariantRef`), counts zero,
 * the same whatever the reason (T7). Answers in the order asked.
 */
export async function registrationCounts(
  tx: postgres.TransactionSql,
  entryIds: readonly string[],
  zoneIds: readonly string[],
): Promise<{ entryId: string; registrations: number }[]> {
  const zones = [...zoneIds];
  const rows = await tx<{ entry_id: string; registrations: number }[]>`
    SELECT asked.id AS entry_id,
           CASE WHEN EXISTS (
                  SELECT 1 FROM app.catalog_entry e
                  WHERE e.id = asked.id AND e.archived_at IS NULL
                    AND EXISTS (SELECT 1 FROM app.catalog_version cv
                                WHERE cv.entry_id = e.id AND cv.state = 'published'))
                THEN (SELECT pg_catalog.count(*)::int
                      FROM ${couldAnswer(tx, tx`asked.id`, tx`NULL::text`, zones)} c
                      WHERE app.eligible(c.branch_id, asked.id, '[]'::jsonb, 'either', ${zones}::text[], true) IS TRUE)
                ELSE 0
           END AS registrations
    FROM pg_catalog.unnest(${[...entryIds]}::text[]) WITH ORDINALITY AS asked (id, place)
    ORDER BY asked.place`;
  return rows.map((row) => ({ entryId: row.entry_id, registrations: row.registrations }));
}

/** A Plan d'achat's demand, as its feature: its own switch, and the activity Plans d'offre ask for. */
const PLANS = "buying_plans";

/**
 * The Plans d'achat the predicate admits `branchId` to at `at` (a database instant: the server's clock, T1), as SQL to
 * read from: `id`, and `ends_at`; `only` one when given (M23; spec §8; T65). One that's open then, in the branch's zone,
 * whose terms it meets: a plan's details are all required, which is how the database reads one that says no importance, and
 * it never reaches a category's shops. The predicate is asked once for each different set of terms.
 *
 * What the branch lists is where the reading starts, with what each product was called before a merge and the family it's
 * in, so that a city's other plans cost nothing: it only leaves out plans the predicate would refuse. For the planner:
 * each step is materialized, or the predicate is asked of every plan first; and « open at » (app.buying_plan_state) is
 * written out, so that the ended plans of its products are passed over without a call for each.
 */
export const admittedBuyingPlans = (
  tx: postgres.TransactionSql,
  branchId: string,
  at: string,
  only?: string,
): postgres.PendingQuery<postgres.Row[]> => tx`
  (WITH RECURSIVE listed (id) AS (
     SELECT r.variant_id::text FROM app.branch_product r
     WHERE r.branch_id = ${branchId} AND r.state = 'active' AND r.availability <> 'unavailable'
     UNION
     SELECT v.id::text FROM listed l JOIN app.variant v ON v.merged_into = l.id
   ),
   named AS MATERIALIZED (
     SELECT l.id FROM listed l
     UNION
     SELECT e.family_id::text FROM listed l JOIN app.catalog_entry e ON e.id = l.id WHERE e.family_id IS NOT NULL
   ),
   reaching AS MATERIALIZED (
     SELECT p.id, p.ends_at, p.entry_id::text AS entry, p.condition, p.details, b.zone_id
     FROM app.branch b
     CROSS JOIN named n
     JOIN app.buying_plan p ON p.entry_id = n.id
     JOIN app.buying_plan_zone z ON z.buying_plan_id = p.id AND z.zone_id = b.zone_id
     WHERE b.id = ${branchId} AND p.state = 'open' AND p.ends_at > ${at}
       ${only === undefined ? tx`` : tx`AND p.id = ${only}`}
   ),
   terms AS MATERIALIZED (SELECT DISTINCT entry, condition, details, zone_id FROM reaching),
   admitted AS MATERIALIZED (
     SELECT t.entry, t.condition, t.details FROM terms t
     WHERE app.eligible(${branchId}, t.entry, t.details, t.condition,
                        ARRAY[t.zone_id]::text[], true, ${PLANS}, NULL) IS TRUE
   )
   SELECT r.id, r.ends_at FROM reaching r JOIN admitted USING (entry, condition, details))`;

/**
 * The branch's registrations that are what the Plan d'achat `id` asks for (`app.matching_registrations`), the predicate
 * asked of it alone: none when it doesn't admit the branch, whatever term fails or whether the plan exists (T7). In
 * code-point order of their ids.
 */
export async function buyingPlanMatches(
  tx: postgres.TransactionSql,
  branchId: string,
  id: string,
  at: string,
): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    SELECT m.id
    FROM app.buying_plan p
    CROSS JOIN LATERAL app.matching_registrations(
      ${branchId}::app.id, p.entry_id, p.details, p.condition,
      ARRAY(SELECT z.zone_id::text FROM app.buying_plan_zone z WHERE z.buying_plan_id = p.id),
      app.buying_plan_state(p.state, p.ends_at, ${at}) = 'open', ${PLANS}, NULL) AS m (id)
    WHERE p.id = ${id}
    ORDER BY m.id COLLATE "C"`;
  return rows.map((row) => row.id);
}

/** The requirements as the database reads them (app.meets_requirements). */
function requirementsOf(demand: Demand): postgres.JSONValue {
  return demand.requirements.map((requirement) => ({ ...requirement }));
}
