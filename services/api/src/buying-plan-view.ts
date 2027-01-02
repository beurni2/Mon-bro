// What a Plan d'achat shows, as everyone reads it and as whoever is in it does (the contract's BuyingPlanSummary,
// BuyingPlan and MyBuyingPlan; B15, B32, B33, W04; spec §7, §8, §29; T1, T9, T12, T16, T28, T29, T64, T71;
// docs/plans/stage-7-api.md sections 2, 3 and 5). One plan is one row of `planRows`, read whole at one time of the clock:
// where it stands, its product as it reads now, its open zones, and how many want it, counted from its members in that
// statement (ADR-112). A count is of people, each once; who they are, and where each can collect, is in no answer but
// their own.

import type postgres from "postgres";
import type { DemandRequirement } from "./authz/eligibility.ts";
import { contentOf, imageField, imagesField, packJson, versionNumbered, type Kind } from "./catalog-entries.ts";
import type { VersionJson } from "./catalog-entries.ts";
import { valueDisplay, type ValueInput } from "./catalog-entry-rules.ts";
import { micros } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Rest = postgres.PendingQuery<postgres.Row[]>;
type Storage = Pick<Deps, "storage">;

/** How long a plan that ended keeps the name of who started it (FQ183). */
export const NAME_KEPT_US = 7n * 86_400_000_000n;

/** One thing the product must be, as a plan keeps it: the predicate's terms (T65), all of them required. */
export type PlanDetail =
  | { readonly type: "choice"; readonly key: string; readonly value: string }
  | { readonly type: "boolean"; readonly key: string; readonly value: boolean }
  | {
      readonly type: "number";
      readonly key: string;
      readonly value: number;
      readonly comparison: Extract<DemandRequirement, { type: "number" }>["comparison"];
    };

interface Zone {
  readonly id: string;
  readonly name: string;
}

export interface PlanRow {
  readonly id: string;
  readonly creator_id: string;
  readonly creator_name: string;
  readonly state: "open" | "closed" | "removed";
  /** It started or ended after the time it's read at, which is then read again (`planAt`, and each list). */
  readonly ahead: boolean;
  readonly kind: Kind;
  readonly entry_id: string;
  readonly product: VersionJson;
  readonly details: readonly PlanDetail[];
  readonly condition: "new" | "used" | "either";
  readonly desired_xof: number;
  readonly ends_us: string;
  /** When it ended, once it has: written, or its last moment. */
  readonly ended_us: string | null;
  readonly interested: number;
  /** How many offers answer it: open or about to open then (`app.buying_plan_answers`, 0122). */
  readonly proposals: number;
  /** Its zones that are open now, in its creator's order. */
  readonly zones: readonly Zone[];
  readonly takes_members: boolean;
  /** What's the reader's own, when one is named: their version, once they have a row; their open zones, while in it. */
  readonly my_version: number | null;
  /** When they last started or joined it, in it still or not, in microseconds. */
  readonly joined_us: string | null;
  readonly my_zones: readonly Zone[] | null;
  /** When the last of those offers whose shop is in one of their open zones was given, in microseconds. */
  readonly answered_us: string | null;
}

/** The feature switch of Plans d'achat (S14). */
const FEATURE = "buying_plans";
/**
 * Whether Plans d'achat are open in the city `locality` (a column or a value), as SQL: its own switch. One of a zone, a
 * shop or an address is for the shops there, whom the predicate asks (T65); buyers still choose where they collect.
 */
export const plansOpenIn = (tx: Tx, locality: Rest) => tx`
  EXISTS (SELECT 1 FROM app.feature_switch s
          WHERE s.key = ${FEATURE} AND s.scope = 'locality' AND s.locality_id = ${locality} AND s.enabled)`;

/** The open zones of `chosen` (rows of a plan `b` with `zone_id`) in the plan's order, as a JSON list. */
const openZones = (tx: Tx, chosen: Rest) => tx`
  (SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', z.id, 'name', z.name)
                                        ORDER BY pz.position), '[]'::jsonb)
   FROM ${chosen} chosen
   JOIN app.buying_plan_zone pz ON pz.buying_plan_id = b.id AND pz.zone_id = chosen.zone_id
   JOIN app.zone z ON z.id = pz.zone_id
   WHERE z.active AND l.active)`;

