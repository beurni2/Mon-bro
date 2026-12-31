// Les boutiques: the shops of the zones a buyer looks in (the contract's listStorefronts; ADR-099, FQ163; T1, T2, T6, T7,
// T9, T16, T17, T68, T73; docs/plans/stage-6-boutiques.md).
//
// A public read, the same for everyone. A shop is listed while guests can open its page and it takes buyers (its zone and
// locality open, neither it nor its merchant suspended), by its public page's id, its name, its zone, what it sells and
// its first photo: nothing its own page doesn't say. How many follow it is its own to read, and changes no order (T73).
// Those with a price that counts or an open plan come first, then the others, each by name in French order, then id.
// The app searches their names and filters their categories on the phone, with no model anywhere (T68).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { atOneTime, pricesAhead, pricesCounted, type Lines } from "./authz/prices.ts";
import { branchesIn } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { publicCopiesOf, publicPhotos, type StorefrontPhoto } from "./photos.ts";
import { categoriesSold, type CategoryRef } from "./pro.ts";
import { send } from "./respond.ts";
import type { StorageAdapter } from "./storage/supabase.ts";
import { branchLines, standingOf, type BranchLine } from "./storefront-facts.ts";
import { storefrontPhotosShown } from "./authz/decide.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

const PAGE = 20;

/** The last shop shown: whether it was among the first (`0`) or the others (`1`), its name as read then, and its page's id. */
const cursorAt = (row: ShopRow) =>
  `${row.live ? "0" : "1"}.${Buffer.from(row.name, "utf8").toString("base64url")}.${row.public_id}`;
const CURSOR = /^([01])\.([\w-]+)\.([\w-]{1,64})$/u;

interface Place {
  readonly live: boolean;
  readonly name: string;
  readonly publicId: string;
}
/** Where a cursor stands, or null when it isn't one, or holds what no text column can (U+0000). */
function placeOf(cursor: string): Place | null {
  const [whole, group, name = "", publicId = ""] = CURSOR.exec(cursor) ?? [];
  if (whole === undefined) return null;
  const read = Buffer.from(name, "base64url").toString("utf8");
  return read.includes("\u0000") ? null : { live: group === "0", name: read, publicId };
}

interface ShopRow {
  readonly id: string;
  readonly public_id: string;
  readonly name: string;
  readonly live: boolean;
}

/** What a line about a shop says beside its name and zone: what it sells, and its first photo while its page shows them. */
interface ShopFacts {
  readonly categories: readonly CategoryRef[];
  readonly photo?: StorefrontPhoto;
}

/** Those of each of these branches, by branch: the same in the list and to a buyer who follows it. */
export async function shopFacts(
  tx: Tx,
  storage: Pick<StorageAdapter, "publicUrl">,
  lines: readonly BranchLine[],
): Promise<Map<string, ShopFacts>> {
  const sold = await categoriesSold(tx, [...new Set(lines.map((line) => line.merchant_id))]);
  const copies = await publicCopiesOf(
    tx,
    lines.filter((line) => storefrontPhotosShown(line)).map((line) => line.id),
  );
  return new Map(
    lines.map((line) => {
      const [photo] = publicPhotos(storage, (copies.get(line.id) ?? []).slice(0, 1));
      return [line.id, { categories: sold.get(line.merchant_id) ?? [], ...(photo === undefined ? {} : { photo }) }];
    }),
  );
}

/**
 * The shops of the zones named (listStorefronts; public), a page at a time. A zone that isn't open, or isn't there, has
 * none. A cursor that isn't one is INVALID_REQUEST.
 */
export async function listStorefronts(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const query = request.query as { zone_id: string[]; cursor?: string; limit?: number };
  const limit = query.limit ?? PAGE;
  const after = query.cursor === undefined ? undefined : placeOf(query.cursor);
  if (after === null) return problem(reply, "INVALID_REQUEST", { param: "cursor" });

  const answer = await deps.sql.begin(async (tx) => {
    const lines = (await branchLines(tx, tx`b.id = ANY(${branchesIn(tx, query.zone_id)})`)).filter(
      (line) => line.published && line.open,
    );
    const shops = new Map(lines.map((line) => [line.id, line]));
    const branches = tx`${[...shops.keys()]}::text[]`;
    const prices: Lines = { branches, variants: null };
    const { answer: list, now } = await atOneTime(deps.clock, tx, await deps.clock.sample(tx), async (at) => {
      const rows = await tx<((ShopRow | { id: null }) & { ahead: boolean })[]>`
        WITH price AS MATERIALIZED (SELECT DISTINCT branch_id FROM ${pricesCounted(tx, prices, at)}),
        plan AS MATERIALIZED (
          SELECT DISTINCT c.branch_id FROM app.campaign c LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
          WHERE c.branch_id = ANY(${branches}) AND e.campaign_id IS NULL
            AND c.opens_at <= ${pgInstant(at.epochMicroseconds)} AND c.closes_at > ${pgInstant(at.epochMicroseconds)}
        ),
        shop AS (
          SELECT b.id, b.public_id, b.name,
                 b.id IN (SELECT branch_id FROM price UNION ALL SELECT branch_id FROM plan) AS live
          FROM app.branch b WHERE b.id = ANY(${branches})
        )
        SELECT ${pricesAhead(tx, prices, at)} AS ahead, s.*
        FROM (SELECT 1) one LEFT JOIN LATERAL (
          SELECT * FROM shop
          WHERE ${
            after === undefined
              ? tx`true`
              : tx`(NOT live, name COLLATE app.fr, public_id COLLATE "C") >
                   (${!after.live}, ${after.name}::text COLLATE app.fr, ${after.publicId}::text COLLATE "C")`
          }
          ORDER BY NOT live, name COLLATE app.fr, public_id COLLATE "C"
          LIMIT ${limit + 1}
        ) s ON true
        ORDER BY NOT s.live, s.name COLLATE app.fr, s.public_id COLLATE "C"
      `;
      return { rows, ahead: rows[0]?.ahead === true };
    });
    const found = list.rows.filter((row): row is ShopRow & { ahead: boolean } => row.id !== null);
    const page = found.slice(0, limit);
    const listed = page.map((row) => shops.get(row.id)).filter((line): line is BranchLine => line !== undefined);
    return {
      last: found.length > limit ? page.at(-1) : undefined,
      listed,
      facts: await shopFacts(tx, deps.storage, listed),
      now,
    };
  });

  const { last, listed, facts, now } = answer;
  return send(reply, 200, "storefront", "StorefrontCardPage", {
    items: listed.map((line) => ({
      public_id: line.public_id,
      name: line.name,
      zone: { id: line.zone_id, name: line.zone_name },
      standing: standingOf(line.open, line.status),
      ...facts.get(line.id),
    })),
    ...(last === undefined ? {} : { next_cursor: cursorAt(last) }),
    server_time: contractInstant(now.epochMicroseconds),
  });
}
