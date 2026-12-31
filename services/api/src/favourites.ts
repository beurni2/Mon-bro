// Favoris (the contract's listMyFavourites, saveFavourite and removeFavourite; B26; spec §20; ux §15; T1, T2, T7,
// T16, T17, T54, T64; ADR-071; A12; docs/plans/stage-3-favourites.md).
//
// A buyer keeps a pack of Le Prix du Jour or a shop, once each. Keeping a shop is following it (« Mes boutiques »;
// ADR-099): there's no second system. It holds nothing and asks no shop, and nobody else reads who keeps what. What each
// is now is decided as it's read, by the rules of the page it opens: a pack's prices in Mes zones by the comparison's (./authz/prices.ts), a shop by its public page's (./storefront-facts.ts).
//
// Lock: the account, T24's own, so two saves at once keep one, and a save and a removal come one after the other.
// Nothing else waits for a favourite's row (ADR-071).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { atOneTime, packCompared, pricesAhead, pricesCounted, type Lines } from "./authz/prices.ts";
import { variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { idempotencyKey, requestHash, runCommand, type Outcome } from "./command.ts";
import { countedPacks, countedUntil, dailyPrice, micros, priceJson, type PriceJson } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { allowed, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import { branchLines, standingOf, type BranchLine } from "./storefront-facts.ts";
import { shopFacts } from "./storefront-list.ts";
import { publicBranch } from "./storefront.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

const PAGE = 20;
/** A cursor as listMyFavourites writes it: when the last one shown was kept, in microseconds, and its id. */
const CURSOR = /^([0-9]{1,17}):([A-Za-z0-9_-]{1,64})$/u;
const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
/** A shop whose page guests can't read, or that isn't there (T7). */
const NO_PAGE: Refused = { refusal: "NOT_FOUND", facts: { param: "public_id" } };

type FavouriteBody =
  { readonly type: "pack"; readonly variant_id: string } | { readonly type: "shop"; readonly public_id: string };

// ---- Reading.

interface FavouriteRow {
  readonly ahead: boolean;
  readonly id: string | null;
  readonly saved_us: string;
  readonly branch_id: string | null;
  readonly pack: string | null;
  readonly followed: boolean;
  readonly published: VersionJson | null;
  readonly shops: number | null;
  readonly oldest: string | null;
  readonly lowest: PriceJson | null;
}
type Kept = FavouriteRow & { readonly id: string };

/** All they keep, the packs or the shops alone, or the pack or the shop named; named together, neither is both. */
interface Which {
  readonly type?: "pack" | "shop" | undefined;
  readonly variantId?: string | undefined;
  readonly publicId?: string | undefined;
  readonly after?: { readonly at: string; readonly id: string } | undefined;
  readonly take: number;
}

/**
 * What the buyer keeps, as it stands at one time of the server's clock (T1, T2): the last kept first, then id. The
 * packs merged into one show once, as the last of them kept; a shop whose page guests can't read isn't shown (T7).
 * A pack's prices are those that count now in Mes zones. One statement, made once more when a shop said something
 * since its time was read.
 */
async function read(
  deps: Deps,
  tx: Tx,
  userId: string,
  first: ServerNow,
  which: Which,
): Promise<{ readonly items: Record<string, unknown>[]; readonly rows: Kept[]; readonly now: ServerNow }> {
  const { type, after, variantId, publicId } = which;
  const packs = type !== "shop" && publicId === undefined;
  const kept = tx`b.id IN (SELECT f.branch_id FROM app.favourite f WHERE f.user_id = ${userId})
                  ${publicId === undefined ? tx`` : tx`AND b.public_id = ${publicId}`}`;
  const lines = type !== "pack" && variantId === undefined ? await branchLines(tx, kept) : [];
  const shops = new Map(lines.filter((line) => line.published).map((line) => [line.id, line]));
  const prices: Lines = {
    branches: tx`ARRAY(SELECT b.id FROM app.branch b JOIN app.buyer_zone z ON z.zone_id = b.zone_id
                       WHERE z.user_id = ${userId})`,
    variants: tx`ARRAY(SELECT p.pack FROM page p WHERE p.followed)`,
  };
  const { answer, now } = await atOneTime(deps.clock, tx, first, async (at) => {
    const rows = await tx<FavouriteRow[]>`
      WITH mine AS (
        SELECT DISTINCT ON (f.pack, f.branch_id) f.*
        FROM (SELECT k.id, k.saved_at, k.branch_id, app.variant_now(k.variant_id) AS pack
              FROM app.favourite k WHERE k.user_id = ${userId}) f
        ORDER BY f.pack, f.branch_id, f.saved_at DESC, f.id COLLATE "C"
      ),
      page AS MATERIALIZED (
        SELECT m.*, m.pack IS NOT NULL AND ${packCompared(tx, tx`m.pack`)} AS followed
        FROM mine m
        WHERE (m.branch_id = ANY(${[...shops.keys()]}) ${packs ? tx`OR m.pack IS NOT NULL` : tx``})
          ${variantId === undefined ? tx`` : tx`AND m.pack = app.variant_now(${variantId})`}
          ${after === undefined ? tx`` : tx`AND (m.saved_at < ${after.at} OR (m.saved_at = ${after.at} AND m.id COLLATE "C" > ${after.id}))`}
        ORDER BY m.saved_at DESC, m.id COLLATE "C"
        LIMIT ${which.take}
      ),
      price AS MATERIALIZED (SELECT * FROM ${pricesCounted(tx, prices, at)}),
      counted AS (${countedPacks(tx)})
      SELECT a.ahead, page.id, ${micros(tx, tx`page.saved_at`)} AS saved_us, page.branch_id, page.pack, page.followed,
             published.version AS published, c.shops, ${micros(tx, tx`c.oldest`)} AS oldest,
             CASE WHEN q.id IS NOT NULL THEN ${priceJson(tx)} END AS lowest
      FROM (SELECT ${pricesAhead(tx, prices, at)} AS ahead) a
      LEFT JOIN page ON true
      LEFT JOIN LATERAL (${versionOf(tx, tx`page.pack`, "published")}) published ON true
      LEFT JOIN counted c ON c.variant_id = page.pack
      LEFT JOIN price q ON q.id = c.lowest_id
      LEFT JOIN app.branch b ON b.id = q.branch_id
      LEFT JOIN app.zone z ON z.id = b.zone_id
      ORDER BY page.saved_at DESC, page.id COLLATE "C"
    `;
    return { rows, ahead: rows[0]?.ahead === true };
  });
  const rows = answer.rows.filter((row): row is Kept => row.id !== null);
  const shown = rows.flatMap((row) => (row.branch_id === null ? [] : (shops.get(row.branch_id) ?? [])));
  const facts = await shopFacts(tx, deps.storage, shown);
  return { rows, items: rows.map((row) => favouriteOf(deps, row, shops, facts)), now };
}

/** One favourite as its buyer reads it (the contract's FavouritePack and FavouriteShop). */
function favouriteOf(
  deps: Deps,
  row: Kept,
  shops: ReadonlyMap<string, BranchLine>,
  facts: Awaited<ReturnType<typeof shopFacts>>,
): Record<string, unknown> {
  const saved = fromMicros(row.saved_us);
  if (saved === null) throw new Error("favourites: one without its time");
  const kept = { id: row.id, saved_at: contractInstant(saved) };
  if (row.branch_id !== null) {
    const shop = shops.get(row.branch_id);
    if (shop === undefined) throw new Error("favourites: a shop whose page wasn't read");
    return {
      type: "shop",
      ...kept,
      shop: { public_id: shop.public_id, name: shop.name, zone: { id: shop.zone_id, name: shop.zone_name } },
      standing: standingOf(shop.open, shop.status),
      ...facts.get(row.branch_id),
    };
  }
  if (row.pack === null || row.published === null) throw new Error("favourites: a pack never published");
  return {
    type: "pack",
    ...kept,
    variant: variantCard(row.pack, row.published, deps.storage),
    followed: row.followed,
    shops: row.shops ?? 0,
    ...(row.lowest === null ? {} : { lowest: dailyPrice(row.lowest) }),
    ...countedUntil(row.oldest),
  };
}

/**
 * What the buyer keeps (listMyFavourites; B26), the packs or the shops alone (`type`), or whether they keep one pack
 * (`variant_id`) or one shop (`public_id`): a page empty when they don't. A cursor that isn't one is INVALID_REQUEST.
 */
export async function listMyFavourites(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as {
    type?: "pack" | "shop";
    variant_id?: string;
    public_id?: string;
    cursor?: string;
    limit?: number;
  };
  const limit = query.limit ?? PAGE;
  const cursor = query.cursor === undefined ? undefined : CURSOR.exec(query.cursor);
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (cursor === null) return { refusal: "INVALID_REQUEST" as const, facts: { param: "cursor" } };
    const { rows, items, now } = await read(deps, tx, who.person.userId, who.now, {
      type: query.type,
      variantId: query.variant_id,
      publicId: query.public_id,
      after: cursor === undefined ? undefined : { at: pgInstant(BigInt(cursor[1] ?? 0)), id: cursor[2] ?? "" },
      take: limit + 1,
    });
    const last = rows.length > limit ? rows[limit - 1] : undefined;
    return {
      page: {
        items: items.slice(0, limit),
        ...(last === undefined ? {} : { next_cursor: `${last.saved_us}:${last.id}` }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "FavouritePage", answer.page);
}

// ---- Keeping and removing.

const lockAccount = (tx: Tx, userId: string) => tx`
  SELECT 1 FROM app.app_user WHERE id = ${userId} FOR NO KEY UPDATE`;

/**
 * Keeps a pack or a shop (saveFavourite; B26), as one command (T54), the account locked: one kept already answers
 * as it was kept. A new pack must be one Le Prix du Jour compares, NOT_FOLLOWED otherwise; a shop, one whose page
 * guests read, NOT_FOUND naming `public_id` otherwise, as for one that isn't there (T7).
 */
export async function saveFavourite(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const asked = request.body as FavouriteBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const before = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "app.call" }, false));
  if ("refusal" in before) return problem(reply, before.refusal, before.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: before.person.userId,
    operationId: "saveFavourite",
    key,
    hash: requestHash(request.method, request.url, asked),
    mayReplay: async (tx: Tx) => {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      if ("refusal" in who) return who;
      // The answer kept names the shop: only while guests read its page.
      return asked.type === "shop" && "refusal" in (await publicBranch(deps, tx, request, asked.public_id))
        ? NO_PAGE
        : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    await lockAccount(tx, before.person.userId);
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const { userId } = who.person;
    const at = pgInstant(who.now.epochMicroseconds);
    const keep = (variantId: string | null, branchId: string | null) => tx`
      INSERT INTO app.favourite (id, user_id, variant_id, branch_id, saved_at)
      VALUES (${newId("fav")}, ${userId}, ${variantId}, ${branchId}, ${at})
      ON CONFLICT DO NOTHING`;
    if (asked.type === "pack") {
      const [pack] = await tx<{ kept: boolean; compared: boolean }[]>`
        SELECT ${packCompared(tx, tx`${asked.variant_id}`)} AS compared, EXISTS (
          SELECT FROM app.favourite f WHERE f.user_id = ${userId}
            AND app.variant_now(f.variant_id) = app.variant_now(${asked.variant_id})) AS kept
      `;
      if (pack?.kept !== true) {
        if (pack?.compared !== true) return { refusal: "NOT_FOLLOWED" };
        await keep(asked.variant_id, null);
      }
    } else {
      const shop = await publicBranch(deps, tx, request, asked.public_id);
      if ("refusal" in shop) return NO_PAGE;
      await keep(null, shop.branchId);
    }
    const which = asked.type === "pack" ? { variantId: asked.variant_id } : { publicId: asked.public_id };
    const { items, now } = await read(deps, tx, userId, who.now, { ...which, take: 1 });
    if (items[0] === undefined) throw new Error("favourites: one just kept isn't there");
    const value = { favourite: items[0], server_time: contractInstant(now.epochMicroseconds) };
    return { ok: { status: 201, audience: "self", schema: "FavouriteResult", value, now } };
  });
}

/**
 * Removes a favourite (removeFavourite; B26), with any other of a pack merged into the same one, so it doesn't come
 * back. Another's, or one removed already, NOT_FOUND (T7).
 */
export async function removeFavourite(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { favourite_id: favouriteId } = request.params as { favourite_id: string };
  const refused = await deps.sql.begin(async (tx) => {
    const mine = async () => {
      const [row] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.favourite WHERE id = ${favouriteId}`;
      if (row !== undefined)
        return allowed(deps, tx, request, { action: "favourite.own", buyerId: row.user_id }, false);
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : NOT_FOUND;
    };
    const first = await mine();
    if ("refusal" in first) return first;
    await lockAccount(tx, first.person.userId);
    const who = await mine();
    if ("refusal" in who) return who;
    await tx`
      DELETE FROM app.favourite f USING app.favourite named
      WHERE named.id = ${favouriteId} AND f.user_id = named.user_id
        AND (f.id = named.id OR app.variant_now(f.variant_id) = app.variant_now(named.variant_id))
    `;
    return undefined;
  });
  if (refused) return problem(reply, refused.refusal, refused.facts);
  return reply.code(204).send();
}