/** The product of the plan `b` as it's shown: the variant it was merged into since, if it was, at the version that's out. */
const itsProduct = (tx: Tx) => tx`
  JOIN app.catalog_entry e ON e.id = COALESCE(app.variant_now(b.entry_id), b.entry_id)
  CROSS JOIN LATERAL (${versionNumbered(
    tx,
    tx`e.id`,
    tx`(CASE WHEN e.id = b.entry_id THEN b.entry_version
             ELSE (SELECT max(n.number) FROM app.catalog_version n
                   WHERE n.entry_id = e.id AND n.state = 'published') END)`,
  )}) product`;

/**
 * The plans `rest` selects (a fragment after WHERE, on the plan `b`), as they stand at `now`, and what's `userId`'s in
 * each. Its product is the version it was published with; once Studio merged that variant into another, what it became,
 * as it's published now (T64).
 */
export const planRows = (tx: Tx, rest: Rest, now: ServerNow, userId: string | null = null) => {
  const at = pgInstant(now.epochMicroseconds);
  return tx<PlanRow[]>`
    SELECT b.id, b.creator_id, b.creator_name, stands.state,
           GREATEST(b.started_at, b.ended_at) > ${at} AS ahead,
           e.kind, e.id AS entry_id, product.version AS product, b.details, b.condition,
           b.desired_xof::int4 AS desired_xof, ${micros(tx, tx`b.ends_at`)} AS ends_us,
           CASE WHEN stands.state <> 'open' THEN ${micros(tx, tx`COALESCE(b.ended_at, b.ends_at)`)} END AS ended_us,
           (SELECT pg_catalog.count(*)::int4 FROM app.buying_plan_member m
            WHERE m.buying_plan_id = b.id AND m.left_at IS NULL) AS interested,
           (SELECT pg_catalog.count(*)::int4 FROM app.buying_plan_answers(b.id, ${at})) AS proposals,
           collected.zones,
           stands.state = 'open' AND e.archived_at IS NULL AND collected.zones <> '[]'::jsonb
             AND ${plansOpenIn(tx, tx`b.locality_id`)} AS takes_members,
           mine.version AS my_version,
           ${micros(tx, tx`mine.joined_at`)} AS joined_us,
           CASE WHEN mine.version IS NOT NULL AND mine.left_at IS NULL THEN ${openZones(
             tx,
             tx`(SELECT c.zone_id FROM app.buying_plan_member_zone c
                 WHERE c.buying_plan_id = b.id AND c.user_id = mine.user_id)`,
           )} END AS my_zones,
           -- Whoever left has no zone here, and someone who was never in it none either.
           CASE WHEN l.active THEN (
             SELECT ${micros(tx, tx`max(a.answered_at)`)} FROM app.buying_plan_answers(b.id, ${at}) a
             JOIN app.zone z ON z.id = a.zone_id AND z.active
             JOIN app.buying_plan_member_zone c
               ON c.buying_plan_id = b.id AND c.user_id = mine.user_id AND c.zone_id = a.zone_id) END AS answered_us
    FROM app.buying_plan b
    JOIN app.locality l ON l.id = b.locality_id
    ${itsProduct(tx)}
    CROSS JOIN LATERAL (SELECT app.buying_plan_state(b.state, b.ends_at, ${at}) AS state) stands
    CROSS JOIN LATERAL (SELECT ${openZones(
      tx,
      tx`(SELECT every.zone_id FROM app.buying_plan_zone every WHERE every.buying_plan_id = b.id)`,
    )} AS zones) collected
    LEFT JOIN app.buying_plan_member mine ON mine.buying_plan_id = b.id AND mine.user_id = ${userId}
    WHERE ${rest}
  `;
};

/**
 * What the product must be: a family's, as its creator asked, each number compared as its category says; an exact variant's
 * own, as its version says, and then a number is exactly what it is.
 */
