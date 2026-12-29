// The shops, as Studio finds and opens them (the contract's listStudioShops, getStudioShop and
// listStudioBranchProducts; Studio's redesign, docs/mon-bro-studio-redesign-spec-v1.md §7.1, §7.3; S03;
// spec §19; T6, T7, T9, T13; docs/plans/stage-2-studio-shops.md).
//
// Admin and support read them. The list says where each shop is and where its verification stands. A
// shop's page adds each branch's details, its public page once guests can open it, its registered
// products counted, and its team: a role and the number's last two digits, never a name (T13). Neither
// says anything of a price, a stock quantity, an offer or a buyer, and the documents and their history
// stay in the verification (./studio-verification.ts). All three only read.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { campaignEligibility } from "./authz/campaigns.ts";
import { registrationOf, registrationPage, type RegistrationQuery } from "./branch-products.ts";
import { fold } from "./catalog-text.ts";
import type { Deps } from "./deps.ts";
import { photoList, photosOf, signPhotos } from "./photos.ts";
import { branchOf, branchRow, categoriesOf } from "./pro.ts";
import { send } from "./respond.ts";
import { teamOf } from "./staff.ts";
import { branchLines, standingOf } from "./storefront-facts.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros } from "./time/instants.ts";
import { inItemOrder } from "./verification.ts";

interface ShopQuery {
  readonly q?: string;
  readonly status?: string;
  readonly locality_id?: string;
  readonly zone_id?: string;
  readonly cursor?: string;
  readonly limit?: number;
}

interface ShopRow {
  readonly id: string;
  readonly business_name: string;
  readonly verification_id: string;
  readonly status: string;
  readonly submission_id: string | null;
  readonly submitted_us: string | null;
  readonly updated_us: string;
}

/** What a shop's row and its page both read: the shop `m`, its verification `v` and its last submission `s`. */
const FROM_SHOP = (tx: postgres.TransactionSql) => tx`
  FROM app.merchant m
  JOIN app.verification v ON v.merchant_id = m.id
  LEFT JOIN LATERAL (
    SELECT e.id, e.occurred_at FROM app.verification_event e
    WHERE e.verification_id = v.id AND e.by_party = 'merchant'
    ORDER BY e.version DESC LIMIT 1
  ) s ON true
`;

/** When the shop, its verification or one of its branches last changed, in microseconds. */
const UPDATED = (tx: postgres.TransactionSql) => tx`
  (EXTRACT(EPOCH FROM GREATEST(m.updated_at, v.updated_at,
     (SELECT max(b.updated_at) FROM app.branch b WHERE b.merchant_id = m.id))) * 1000000)::int8::text
`;

/**
 * The cursor by name: the last shop's name as the page read it, and its id. By the id alone, the next
 * page would start from the shop's name now, and a shop renamed "Zêta" between two pages would hide
 * all those before it. A name of 80 characters and an id stay under the contract's 512.
 */
const cursorByName = (row: Pick<ShopRow, "id" | "business_name">) =>
  `n.${Buffer.from(row.business_name, "utf8").toString("base64url")}.${row.id}`;

/** Where a `cursorByName` stands, or null when it isn't one, or holds what no text column can (U+0000). */
function placeByName(cursor: string): { readonly name: string; readonly id: string } | null {
  const match = /^n\.([\w-]+)\.([\w-]+)$/u.exec(cursor);
  if (match === null) return null;
  const [, name = "", id = ""] = match;
  const place = { name: Buffer.from(name, "base64url").toString("utf8"), id };
  return place.name.includes("\u0000") ? null : place;
}

/** The cursor among those waiting for Studio: the last shop's submission, by its event's id. */
const cursorWaiting = (row: Pick<ShopRow, "submission_id">) => `0.${row.submission_id ?? ""}`;

/**
 * Where a `cursorWaiting` stands, or null when it names no submission. An event is append-only, so a
 * decision or a resubmission since moves the shop, never the place: the next page starts where the last
 * one ended. It carries no time.
 */
async function placeWaiting(
  tx: postgres.TransactionSql,
  cursor: string,
): Promise<{ readonly submittedAt: string; readonly id: string } | null> {
  const match = /^0\.([\w-]+)$/u.exec(cursor);
  if (match === null) return null;
  const [event] = await tx<{ id: string; submitted_at: string }[]>`
    SELECT verification_id AS id, occurred_at::text AS submitted_at
    FROM app.verification_event WHERE id = ${match[1] ?? ""} AND by_party = 'merchant'
  `;
  return event === undefined ? null : { submittedAt: event.submitted_at, id: event.id };
}

