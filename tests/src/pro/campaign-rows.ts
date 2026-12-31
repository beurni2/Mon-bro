// The rows of a Plan d'offre, for the tests that plant one: an approved photo of the catalogue's, as Studio and the
// worker leave one (db/migrations/0017), a published plan, as publishBranchCampaign writes it (db/migrations/0080), and a
// plan's end (db/migrations/0081); a buyer's place in one, as joinCampaign leaves it, and what the partner's word makes of
// it (db/migrations/0084).
import { randomUUID } from "node:crypto";
import {
  fillPool,
  lockLine,
  lockOrder,
  openOrder,
  recordDebit,
  startPayment,
  type OrderTerms,
  type PartnerAdapter,
  type ServerNow,
} from "@monbro/api/testing";
import type { ISql, Sql, TransactionSql } from "postgres";
import { taken } from "../money/orders.ts";
import { randomId } from "../random.ts";

/** An approved photo and its squares, uploaded and approved by the operator `admin`: its id. */
export async function approvedImage(sql: ISql, admin: string, at: string): Promise<string> {
  const [upload, image] = [randomId("upl"), randomId("img")];
  await sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, checksum, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${upload}, NULL, ${admin}, 'catalog_image', 'image/jpeg', 120000, 'ready', 54321, 1200, 900,
            ${"a".repeat(64)}, ${at}::timestamptz + interval '15 minutes', ${at}, ${at}, ${at})`;
  await sql`
    INSERT INTO app.catalog_image (id, upload_id, derivatives, sides, uploaded_by, version, created_at, updated_at)
    VALUES (${image}, ${upload}, 0, '{}', ${admin}, 1, ${at}, ${at})`;
  await sql`
    UPDATE app.catalog_image
    SET decision = 'approved', kind = 'representative', rights_basis = 'owned', source = 'Photographie du fondateur',
        alt_text = 'Un ventilateur, vu de face', approved_by = ${admin}, approved_at = ${at}, decided_by = ${admin},
        decided_at = ${at}, version = 2, updated_at = ${at}
    WHERE id = ${image}`;
  await sql`UPDATE app.catalog_image SET derivatives = 1, sides = '{160,320,640,1200}' WHERE id = ${image}`;
  return image;
}

/**
 * The entry's published version again, one number later, by `by`: nothing else changed but its title or its photos,
 * representative ones, the first the main one (ADR-084), if given.
 */
export async function nextVersion(
  tx: TransactionSql,
  entryId: string,
  next: {
    readonly by: string;
    readonly at: string;
    readonly title?: string;
    readonly imageId?: string;
    readonly moreImageIds?: readonly string[];
  },
): Promise<void> {
  const { by, at, title = null, imageId = null, moreImageIds = [] } = next;
  await tx`
    INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                     title, brand, model, generic, pack_count, pack_container, size_value, size_unit,
                                     attributes, required_attribute_keys, conditions, aliases, image_id, image_kind,
                                     more_image_ids, placeholder, saved_at, saved_by)
    SELECT entry_id, kind, category_id, number + 1, 'draft', ready_for_review, schema_version,
           COALESCE(${title}, title), brand, model, generic, pack_count, pack_container, size_value, size_unit,
           attributes, required_attribute_keys, conditions, aliases, COALESCE(${imageId}, image_id),
           CASE WHEN ${imageId}::text IS NULL THEN image_kind ELSE 'representative' END,
           CASE WHEN ${imageId}::text IS NULL THEN more_image_ids ELSE ${[...moreImageIds]}::text[] END,
           placeholder AND ${imageId}::text IS NULL, ${at}, ${by}
    FROM app.catalog_version
    WHERE entry_id = ${entryId} AND state = 'published'
    ORDER BY number DESC LIMIT 1`;
  await tx`
    UPDATE app.catalog_version SET state = 'published', published_at = ${at}, published_by = ${by}
    WHERE entry_id = ${entryId} AND state = 'draft'`;
}

/** What a planted plan sells and who published it, `at` which instant; what else a test changes in its row. */
export interface PlantedCampaign {
  readonly id: string;
  readonly branchId: string;
  readonly variantId: string;
  readonly imageId: string;
  readonly personId: string;
  readonly places: number;
  readonly at: string;
  readonly change?: Readonly<Record<string, unknown>>;
}

const DAY = 86_400_000;

/**
 * A published plan's row, new pieces of a product its branch sells: two prices and a deposit, open for five days from
 * `at`, collected from two days after it closes. The branch registers the product if it hadn't. The plan's units are
 * the caller's, moved in the same transaction (the deferred `campaign_has_its_units`).
 */
export async function plantCampaign(tx: TransactionSql, plan: PlantedCampaign): Promise<void> {
  const { id, branchId, variantId, places, at } = plan;
  const day = (ahead: number) => new Date(Date.parse(at) + ahead * DAY).toISOString();
  await tx`
    INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                    registered_at, updated_at, version)
    SELECT ${randomId("bpr")}, ${branchId}, ${variantId}, 'new', 'active', 'available', ${at}, ${at}, ${at}, 1
    WHERE NOT EXISTS (SELECT 1 FROM app.branch_product
                      WHERE branch_id = ${branchId} AND variant_id = ${variantId} AND condition = 'new')`;
  const [sold] = await tx<{ merchant_id: string; registration_id: string; number: number; address: string }[]>`
    SELECT b.merchant_id, r.id AS registration_id, v.number, b.address
    FROM app.branch b
    JOIN app.branch_product r ON r.branch_id = b.id AND r.variant_id = ${variantId} AND r.condition = 'new'
    JOIN app.catalog_version v ON v.entry_id = r.variant_id AND v.state = 'published'
    WHERE b.id = ${branchId}`;
  if (sold === undefined) throw new Error("campaign-rows: the branch sells no published product");
  const row = {
    id,
    merchant_id: sold.merchant_id,
    branch_id: branchId,
    registration_id: sold.registration_id,
    variant_id: variantId,
    catalog_version: sold.number,
    condition: "new",
    image_id: plan.imageId,
    simulated: false,
    places,
    minimum: 1,
    warranty_months: 12,
    tiers: tx.json([
      { threshold: 1, price: 15_000 },
      { threshold: 2, price: 12_000 },
    ]),
    upfront: "deposit",
    upfront_xof: 3_000,
    opens_at: at,
    closes_at: day(5),
    cancel_before: day(4),
    pickup_from: day(7),
    pickup_until: day(14),
    pickup_address: sold.address,
    pickup_landmark: null,
    pickup_hours: tx.json([]),
    terms_hash: "d".repeat(64),
    published_by: plan.personId,
    published_at: at,
    ...plan.change,
  };
  await tx`INSERT INTO app.campaign ${tx(row)}`;
}

/** A plan's row with its units set aside, committed together, as a publication leaves them: its id. */
export async function plantedWithUnits(
  sql: Sql,
  plan: Omit<PlantedCampaign, "id" | "at">,
  now: ServerNow,
): Promise<string> {
  const campaignId = randomId("pl");
  const { branchId, variantId, personId, places: units } = plan;
  await sql.begin(async (tx) => {
    const at = new Date(Number(now.epochMicroseconds / 1000n)).toISOString();
    await plantCampaign(tx, { ...plan, id: campaignId, at });
    const line = await lockLine(tx, { branchId, variantId, condition: "new" });
    const made = { key: randomUUID(), requestId: `req_${"p".repeat(22)}`, now };
    const filled = await fillPool(tx, line, { campaignId, personId, units }, made);
    if ("refusal" in filled) throw new Error("campaign-rows: the branch has fewer free units than the plan's places");
  });
  return campaignId;
}

/** How a planted plan ended, `at` which instant: cancelled by `by` of its shop, or closed with nobody. */
export async function plantEnd(
  tx: ISql,
  end: {
    readonly campaignId: string;
    readonly at: string;
    readonly by?: string;
    readonly change?: PlantedCampaign["change"];
  },
): Promise<void> {
  const row = {
    id: randomId("cen"),
    campaign_id: end.campaignId,
    outcome: end.by === undefined ? "unsuccessful" : "cancelled",
    confirmed: 0,
    rules: 2,
    cancelled_by: end.by ?? null,
    ended_at: end.at,
    ...end.change,
  };
  await tx`INSERT INTO app.campaign_end ${tx(row)}`;
}

const instant = (epochMicroseconds: bigint) => new Date(Number(epochMicroseconds / 1000n)).toISOString();
const MINUTE_US = 60_000_000n;

/** A planted place, by its id and those of what it was taken with. */
export interface PlantedPlace {
  readonly id: string;
  readonly quoteId: string;
  readonly orderId: string;
  readonly paymentId: string;
}

/** The place `userId` takes in the plan at `now`, for `pieces` or one, by a quote read then or at `read`, its payment asked of `partner`. */
export async function plantPlace(
  tx: TransactionSql,
  of: {
    readonly campaignId: string;
    readonly userId: string;
    readonly partner: PartnerAdapter;
    readonly read?: ServerNow;
    readonly pieces?: number;
  },
  now: ServerNow,
): Promise<PlantedPlace> {
  const { campaignId, userId, partner, read = now, pieces = 1 } = of;
  const [plan] = await tx<(Omit<OrderTerms, "source" | "buyerId"> & { readonly hash: string })[]>`
    SELECT branch_id AS "branchId", variant_id AS "variantId", catalog_version AS "catalogVersion", condition,
           upfront AS "paymentModel", (upfront_xof * ${pieces})::int AS "dueNowXof",
           (CASE upfront WHEN 'full' THEN upfront_xof ELSE app.price_at(tiers, minimum) END * ${pieces})::int AS "maximumXof",
           0 AS "buyerFeesXof", terms_hash AS hash
    FROM app.campaign WHERE id = ${campaignId} FOR UPDATE`;
  const [network] = partner.collectionNetworks;
  if (plan === undefined || network === undefined)
    throw new Error("campaign-rows: no such plan, or nothing to pay with");
  const { hash, ...terms } = plan;
  const [id, quoteId, at] = [randomId("par"), randomId("cqt"), instant(now.epochMicroseconds)];
  await tx`INSERT INTO app.campaign_quote ${tx({
    ...{ id: quoteId, campaign_id: campaignId, user_id: userId, terms_hash: hash, maximum_xof: terms.maximumXof },
    ...{ due_now_xof: terms.dueNowXof, buyer_fees_xof: 0, provisional_xof: terms.maximumXof, networks: [network.id] },
    ...{ outside_zones: false, made_at: instant(read.epochMicroseconds), quantity: pieces },
    expires_at: instant(read.epochMicroseconds + 10n * MINUTE_US),
  })}`;
  // Its order is opened at the place's own instant, which the database holds them to.
  const then = { ...now, epochMicroseconds: BigInt(Date.parse(at)) * 1000n };
  const orderId = await openOrder(tx, { ...terms, source: "campaign", buyerId: userId }, then);
  await tx`INSERT INTO app.participation ${tx({
    ...{ id, campaign_id: campaignId, user_id: userId, quote_id: quoteId, network: network.id, order_id: orderId },
    ...{
      quantity: pieces,
      taken_at: at,
      held_until: instant(now.epochMicroseconds + 5n * MINUTE_US),
      version: 1,
      updated_at: at,
    },
  })}`;
  const started = await startPayment(tx, await lockOrder(tx, orderId), partner, now);
  if (started.outcome !== "started") throw new Error("campaign-rows: a new order already had a payment");
  return { id, quoteId, orderId, paymentId: started.paymentId };
}

/**
 * The partner took what it was asked for: the place's order is paid, and it isn't confirmed yet. Its own reference of it.
 * `forgets` the plan's row, which whoever pays for a place takes first (ADR-079).
 */
export async function payPlace(tx: TransactionSql, placeId: string, now: ServerNow, forgets = false): Promise<string> {
  const [its] = await tx<{ order_id: string; campaign_id: string }[]>`
    SELECT order_id, campaign_id FROM app.participation WHERE id = ${placeId}`;
  if (its === undefined) throw new Error("campaign-rows: no such place");
  if (!forgets) await tx`SELECT 1 FROM app.campaign WHERE id = ${its.campaign_id} FOR NO KEY UPDATE`;
  const order = await lockOrder(tx, its.order_id);
  const debit = taken(now, order.dueNowXof + order.buyerFeesXof);
  const paid = await recordDebit(tx, order, debit, now);
  if (paid.outcome !== "pays") throw new Error(`campaign-rows: the payment ${paid.outcome}`);
  const at = instant(now.epochMicroseconds + 999n);
  await tx`
    UPDATE app.payment SET state = 'confirmed', debit_id = ${paid.debitId}, settled_at = ${at}, updated_at = ${at},
                           provider_reference = ${debit.providerReference}, version = version + 1
    WHERE order_id = ${its.order_id}`;
  return debit.providerReference;
}
/** The place alone is confirmed. */
export async function givePlace(tx: ISql, placeId: string, now: ServerNow): Promise<void> {
  const at = instant(now.epochMicroseconds + 999n);
  await tx`
    UPDATE app.participation SET confirmed_at = ${at}, updated_at = ${at}, version = version + 1 WHERE id = ${placeId}`;
}
/** Both, as the partner's word gives a place (T34). */
export async function confirmPlace(tx: TransactionSql, placeId: string, now: ServerNow): Promise<string> {
  const reference = await payPlace(tx, placeId, now);
  await givePlace(tx, placeId, now);
  return reference;
}