function detailsOf(row: PlanRow): Record<string, unknown>[] {
  const asked = new Map<string, ValueInput>(
    (row.kind === "family" ? row.details : row.product.attributes).map((value) => [value.key, value]),
  );
  return row.product.schema.flatMap((attribute) => {
    const value = asked.get(attribute.key);
    if (value === undefined) return [];
    return [
      {
        type: value.type,
        key: value.key,
        label: attribute.label,
        display: valueDisplay(attribute, value),
        value: value.value,
        ...(attribute.type === "number" ? { comparison: row.kind === "family" ? attribute.comparison : "equal" } : {}),
      },
    ];
  });
}

/** Its product (the contract's BuyingPlanProduct). */
function productOf(row: PlanRow, { storage }: Storage): Record<string, unknown> {
  const content = contentOf(row.product);
  return {
    kind: row.kind,
    entry_id: row.entry_id,
    version: row.product.number,
    title: content.title,
    ...(content.brand === undefined ? {} : { brand: content.brand }),
    ...(content.model === undefined ? {} : { model: content.model }),
    ...(content.grade === undefined ? {} : { grade: content.grade }),
    ...(content.pack === undefined ? {} : { pack: packJson(content.pack) }),
    ...imageField(row.product, storage),
  };
}

/**
 * Whether the first name of who started it is still shown: seven days after its end, or while one of its offers is open
 * if that's longer, and never once it's removed (FQ183).
 */
function named(row: PlanRow, now: ServerNow): boolean {
  if (row.state === "removed") return false;
  const ended = fromMicros(row.ended_us);
  return ended === null || now.epochMicroseconds < ended + NAME_KEPT_US || row.proposals > 0;
}

/** That name, for as long as it's shown. */
export const nameShown = (row: PlanRow, now: ServerNow): { readonly creator_name?: string } =>
  named(row, now) ? { creator_name: row.creator_name } : {};

/** Its product's title. */
export const planTitle = (row: Pick<PlanRow, "product">): string => contentOf(row.product).title;
/** The titles of `plans`, by their ids. */
export async function planTitles(tx: Tx, plans: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const rows = await tx<Pick<PlanRow, "id" | "product">[]>`
    SELECT b.id, product.version AS product FROM app.buying_plan b ${itsProduct(tx)} WHERE b.id = ANY(${plans})`;
  return new Map(rows.map((row) => [row.id, planTitle(row)]));
}

/** What people want, whoever reads it: on a plan's line, and on the shops' (M23). */
export const wantedOf = (row: PlanRow, deps: Storage, now: ServerNow): Record<string, unknown> => ({
  id: row.id,
  product: productOf(row, deps),
  details: detailsOf(row),
  condition: row.condition,
  desired_xof: row.desired_xof,
  ...nameShown(row, now),
});

/** A plan on a line (the contract's BuyingPlanSummary). */
export function buyingPlanLine(row: PlanRow, deps: Storage, now: ServerNow): Record<string, unknown> {
  const ends = fromMicros(row.ends_us);
  const ended = fromMicros(row.ended_us);
  if (ends === null) throw new Error("buying-plan-view: a plan without its end");
  return {
    state: row.state,
    ...wantedOf(row, deps, now),
    interested: row.interested,
    proposals: row.proposals,
    takes_members: row.takes_members,
    ends_at: contractInstant(ends),
    ...(ended === null ? {} : { ended_at: contractInstant(ended) }),
  };
}

/** Its page (the contract's BuyingPlan). */
export const buyingPlanOf = (row: PlanRow, deps: Storage, now: ServerNow): Record<string, unknown> => ({
  ...buyingPlanLine(row, deps, now),
  ...imagesField(row.product, deps.storage),
  zones: row.zones,
  server_time: contractInstant(now.epochMicroseconds),
});

/** What someone who's in it is: who started it, or who joined it. */
export const roleOf = (row: PlanRow, userId: string): "creator" | "member" =>
  row.creator_id === userId ? "creator" : "member";

/** Its page for someone signed in (the contract's MyBuyingPlan), `row` read with their id. */
export const myBuyingPlanOf = (
  row: PlanRow,
  userId: string,
  deps: Storage,
  now: ServerNow,
): Record<string, unknown> => ({
  plan: buyingPlanOf(row, deps, now),
  ...(row.my_zones === null ? {} : { role: roleOf(row, userId), zones: row.my_zones }),
  // Someone who was never in it has no row, and reads 1: their first is 2 (0120).
  version: row.my_version ?? 1,
});