/**
 * The shops (listStudioShops), for Boutiques. Each word of
 * `q`, folded as the catalog folds text, starts a word of the business name or of one of its branches'
 * names ("awa" finds "Maison Awa", "electro" "Wend Électronique"), and a number matches a whole number
 * (`app.starts_a_word`: "20" doesn't find "Boutique 2000"); a `q` of nothing but punctuation finds
 * nothing. A `q` that is a shop's or a branch's whole id finds that shop. `locality_id` and `zone_id`
 * keep the shops with one branch in both.
 *
 * By business name in French order, then id, under `cursorByName`. With `status=submitted`, those waiting
 * for Studio, oldest submission first, then by the verification's id, under `cursorWaiting`. Neither
 * moves with what changes between two pages: a shop renamed, or a verification decided. A cursor of the
 * other order names nothing here, so it's refused.
 */
export async function listStudioShops(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const query = request.query as ShopQuery;
  const limit = query.limit ?? 20;
  const words = [...new Set(fold(query.q ?? "").split(" "))].filter((word) => word !== "");
  const whole = (query.q ?? "").trim();
  const waiting = query.status === "submitted";
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioShops", now);
    if ("refusal" in actor) return actor;
    if (query.q !== undefined && words.length === 0) return { now, rows: [], branches: [] };

    let place: Awaited<ReturnType<typeof placeWaiting>> = null;
    let after: { readonly name: string; readonly id: string } | null = null;
    if (query.cursor !== undefined && waiting) {
      place = await placeWaiting(tx, query.cursor);
      if (place === null) return { invalid: "cursor" };
    } else if (query.cursor !== undefined) {
      after = placeByName(query.cursor);
      const [from] = await tx`SELECT 1 FROM app.merchant WHERE id = ${after?.id ?? ""}`;
      if (after === null || from === undefined) return { invalid: "cursor" };
    }
    const rows = await tx<ShopRow[]>`
      SELECT m.id, m.business_name, v.id AS verification_id, v.status, s.id AS submission_id,
             (EXTRACT(EPOCH FROM s.occurred_at) * 1000000)::int8::text AS submitted_us,
             ${UPDATED(tx)} AS updated_us
      ${FROM_SHOP(tx)}
      WHERE (${query.status === undefined} OR v.status = ${query.status ?? ""})
        AND (${query.locality_id === undefined && query.zone_id === undefined} OR EXISTS (
              SELECT 1 FROM app.branch b
              WHERE b.merchant_id = m.id
                AND (${query.locality_id === undefined} OR b.locality_id = ${query.locality_id ?? ""})
                AND (${query.zone_id === undefined} OR b.zone_id = ${query.zone_id ?? ""})))
        AND (${query.q === undefined}
             OR m.id = ${whole}
             OR EXISTS (SELECT 1 FROM app.branch b WHERE b.merchant_id = m.id AND b.id = ${whole})
             OR NOT EXISTS (
                  SELECT 1 FROM pg_catalog.unnest(${words}::text[]) AS w (word)
                  WHERE NOT app.starts_a_word(app.fold(m.business_name), w.word)
                    AND NOT EXISTS (
                          SELECT 1 FROM app.branch b
                          WHERE b.merchant_id = m.id AND app.starts_a_word(app.fold(b.name), w.word))))
        AND (${after === null} OR (m.business_name COLLATE app.fr, m.id)
                                  > (${after?.name ?? ""}::text COLLATE app.fr, ${after?.id ?? ""}::text))
        AND (${place === null} OR (s.occurred_at, v.id)
                                  > (${place?.submittedAt ?? "infinity"}::timestamptz, ${place?.id ?? ""}::text))
      ORDER BY ${waiting ? tx`s.occurred_at, v.id` : tx`m.business_name COLLATE app.fr, m.id`}
      LIMIT ${limit + 1}
    `;
    const branches = await tx<
      {
        id: string;
        merchant_id: string;
        name: string;
        zone_id: string;
        zone_name: string;
        locality_id: string;
        locality_name: string;
      }[]
    >`
      SELECT b.id, b.merchant_id, b.name, z.id AS zone_id, z.name AS zone_name,
             l.id AS locality_id, l.name AS locality_name
      FROM app.branch b JOIN app.zone z ON z.id = b.zone_id JOIN app.locality l ON l.id = b.locality_id
      WHERE b.merchant_id = ANY(${rows.slice(0, limit).map((row) => row.id)}::text[])
      ORDER BY b.name COLLATE app.fr, b.id
    `;
    return { now, rows, branches };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const items = answer.rows.slice(0, limit).map((row) => {
    const branches = answer.branches.filter((branch) => branch.merchant_id === row.id);
    const localities = new Map(branches.map((branch) => [branch.locality_id, branch.locality_name]));
    const submitted = fromMicros(row.submitted_us);
    return {
      id: row.id,
      business_name: row.business_name,
      branches: branches.map((branch) => ({
        id: branch.id,
        merchant_id: row.id,
        name: branch.name,
        zone: { id: branch.zone_id, name: branch.zone_name },
      })),
      localities: [...localities]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name, "fr") || (a.id < b.id ? -1 : 1)),
      verification: {
        id: row.verification_id,
        status: row.status,
        ...(submitted === null ? {} : { submitted_at: contractInstant(submitted) }),
      },
      updated_at: contractInstant(fromMicros(row.updated_us) ?? 0n),
    };
  });
  const last = answer.rows.length > limit ? answer.rows[limit - 1] : undefined;
  return send(reply, 200, "studio", "StudioShopPage", {
    items,
    ...(last === undefined ? {} : { next_cursor: waiting ? cursorWaiting(last) : cursorByName(last) }),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}

/** A shop as Studio opens it (the contract's StudioShop), its photos not signed yet, or null. */
async function recordOf(
  deps: Pick<Deps, "partner">,
  tx: postgres.TransactionSql,
  merchantId: string,
  now: ServerNow,
): Promise<Record<string, unknown> | null> {
  const [row] = await tx<
    (ShopRow & {
      suffix: string;
      permitted_activities: string[];
      requested_items: string[];
      created_us: string;
    })[]
  >`
    SELECT m.id, m.business_name, pg_catalog.right(m.business_phone_e164, 2) AS suffix,
           v.id AS verification_id, v.status, v.permitted_activities, v.requested_items, s.id AS submission_id,
           (EXTRACT(EPOCH FROM s.occurred_at) * 1000000)::int8::text AS submitted_us,
           (EXTRACT(EPOCH FROM m.created_at) * 1000000)::int8::text AS created_us,
           ${UPDATED(tx)} AS updated_us
    ${FROM_SHOP(tx)}
    WHERE m.id = ${merchantId}
  `;
  if (!row) return null;
  const lines = await branchLines(tx, tx`b.merchant_id = ${merchantId} ORDER BY b.name COLLATE app.fr, b.id`);
  const branchIds = lines.map((line) => line.id);
  const photos = await photosOf(tx, branchIds);
  const products = await tx<{ branch_id: string; active: number; paused: number }[]>`
    SELECT branch_id, count(*) FILTER (WHERE state = 'active')::int AS active,
           count(*) FILTER (WHERE state = 'paused')::int AS paused
    FROM app.branch_product WHERE branch_id = ANY(${branchIds}::text[])
    GROUP BY branch_id
  `;
  const team = await teamOf(tx, merchantId, now);
  const branches: Record<string, unknown>[] = [];
  for (const line of lines) {
    const branch = await branchRow(tx, line.id);
    if (branch === null) continue;
    const { published } = line;
    const counted = products.find((each) => each.branch_id === line.id);
    branches.push({
      branch: branchOf(line.id, branch, photos.get(line.id) ?? []),
      published,
      ...(published ? { public_id: line.public_id, standing: standingOf(line.open, line.status) } : {}),
      products: { active: counted?.active ?? 0, paused: counted?.paused ?? 0 },
      team: team.members(line.id),
    });
  }
  const submitted = fromMicros(row.submitted_us);
  return {
    id: row.id,
    business_name: row.business_name,
    business_phone_suffix: row.suffix,
    category_ids: await categoriesOf(tx, merchantId),
    created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
    updated_at: contractInstant(fromMicros(row.updated_us) ?? 0n),
    owner: team.ownerSuffix === undefined ? {} : { phone_suffix: team.ownerSuffix },
    verification: {
      id: row.verification_id,
      status: row.status,
      ...(submitted === null ? {} : { submitted_at: contractInstant(submitted) }),
      permitted_activities: row.permitted_activities,
      requested_items: inItemOrder(row.requested_items),
      campaign_eligibility: await campaignEligibility(tx, merchantId, deps.partner),
    },
    branches,
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** One shop's page (getStudioShop). A shop that isn't there is NOT_FOUND. */
export async function getStudioShop(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { merchant_id: merchantId } = request.params as { merchant_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "getStudioShop", now);
    if ("refusal" in actor) return actor;
    const record = await recordOf(deps, tx, merchantId, now);
    return record === null ? { refusal: "NOT_FOUND" as const } : { record };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  // Its photos' read URLs once the transaction is over (T24), as a dossier's.
  const branches = answer.record["branches"] as { readonly branch: Record<string, unknown> }[];
  await signPhotos(
    deps,
    branches.flatMap(({ branch }) => photoList(branch["photos"])),
  );
  return send(reply, 200, "studio", "StudioShop", answer.record);
}

/** A branch's registered products for Studio (listStudioBranchProducts), as its own staff list them. */
export async function listStudioBranchProducts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioBranchProducts", now);
    if ("refusal" in actor) return actor;
    const [branch] = await tx`SELECT 1 FROM app.branch WHERE id = ${branchId}`;
    if (branch === undefined) return { refusal: "NOT_FOUND" as const };
    // The filters this read declares, alone: the staff's own list has one more.
    const { state, cursor, limit } = request.query as Pick<RegistrationQuery, "state" | "cursor" | "limit">;
    return registrationPage(tx, branchId, {
      ...(state === undefined ? {} : { state }),
      ...(cursor === undefined ? {} : { cursor }),
      ...(limit === undefined ? {} : { limit }),
    });
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "BranchProductPage", {
    items: answer.rows.map((row) => registrationOf(deps, row)),
    ...(answer.nextCursor === undefined ? {} : { next_cursor: answer.nextCursor }),
  });
}
