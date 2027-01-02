// Accounts the tests make through the API, which commits: synthetic numbers to make them with, and
// their removal afterwards, with everything the sign-in wrote for them (db/migrations/0004_sign_in.sql),
// so a test file leaves nothing behind for the next.
import { randomInt, randomUUID } from "node:crypto";
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";

/** The numbers this file drew: each file runs alone and removes its accounts (vitest.db.config.ts). */
const drawn = new Set<string>();

/**
 * A number in the synthetic range the project's test data uses (+226 00 …, which no Burkina Faso
 * operator assigns; T60), never one this file drew before: a number drawn twice signed a buyer in to an
 * operator's account made earlier in the file, or met the first sign-in's one-minute resend limit (429).
 * Above +226 00 00 09 99, where the tests' fixed numbers are.
 */
export function syntheticNumber(): string {
  for (;;) {
    const phone = `+22600${String(randomInt(1_000, 1_000_000)).padStart(6, "0")}`;
    if (!drawn.has(phone)) {
      drawn.add(phone);
      return phone;
    }
  }
}

export function installationId(): string {
  return randomUUID();
}

/** What 0058, 0059, 0061, 0066 and 0070 keep of an order, its payments and its money. */
export const KEPT_MONEY = [
  "account_day_entry",
  "payout_event",
  "payout_line",
  "payout",
  "refund_event",
  "refund",
  "payment_event",
  "payment",
  "partner_message",
  "partner_answer",
  "journal_line",
  "journal_entry",
  "debit",
  "campaign_roll",
  "participation",
  "paid_order",
] as const;

/** Does `remove` with the triggers that keep `tables` set aside, in this transaction alone. */
export async function unkept(tx: TransactionSql, tables: readonly string[], remove: () => Promise<unknown>) {
  for (const table of tables) await tx`ALTER TABLE app.${tx(table)} DISABLE TRIGGER USER`;
  await remove();
  for (const table of tables) await tx`ALTER TABLE app.${tx(table)} ENABLE TRIGGER USER`;
}

/**
 * Removes the shops' own details `which` selects, with their reports (0108), and their photos with those photos' public
 * copies' records and jobs (0115), once no offer has them.
 */
async function removeDetails(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  const tables = ["branch_photo_copy", "product_photo", "product_details_report", "product_details"];
  await unkept(tx, tables, async () => {
    const photos = tx`SELECT upload_id FROM app.product_photo WHERE details_id IN (${which})`;
    await tx`DELETE FROM app.job WHERE kind IN ('branch_photo.derive', 'branch_photo.withdraw') AND subject_id IN (${photos})`;
    await tx`DELETE FROM app.branch_photo_copy WHERE photo_id IN (${photos})`;
    await tx`DELETE FROM app.product_photo WHERE details_id IN (${which})`;
    await tx`DELETE FROM app.product_details_report WHERE details_id IN (${which})`;
    await tx`DELETE FROM app.product_details WHERE id IN (${which})`;
  });
}

/** Removes the differences with the partner `which` selects, with their corrections, their proofs and their history. */
export async function removeDifferences(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  const aboutThem = ["correction", "difference_proof", "difference_event", "statement_difference"] as const;
  await unkept(tx, [...aboutThem, "difference"], async () => {
    for (const table of aboutThem) await tx`DELETE FROM app.${tx(table)} WHERE difference_id IN (${which})`;
    await tx`DELETE FROM app.difference WHERE id IN (${which})`;
  });
}

/**
 * Removes the paid orders `which` selects and the payments and debits `unasked` (nobody asked for), with the cases about
 * them, their debits and refunds, the payouts they're in, the journal's entries about them, and what the partner said of
 * them.
 */
export async function removePaidOrders(
  tx: TransactionSql,
  which: PendingQuery<Row[]>,
  unasked: readonly string[] = [],
): Promise<void> {
  const orders = (await tx<{ id: string }[]>`SELECT id FROM app.paid_order WHERE id IN (${which})`).map(({ id }) => id);
  const payments = await tx<{ id: string; debit_id: string | null; reference: string }[]>`
    SELECT id, debit_id, reference FROM app.payment WHERE order_id = ANY(${orders}) OR id = ANY(${unasked as string[]})`;
  if (orders.length === 0 && payments.length === 0 && unasked.length === 0) return;
  // What a plan's places made for their buyers to collect goes before them (0091).
  await removeReservations(
    tx,
    tx`SELECT r.id FROM app.reservation r JOIN app.participation p ON p.id = r.participation_id
       WHERE p.order_id = ANY(${orders})`,
  );
  const payouts = await tx<{ id: string; reference: string }[]>`
    SELECT id, reference FROM app.payout WHERE id IN (SELECT payout_id FROM app.payout_line WHERE order_id = ANY(${orders}))`;
  // What their shops owe goes with the cases that decided it.
  const debts = await tx<{ id: string; reference: string }[]>`
    SELECT s.id, s.reference FROM app.shop_debt s JOIN app.debit d ON d.id = s.debit_id WHERE d.order_id = ANY(${orders})`;
  const debits = [
    ...payments.flatMap(({ debit_id: debit }) => (debit === null ? [] : [debit])),
    ...(
      await tx<{ id: string }[]>`
        SELECT id FROM app.debit WHERE order_id = ANY(${orders}) OR id = ANY(${unasked as string[]})`
    ).map(({ id }) => id),
  ];
  const refunds = await tx<{ id: string; reference: string }[]>`
    SELECT id, reference FROM app.refund WHERE debit_id = ANY(${debits})`;
  const ids = [...payments, ...refunds, ...payouts].map(({ id }) => id);
  const references = [...payments, ...refunds, ...payouts, ...debts].map(({ reference }) => reference);
  await tx`
    DELETE FROM app.job WHERE subject_id = ANY(${ids})
      OR subject_id IN (SELECT id FROM app.partner_message WHERE about_reference = ANY(${references}))`;
  await removeDifferences(
    tx,
    tx`SELECT id FROM app.difference
       WHERE payment_id = ANY(${ids}) OR refund_id = ANY(${ids}) OR payout_id = ANY(${ids})
         OR debt_id = ANY(${debts.map(({ id }) => id)})`,
  );
  await removeCases(
    tx,
    tx`SELECT id FROM app.support_case WHERE payment_id = ANY(${payments.map(({ id }) => id)})
       UNION SELECT case_id FROM app.branch_case
       WHERE order_id = ANY(${orders}) OR payout_id = ANY(${payouts.map(({ id }) => id)})`,
  );
  // One statement: an order names the debit that pays it, and that debit names it back.
  await unkept(
    tx,
    KEPT_MONEY,
    () => tx`
      WITH counted AS (DELETE FROM app.account_day_entry
                       WHERE entry_id IN (SELECT id FROM app.journal_entry WHERE debit_id = ANY(${debits}))),
           left_with AS (DELETE FROM app.payout_event WHERE payout_id = ANY(${ids})),
           shares AS (DELETE FROM app.payout_line WHERE payout_id = ANY(${ids})),
           leaving AS (DELETE FROM app.payout WHERE id = ANY(${ids})),
           back AS (DELETE FROM app.refund_event WHERE refund_id = ANY(${ids})),
           given AS (DELETE FROM app.refund WHERE id = ANY(${ids})),
           steps AS (DELETE FROM app.payment_event WHERE payment_id = ANY(${ids})),
           elsewhere AS (DELETE FROM app.payment_elsewhere WHERE payment_id = ANY(${ids})),
           paid AS (DELETE FROM app.payment WHERE id = ANY(${ids})),
           told AS (DELETE FROM app.partner_message WHERE about_reference = ANY(${references})),
           answered AS (DELETE FROM app.partner_answer WHERE reference = ANY(${references})),
           lines AS (DELETE FROM app.journal_line
                     WHERE entry_id IN (SELECT id FROM app.journal_entry WHERE debit_id = ANY(${debits}))),
           entries AS (DELETE FROM app.journal_entry WHERE debit_id = ANY(${debits})),
           taken AS (DELETE FROM app.debit WHERE id = ANY(${debits})),
           ending AS (DELETE FROM app.job WHERE kind = 'campaign.place'
                        AND subject_id IN (SELECT id FROM app.participation WHERE order_id = ANY(${orders}))),
           looking AS (DELETE FROM app.job WHERE kind = 'purchase.uncollected' AND subject_id = ANY(${orders})),
           roll AS (DELETE FROM app.campaign_roll
                       WHERE participation_id IN (SELECT id FROM app.participation WHERE order_id = ANY(${orders}))),
           places AS (DELETE FROM app.participation WHERE order_id = ANY(${orders}))
      DELETE FROM app.paid_order WHERE id = ANY(${orders})`,
  );
}

/**
 * What 0049 keeps of these variants: the packs followed among them, then their starts and ends with the previews of a
 * stop, which name each other: one statement, the foreign keys checked at its end.
 */
async function removePacks(tx: TransactionSql, variants: PendingQuery<Row[]>): Promise<void> {
  await tx`LOCK TABLE app.daily_pack, app.daily_pack_change, app.daily_pack_stop_preview IN ACCESS EXCLUSIVE MODE`;
  await tx`DELETE FROM app.daily_pack WHERE variant_id IN (${variants})`;
  await tx`ALTER TABLE app.daily_pack_change DISABLE TRIGGER daily_pack_change_kept`;
  await tx`
    WITH previews AS (DELETE FROM app.daily_pack_stop_preview WHERE variant_id IN (${variants}))
    DELETE FROM app.daily_pack_change WHERE variant_id IN (${variants})`;
  await tx`ALTER TABLE app.daily_pack_change ENABLE TRIGGER daily_pack_change_kept`;
}

/**
 * Removes the merchants `merchantIds` with their branches, categories, verification and staff
 * grants, and every other grant the accounts `userIds` hold. Grants, branch photos, submitted
 * documents, the verification's history, catalog proposals with their photos and exchanges, staff
 * invitations, the switches at them, the photo library's images, the branches' registrations and the
 * photos' public copies' records are kept for audit (db/migrations/0006, 0008, 0010, 0012, 0013, 0017,
 * 0018, 0020, 0031), so their
 * delete triggers are set aside for this, in this transaction alone: on again before it commits,
 * and a failure rolls them back with the rest. Their tables are locked first, whole, the grants'
 * then the others', so two files cleaning up at once queue rather than deadlock: the API reads a
 * caller's grants before it touches the other three (services/api/src/verification.ts says so), and the
 * switches before it writes a payout (services/api/src/money/payouts.ts).
 */
export async function removeMerchants(
  tx: TransactionSql,
  merchantIds: readonly string[],
  userIds: readonly string[] = [],
): Promise<void> {
  const merchants = merchantIds as string[];
  const users = userIds as string[];
  await tx`LOCK TABLE app.staff_grant IN ACCESS EXCLUSIVE MODE`;
  await tx`LOCK TABLE app.feature_switch IN ACCESS EXCLUSIVE MODE`;
  await removePaidOrders(
    tx,
    tx`SELECT o.id FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id
       WHERE b.merchant_id = ANY(${merchants}) OR o.user_id = ANY(${users})`,
  );
  await tx`DELETE FROM app.campaign_quote WHERE user_id = ANY(${users})`;
  await tx`LOCK TABLE app.staff_invitation IN ACCESS EXCLUSIVE MODE`;
  await tx`
    LOCK TABLE app.branch_photo_copy, app.branch_photo, app.branch_check_document, app.branch_check_step,
               app.branch_check, app.verification_document, app.verification_event,
               app.catalog_proposal_photo, app.catalog_proposal_exchange, app.catalog_proposal IN ACCESS EXCLUSIVE MODE`;
  await tx`LOCK TABLE app.catalog_image, app.catalog_version IN ACCESS EXCLUSIVE MODE`;
  // What 0023 to 0026 keep: the requests these accounts made, those told to, reported, offered or written on
  // by the merchants' branches or these accounts, and those showing a photo of theirs.
  await removeIntents(
    tx,
    tx`SELECT id FROM app.intent WHERE user_id = ANY(${users})
       UNION SELECT d.intent_id FROM app.intent_dispatch d JOIN app.branch b ON b.id = d.branch_id
             WHERE b.merchant_id = ANY(${merchants})
       UNION SELECT r.intent_id FROM app.intent_report r JOIN app.branch b ON b.id = r.branch_id
             WHERE b.merchant_id = ANY(${merchants}) OR r.user_id = ANY(${users})
       UNION SELECT x.intent_id FROM app.irrelevant_report x JOIN app.branch b ON b.id = x.branch_id
             WHERE b.merchant_id = ANY(${merchants})
       UNION SELECT p.intent_id FROM app.intent_photo p JOIN app.upload u ON u.id = p.upload_id
             WHERE u.merchant_id = ANY(${merchants}) OR u.uploader_id = ANY(${users})
       UNION SELECT o.intent_id FROM app.offer o JOIN app.branch b ON b.id = o.branch_id
             WHERE b.merchant_id = ANY(${merchants})
       UNION SELECT v.intent_id FROM app.offer_version v WHERE v.sent_by = ANY(${users})
       UNION SELECT o.intent_id FROM app.offer_photo p JOIN app.offer o ON o.id = p.offer_id
             JOIN app.upload u ON u.id = p.upload_id
             WHERE u.merchant_id = ANY(${merchants}) OR u.uploader_id = ANY(${users})
       UNION SELECT t.intent_id FROM app.thread t JOIN app.branch b ON b.id = t.branch_id
             WHERE b.merchant_id = ANY(${merchants})
       UNION SELECT t.intent_id FROM app.thread_message m JOIN app.thread t ON t.id = m.thread_id
             WHERE m.sent_by = ANY(${users})
       UNION SELECT t.intent_id FROM app.thread_message_report r JOIN app.thread t ON t.id = r.thread_id
             WHERE r.user_id = ANY(${users})`,
  );
  // What 0108 keeps: what the merchants' branches say of their products and of themselves (0113), and these accounts'
  // reports.
  await removeDetails(
    tx,
    tx`SELECT d.id FROM app.product_details d LEFT JOIN app.branch_product p ON p.id = d.registration_id
         JOIN app.branch b ON b.id = COALESCE(d.branch_id, p.branch_id)
       WHERE b.merchant_id = ANY(${merchants}) OR d.saved_by = ANY(${users})`,
  );
  await unkept(
    tx,
    ["product_details_report"],
    () => tx`DELETE FROM app.product_details_report WHERE user_id = ANY(${users}) OR decided_by = ANY(${users})`,
  );
  // What 0052 keeps: the reservations made at a price of the merchants' branches, or by these accounts.
  await removeReservations(
    tx,
    tx`SELECT r.id FROM app.reservation r JOIN app.branch b ON b.id = r.branch_id
       WHERE r.source <> 'offer' AND (b.merchant_id = ANY(${merchants}) OR r.user_id = ANY(${users}))`,
  );
  // What 0032 keeps: these accounts' other cases, about the account alone, before their evidence uploads go
  // (removeIntents locked the cases' tables).
  await removeCases(
    tx,
    tx`SELECT id FROM app.support_case WHERE user_id = ANY(${users})
       UNION SELECT case_id FROM app.branch_case WHERE merchant_id = ANY(${merchants})`,
  );
  await tx`ALTER TABLE app.staff_grant DISABLE TRIGGER staff_grant_kept`;
  await tx`DELETE FROM app.staff_grant WHERE merchant_id = ANY(${merchants}) OR user_id = ANY(${users})`;
  await tx`ALTER TABLE app.staff_grant ENABLE TRIGGER staff_grant_kept`;
  // What 0012 keeps: the merchants' invitations, and those these accounts accepted.
  await tx`ALTER TABLE app.staff_invitation DISABLE TRIGGER staff_invitation_kept`;
  await tx`DELETE FROM app.staff_invitation WHERE merchant_id = ANY(${merchants}) OR accepted_by = ANY(${users})`;
  await tx`ALTER TABLE app.staff_invitation ENABLE TRIGGER staff_invitation_kept`;
  // What 0008 keeps: the photos and documents of these merchants or made by these accounts, and the
  // merchants' verification history.
  const uploads = tx`SELECT id FROM app.upload WHERE merchant_id = ANY(${merchants}) OR uploader_id = ANY(${users})`;
  // What 0080 keeps: their plans, and those showing a library's image made from one of these uploads.
  await removeCampaigns(
    tx,
    tx`SELECT id FROM app.campaign WHERE merchant_id = ANY(${merchants})
       OR image_id IN (SELECT id FROM app.catalog_image WHERE upload_id IN (${uploads}))`,
  );
  // What 0031 keeps: those photos' public copies' records, and their jobs.
  const photos = tx`SELECT upload_id FROM app.branch_photo WHERE merchant_id = ANY(${merchants}) OR upload_id IN (${uploads})`;
  // A photo's jobs, and any queued for one of these uploads never attached (a test's own).
  await tx`
    DELETE FROM app.job WHERE kind IN ('branch_photo.derive', 'branch_photo.withdraw')
      AND (subject_id IN (${photos}) OR subject_id IN (${uploads}))`;
  await tx`ALTER TABLE app.branch_photo_copy DISABLE TRIGGER branch_photo_copy_kept`;
  await tx`DELETE FROM app.branch_photo_copy WHERE photo_id IN (${photos})`;
  await tx`ALTER TABLE app.branch_photo_copy ENABLE TRIGGER branch_photo_copy_kept`;
  await tx`ALTER TABLE app.branch_photo DISABLE TRIGGER branch_photo_kept`;
  await tx`DELETE FROM app.branch_photo WHERE merchant_id = ANY(${merchants}) OR upload_id IN (${uploads})`;
  await tx`ALTER TABLE app.branch_photo ENABLE TRIGGER branch_photo_kept`;
  // What 0077 keeps: their addresses' own checks, the history and the documents sent with them.
  await unkept(tx, ["branch_check_document", "branch_check_step", "branch_check"], async () => {
    await tx`DELETE FROM app.branch_check_document WHERE merchant_id = ANY(${merchants}) OR upload_id IN (${uploads})`;
    await tx`
      DELETE FROM app.branch_check_step
      WHERE branch_id IN (SELECT id FROM app.branch WHERE merchant_id = ANY(${merchants}))`;
    await tx`DELETE FROM app.branch_check WHERE merchant_id = ANY(${merchants})`;
  });
  await tx`ALTER TABLE app.verification_document DISABLE TRIGGER verification_document_kept`;
  await tx`DELETE FROM app.verification_document WHERE merchant_id = ANY(${merchants}) OR upload_id IN (${uploads})`;
  await tx`ALTER TABLE app.verification_document ENABLE TRIGGER verification_document_kept`;
  await tx`ALTER TABLE app.verification_event DISABLE TRIGGER verification_event_kept`;
  await tx`
    DELETE FROM app.verification_event
    WHERE verification_id IN (SELECT id FROM app.verification WHERE merchant_id = ANY(${merchants}))`;
  await tx`ALTER TABLE app.verification_event ENABLE TRIGGER verification_event_kept`;
  // What 0010 keeps: the merchants' proposals and their photos, and photos these accounts made.
  await tx`ALTER TABLE app.catalog_proposal_photo DISABLE TRIGGER catalog_proposal_photo_kept`;
  await tx`
    DELETE FROM app.catalog_proposal_photo WHERE merchant_id = ANY(${merchants}) OR upload_id IN (${uploads})`;
  await tx`ALTER TABLE app.catalog_proposal_photo ENABLE TRIGGER catalog_proposal_photo_kept`;
  // What 0020 keeps: the proposals' exchanges with Studio.
  await tx`ALTER TABLE app.catalog_proposal_exchange DISABLE TRIGGER catalog_proposal_exchange_kept`;
  await tx`DELETE FROM app.catalog_proposal_exchange WHERE merchant_id = ANY(${merchants})`;
  await tx`ALTER TABLE app.catalog_proposal_exchange ENABLE TRIGGER catalog_proposal_exchange_kept`;
  await tx`ALTER TABLE app.catalog_proposal DISABLE TRIGGER catalog_proposal_kept`;
  await tx`DELETE FROM app.catalog_proposal WHERE merchant_id = ANY(${merchants})`;
  await tx`ALTER TABLE app.catalog_proposal ENABLE TRIGGER catalog_proposal_kept`;
  // What 0017 keeps: the library's images made from these uploads (Studio's, by these accounts).
  await removeImages(tx, tx`SELECT id FROM app.catalog_image WHERE upload_id IN (${uploads})`);
  // Their uploads and the worker's jobs for them (db/migrations/0007).
  await tx`
    DELETE FROM app.job WHERE kind = 'upload.check' AND subject_id IN (
      SELECT id FROM app.upload WHERE merchant_id = ANY(${merchants}) OR uploader_id = ANY(${users}))`;
  await tx`DELETE FROM app.upload WHERE merchant_id = ANY(${merchants}) OR uploader_id = ANY(${users})`;
  await tx`DELETE FROM app.verification WHERE merchant_id = ANY(${merchants})`;
  // What 0065 keeps: their payout accounts, the codes that change them, and the names verified for them.
  await tx`
    DELETE FROM app.job WHERE kind = 'payout_account.check'
      AND subject_id IN (SELECT id FROM app.payout_account WHERE merchant_id = ANY(${merchants}))`;
  await tx`DELETE FROM app.payout_account_code WHERE merchant_id = ANY(${merchants}) OR user_id = ANY(${users})`;
  // And what 0066 does: the payouts of theirs that have no sale left, and what these accounts previewed.
  await unkept(tx, ["payout_event", "payout", "payout_sending_preview"], async () => {
    await tx`DELETE FROM app.payout_event
             WHERE payout_id IN (SELECT id FROM app.payout WHERE merchant_id = ANY(${merchants}))`;
    await tx`DELETE FROM app.payout WHERE merchant_id = ANY(${merchants})`;
    await tx`DELETE FROM app.payout_sending_preview WHERE operator_id = ANY(${users})`;
  });
  await unkept(tx, ["payout_account", "verified_name"], async () => {
    await tx`DELETE FROM app.payout_account WHERE merchant_id = ANY(${merchants})`;
    await tx`DELETE FROM app.verified_name WHERE merchant_id = ANY(${merchants})`;
  });
  await tx`DELETE FROM app.merchant_category WHERE merchant_id = ANY(${merchants})`;
  // What 0018, 0011 and 0028 keep: the merchants' registrations, their stock lines, their ledger and their
  // lines' exceptions.
  const branches = tx`SELECT id FROM app.branch WHERE merchant_id = ANY(${merchants})`;
  // Their staff's guidance sessions at the branches (0042), the sessions' table locked first, as
  // `removeIntents` locks it, before the stock tables.
  await tx`LOCK TABLE app.ai_session IN ACCESS EXCLUSIVE MODE`;
  await removeSessions(tx, tx`SELECT id FROM app.ai_session WHERE branch_id IN (${branches})`);
  await removeStockExceptions(tx, tx`SELECT id FROM app.stock_exception WHERE branch_id IN (${branches})`);
  await removeInquiries(
    tx,
    tx`SELECT id FROM app.price_inquiry WHERE user_id = ANY(${users})
       UNION SELECT inquiry_id FROM app.price_answer WHERE branch_id IN (${branches})`,
  );
  await tx`DELETE FROM app.price_inquiry_notice WHERE branch_id IN (${branches})`;
  // What they keep, and who keeps their shops (0054).
  await tx`DELETE FROM app.favourite WHERE user_id = ANY(${users}) OR branch_id IN (${branches})`;
  // How many times their pages were opened (0112).
  await tx`DELETE FROM app.storefront_day WHERE branch_id IN (${branches})`;
  // Their alerts, with what reached them (0053), and the looks the worker still has to take at these branches' prices.
  await removeAlerts(tx, tx`SELECT id FROM app.price_alert WHERE user_id = ANY(${users})`);
  await tx`DELETE FROM app.job WHERE kind = 'branch_prices.match' AND subject_id IN (${branches})`;
  await removeQuotes(tx, tx`SELECT id FROM app.retail_quote WHERE branch_id IN (${branches})`);
  await tx`LOCK TABLE app.branch_product, app.stock_move, app.branch_stock IN ACCESS EXCLUSIVE MODE`;
  await tx`ALTER TABLE app.branch_product DISABLE TRIGGER branch_product_not_deleted`;
  await tx`DELETE FROM app.branch_product WHERE branch_id IN (${branches})`;
  await tx`ALTER TABLE app.branch_product ENABLE TRIGGER branch_product_not_deleted`;
  await tx`ALTER TABLE app.stock_move DISABLE TRIGGER stock_move_kept`;
  await removeLooks(tx, tx`SELECT id FROM app.stock_move WHERE branch_id IN (${branches})`);
  await tx`DELETE FROM app.stock_move WHERE branch_id IN (${branches})`;
  await tx`ALTER TABLE app.stock_move ENABLE TRIGGER stock_move_kept`;
  await tx`ALTER TABLE app.branch_stock DISABLE TRIGGER branch_stock_kept`;
  await tx`DELETE FROM app.branch_stock WHERE branch_id IN (${branches})`;
  await tx`ALTER TABLE app.branch_stock ENABLE TRIGGER branch_stock_kept`;
  // The packs their first prices followed (0106), with all that was said of them since.
  await removePacks(tx, tx`SELECT variant_id FROM app.daily_pack_change WHERE branch_id IN (${branches})`);
  await removeSwitches(tx, [], merchants);
  await tx`DELETE FROM app.branch WHERE merchant_id = ANY(${merchants})`;
  await tx`DELETE FROM app.merchant WHERE id = ANY(${merchants})`;
}

/**
 * Removes the feature switches set at the localities `localityIds` or their zones, at the merchants
 * `merchantIds`, or at a branch of either. Switches are kept (db/migrations/0013), so their delete
 * trigger is set aside for this, in this transaction alone, after the table is locked whole. Their
 * history stays: it names no key, only ids and names, so it outlives what it switched.
 */
export async function removeSwitches(
  tx: TransactionSql,
  localityIds: readonly string[],
  merchantIds: readonly string[],
): Promise<void> {
  const localities = localityIds as string[];
  const merchants = merchantIds as string[];
  await tx`LOCK TABLE app.feature_switch IN ACCESS EXCLUSIVE MODE`;
  await tx`ALTER TABLE app.feature_switch DISABLE TRIGGER feature_switch_kept`;
  await tx`
    DELETE FROM app.feature_switch
    WHERE locality_id = ANY(${localities}) OR merchant_id = ANY(${merchants})
       OR zone_id IN (SELECT id FROM app.zone WHERE locality_id = ANY(${localities}))
       OR branch_id IN (SELECT id FROM app.branch WHERE locality_id = ANY(${localities}) OR merchant_id = ANY(${merchants}))`;
  await tx`ALTER TABLE app.feature_switch ENABLE TRIGGER feature_switch_kept`;
}

/**
 * Removes the library images `images` names (a query of their ids), every image revoked for one of
 * them, the versions naming any of them, and the worker's jobs for them. The library and the catalog
 * keep these (db/migrations/0015, 0017), so their delete triggers are set aside in this transaction
 * alone. The tests' images are their own Studio accounts', shown only on their own entries, which go
 * with their categories. The caller has locked `app.catalog_image` and `app.catalog_version` whole,
 * before any stock or catalog table (`removeMerchants`, `removeCatalog`), so two files cleaning up at
 * once queue rather than deadlock.
 */
async function removeImages(tx: TransactionSql, images: PendingQuery<Row[]>): Promise<void> {
  const ids = (
    await tx<{ id: string }[]>`
    WITH RECURSIVE gone (id) AS (
      ${images}
      UNION
      SELECT i.id FROM app.catalog_image i JOIN gone ON i.replacement_id = gone.id
    )
    SELECT id FROM gone`
  ).map((row) => row.id);
  if (ids.length === 0) return;
  // What 0040 keeps of those versions: their indexing jobs (a vector is its entry's, removed with it).
  await tx`ALTER TABLE app.catalog_index_job DISABLE TRIGGER catalog_index_job_not_deleted`;
  await tx`
    DELETE FROM app.catalog_index_job j USING app.catalog_version v
    WHERE (v.image_id = ANY(${ids}) OR v.more_image_ids && ${ids}::text[]) AND j.entry_id = v.entry_id AND j.number = v.number`;
  await tx`ALTER TABLE app.catalog_index_job ENABLE TRIGGER catalog_index_job_not_deleted`;
  await tx`ALTER TABLE app.catalog_version DISABLE TRIGGER catalog_version_not_deleted`;
  await tx`DELETE FROM app.catalog_version WHERE image_id = ANY(${ids}) OR more_image_ids && ${ids}::text[]`;
  await tx`ALTER TABLE app.catalog_version ENABLE TRIGGER catalog_version_not_deleted`;
  await tx`DELETE FROM app.job WHERE kind IN ('catalog_image.derive', 'catalog_image.withdraw') AND subject_id = ANY(${ids})`;
  // One statement: an image and those revoked for it go together, the foreign key checked at its end.
  await tx`ALTER TABLE app.catalog_image DISABLE TRIGGER catalog_image_not_deleted`;
  await tx`DELETE FROM app.catalog_image WHERE id = ANY(${ids})`;
  await tx`ALTER TABLE app.catalog_image ENABLE TRIGGER catalog_image_not_deleted`;
}

/**
 * Removes the plans `campaigns` selects, their ends, their jobs and the movements of their units (0079 to 0081): their
 * lines are the caller's to remove.
 */
async function removeCampaigns(tx: TransactionSql, campaigns: PendingQuery<Row[]>): Promise<void> {
  const ids = (await tx<{ id: string }[]>`${campaigns}`).map((row) => row.id);
  if (ids.length === 0) return;
  const moves = tx`SELECT id FROM app.stock_move WHERE campaign_id = ANY(${ids})`;
  await removeStockExceptions(
    tx,
    tx`SELECT id FROM app.stock_exception
       WHERE (branch_id, variant_id) IN (SELECT branch_id, variant_id FROM app.campaign WHERE id = ANY(${ids}))`,
  );
  await removeLooks(tx, moves);
  await tx`DELETE FROM app.job WHERE kind IN ('campaign.close', 'campaign.units') AND subject_id = ANY(${ids})`;
  const kept = ["stock_move", "campaign_check", "campaign_address", "campaign_end", "campaign_decision", "campaign"];
  await unkept(tx, [...kept, "buying_plan_proposal"], async () => {
    await tx`DELETE FROM app.campaign_check WHERE campaign_id = ANY(${ids})`;
    await tx`DELETE FROM app.campaign_address WHERE campaign_id = ANY(${ids})`;
    await tx`DELETE FROM app.stock_move WHERE campaign_id = ANY(${ids})`;
    // The places taken with them went with their orders (`removePaidOrders`).
    await tx`DELETE FROM app.campaign_quote WHERE campaign_id = ANY(${ids})`;
    await tx`DELETE FROM app.buying_plan_proposal WHERE campaign_id = ANY(${ids})`;
    await tx`DELETE FROM app.campaign_end WHERE campaign_id = ANY(${ids})`;
    await tx`DELETE FROM app.campaign_decision WHERE campaign_id = ANY(${ids})`;
    await tx`DELETE FROM app.campaign WHERE id = ANY(${ids})`;
    // The deferred key between the two is judged now: a trigger can't be set back while it waits.
    await tx`SET CONSTRAINTS ALL IMMEDIATE`;
    await tx`SET CONSTRAINTS ALL DEFERRED`;
  });
}

/** Removes the looks the worker still has to take for these movements (0053). */
const removeLooks = (tx: TransactionSql, moves: PendingQuery<Row[]>) =>
  tx`DELETE FROM app.job WHERE kind = 'stock_move.match' AND subject_id IN (${moves})`;

/** Removes the alerts `alerts` selects, their zones and hits with them, and their open jobs. */
export async function removeAlerts(tx: TransactionSql, alerts: PendingQuery<Row[]>): Promise<void> {
  const ids = (await tx<{ id: string }[]>`${alerts}`).map((row) => row.id);
  await tx`DELETE FROM app.price_alert WHERE id = ANY(${ids})`;
  await tx`DELETE FROM app.job WHERE kind = 'price_alert.match' AND subject_id = ANY(${ids})`;
}

/** Removes the savings and the prices they're measured against `which` says (on `f`), which 0055 keeps. */
async function removeSavings(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  await tx`LOCK TABLE app.price_reference, app.saving IN ACCESS EXCLUSIVE MODE`;
  await tx`ALTER TABLE app.saving DISABLE TRIGGER saving_kept`;
  await tx`DELETE FROM app.saving s USING app.purchase p, app.price_reference f
           WHERE p.id = s.purchase_id AND f.reservation_id = p.reservation_id AND ${which}`;
  await tx`ALTER TABLE app.saving ENABLE TRIGGER saving_kept`;
  await tx`ALTER TABLE app.price_reference DISABLE TRIGGER price_reference_kept`;
  await tx`DELETE FROM app.price_reference f WHERE ${which}`;
  await tx`ALTER TABLE app.price_reference ENABLE TRIGGER price_reference_kept`;
}

/**
 * Removes the shops' prices `quotes` selects, which 0050 keeps with everything said of them: the two tables
 * name each other, so one statement, its deferred checks run before the triggers come back.
 */
async function removeQuotes(tx: TransactionSql, quotes: PendingQuery<Row[]>): Promise<void> {
  const ids = (await tx<{ id: string }[]>`${quotes}`).map((row) => row.id);
  if (ids.length === 0) return;
  await removeSavings(tx, tx`f.price_id = ANY(${ids})`);
  // What 0056 and 0114 keep of them: the checks Studio drew, and the drops it showed.
  await tx`
    LOCK TABLE app.price_check, app.price_drop_shown, app.retail_quote, app.retail_quote_version
    IN ACCESS EXCLUSIVE MODE`;
  await tx`ALTER TABLE app.price_check DISABLE TRIGGER price_check_never_deleted`;
  await tx`DELETE FROM app.price_check WHERE price_id = ANY(${ids})`;
  await tx`ALTER TABLE app.price_check ENABLE TRIGGER price_check_never_deleted`;
  await tx`ALTER TABLE app.price_drop_shown DISABLE TRIGGER price_drop_shown_kept`;
  await tx`DELETE FROM app.price_drop_shown WHERE price_id = ANY(${ids})`;
  await tx`ALTER TABLE app.price_drop_shown ENABLE TRIGGER price_drop_shown_kept`;
  await tx`ALTER TABLE app.retail_quote DISABLE TRIGGER retail_quote_never_deleted`;
  await tx`ALTER TABLE app.retail_quote_version DISABLE TRIGGER retail_quote_version_kept`;
  await tx`SET CONSTRAINTS app.retail_quote_says_its_version IMMEDIATE`;
  await tx`
    WITH said AS (DELETE FROM app.retail_quote_version WHERE quote_id = ANY(${ids}))
    DELETE FROM app.retail_quote WHERE id = ANY(${ids})`;
  await tx`SET CONSTRAINTS app.retail_quote_says_its_version DEFERRED`;
  await tx`ALTER TABLE app.retail_quote_version ENABLE TRIGGER retail_quote_version_kept`;
  await tx`ALTER TABLE app.retail_quote ENABLE TRIGGER retail_quote_never_deleted`;
}

/**
 * Removes the prices asked for that `inquiries` selects, which 0051 keeps, with their zones and what shops
 * answered: an answer and what was said of it name each other, as a price and its versions do (`removeQuotes`).
 */
export async function removeInquiries(tx: TransactionSql, inquiries: PendingQuery<Row[]>): Promise<void> {
  const ids = (await tx<{ id: string }[]>`${inquiries}`).map((row) => row.id);
  if (ids.length === 0) return;
  const kept = [
    ["price_answer", "price_answer_never_deleted"],
    ["price_answer_version", "price_answer_version_kept"],
    ["price_inquiry_zone", "price_inquiry_zone_kept"],
    ["price_inquiry", "price_inquiry_kept"],
  ] as const;
  await tx`
    LOCK TABLE app.price_inquiry, app.price_inquiry_zone, app.price_answer, app.price_answer_version
    IN ACCESS EXCLUSIVE MODE`;
  for (const [table, trigger] of kept) {
    await tx`ALTER TABLE ${tx(`app.${table}`)} DISABLE TRIGGER ${tx(trigger)}`;
  }
  await tx`SET CONSTRAINTS app.price_answer_says_its_version IMMEDIATE`;
  await tx`
    WITH said AS (DELETE FROM app.price_answer_version
                  WHERE answer_id IN (SELECT id FROM app.price_answer WHERE inquiry_id = ANY(${ids})))
    DELETE FROM app.price_answer WHERE inquiry_id = ANY(${ids})`;
  await tx`SET CONSTRAINTS app.price_answer_says_its_version DEFERRED`;
  await tx`DELETE FROM app.price_inquiry_zone WHERE inquiry_id = ANY(${ids})`;
  await tx`DELETE FROM app.price_inquiry WHERE id = ANY(${ids})`;
  for (const [table, trigger] of kept) {
    await tx`ALTER TABLE ${tx(`app.${table}`)} ENABLE TRIGGER ${tx(trigger)}`;
  }
}

/**
 * Removes the catalog's products, variants and entries in the categories `categoryIds`, which the
 * catalog keeps (db/migrations/0010, 0015): their delete triggers set aside in this transaction alone, as
 * `removeMerchants` does, once the proposals naming them are gone with their merchants; and the
 * library's images exact for one of these entries (`removeImages`).
 */
export async function removeCatalog(tx: TransactionSql, categoryIds: readonly string[]): Promise<void> {
  const categories = categoryIds as string[];
  // First, as in removeMerchants: the library and the versions, before any stock or catalog table.
  await tx`LOCK TABLE app.catalog_image, app.catalog_version IN ACCESS EXCLUSIVE MODE`;
  // The requests whose revisions name one of these categories' entries (0023), or whose offers sell one
  // (0025), next, as in removeMerchants.
  await removeIntents(
    tx,
    tx`SELECT r.intent_id AS id FROM app.intent_revision r JOIN app.catalog_entry e ON e.id = r.entry_id
       WHERE e.category_id = ANY(${categories})
       UNION SELECT v.intent_id FROM app.offer_version v JOIN app.catalog_entry e ON e.id = v.variant_id
             WHERE e.category_id = ANY(${categories})`,
  );
  await removeReservations(
    tx,
    tx`SELECT r.id FROM app.reservation r JOIN app.catalog_entry e ON e.id = r.variant_id
       WHERE r.source <> 'offer' AND e.category_id = ANY(${categories})`,
  );
  await tx`LOCK TABLE app.product, app.variant IN ACCESS EXCLUSIVE MODE`;
  // What 0018 and 0011 keep of these variants: their registrations and stock lines at any branch,
  // their ledger, their merges and the previews of them.
  await tx`
    LOCK TABLE app.branch_product, app.stock_move, app.branch_stock, app.variant_merge, app.variant_merge_preview
    IN ACCESS EXCLUSIVE MODE`;
  const variants = tx`
    SELECT v.id FROM app.variant v JOIN app.product p ON p.id = v.product_id WHERE p.category_id = ANY(${categories})`;
  await removeCampaigns(tx, tx`SELECT id FROM app.campaign WHERE variant_id IN (${variants})`);
  await removeStockExceptions(tx, tx`SELECT id FROM app.stock_exception WHERE variant_id IN (${variants})`);
  await removeInquiries(tx, tx`SELECT id FROM app.price_inquiry WHERE variant_id IN (${variants})`);
  await tx`DELETE FROM app.favourite WHERE variant_id IN (${variants})`;
  await tx`DELETE FROM app.price_inquiry_notice WHERE variant_id IN (${variants})`;
  await removeQuotes(tx, tx`SELECT id FROM app.retail_quote WHERE variant_id IN (${variants})`);
  await tx`ALTER TABLE app.branch_product DISABLE TRIGGER branch_product_not_deleted`;
  await removeDetails(
    tx,
    tx`SELECT d.id FROM app.product_details d JOIN app.branch_product p ON p.id = d.registration_id
       WHERE p.variant_id IN (${variants})`,
  );
  await tx`DELETE FROM app.branch_product WHERE variant_id IN (${variants})`;
  await tx`ALTER TABLE app.branch_product ENABLE TRIGGER branch_product_not_deleted`;
  const merges = tx`
    SELECT id FROM app.variant_merge WHERE source_variant_id IN (${variants}) OR target_variant_id IN (${variants})`;
  await tx`ALTER TABLE app.stock_move DISABLE TRIGGER stock_move_kept`;
  await removeLooks(tx, tx`SELECT id FROM app.stock_move WHERE variant_id IN (${variants}) OR merge_id IN (${merges})`);
  await tx`DELETE FROM app.stock_move WHERE variant_id IN (${variants}) OR merge_id IN (${merges})`;
  await tx`ALTER TABLE app.stock_move ENABLE TRIGGER stock_move_kept`;
  await tx`ALTER TABLE app.branch_stock DISABLE TRIGGER branch_stock_kept`;
  await tx`DELETE FROM app.branch_stock WHERE variant_id IN (${variants})`;
  await tx`ALTER TABLE app.branch_stock ENABLE TRIGGER branch_stock_kept`;
  await tx`ALTER TABLE app.variant_merge DISABLE TRIGGER variant_merge_kept`;
  await tx`DELETE FROM app.variant_merge WHERE id IN (${merges})`;
  await tx`ALTER TABLE app.variant_merge ENABLE TRIGGER variant_merge_kept`;
  await tx`
    DELETE FROM app.variant_merge_preview
    WHERE source_variant_id IN (${variants}) OR target_variant_id IN (${variants})`;
  await removePacks(tx, variants);
  await tx`ALTER TABLE app.variant DISABLE TRIGGER variant_kept`;
  await tx`
    DELETE FROM app.variant WHERE product_id IN (SELECT id FROM app.product WHERE category_id = ANY(${categories}))`;
  await tx`ALTER TABLE app.variant ENABLE TRIGGER variant_kept`;
  await tx`ALTER TABLE app.product DISABLE TRIGGER product_kept`;
  await tx`DELETE FROM app.product WHERE category_id = ANY(${categories})`;
  await tx`ALTER TABLE app.product ENABLE TRIGGER product_kept`;
  // What 0015 keeps of these categories' catalog entries: their versions, their archives and the
  // previews of them. One statement for the entries: a family and its variants go together, the
  // foreign key checked at its end.
  await tx`
    LOCK TABLE app.catalog_entry, app.catalog_version, app.catalog_archive, app.catalog_archive_preview,
               app.catalog_index_job, app.catalog_embedding
    IN ACCESS EXCLUSIVE MODE`;
  const entries = tx`SELECT id FROM app.catalog_entry WHERE category_id = ANY(${categories})`;
  // Buyers' suggestions naming one of these categories, in what they wrote or corrected, or resolved
  // to one of these entries (0021), with their exchanges.
  await removeSuggestions(
    tx,
    tx`SELECT id FROM app.catalog_suggestion WHERE category_id = ANY(${categories}) OR entry_id IN (${entries})
       UNION SELECT suggestion_id FROM app.catalog_suggestion_exchange WHERE category_id = ANY(${categories})`,
  );
  // A shop type's families among them (0016): the type stays, as a type is never deleted. The
  // search index's rows go with their entries (its foreign key cascades).
  await tx`DELETE FROM app.shop_type_family WHERE family_id IN (${entries})`;
  await tx`ALTER TABLE app.catalog_archive DISABLE TRIGGER catalog_archive_kept`;
  await tx`DELETE FROM app.catalog_archive WHERE entry_id IN (${entries})`;
  await tx`ALTER TABLE app.catalog_archive ENABLE TRIGGER catalog_archive_kept`;
  await tx`DELETE FROM app.catalog_archive_preview WHERE entry_id IN (${entries})`;
  // Their indexing jobs and vectors (0040), which the jobs' own trigger keeps; the worker's `catalog.embed`
  // finds a job gone and finishes.
  await tx`ALTER TABLE app.catalog_index_job DISABLE TRIGGER catalog_index_job_not_deleted`;
  await tx`DELETE FROM app.catalog_index_job WHERE entry_id IN (${entries})`;
  await tx`ALTER TABLE app.catalog_index_job ENABLE TRIGGER catalog_index_job_not_deleted`;
  await tx`DELETE FROM app.catalog_embedding WHERE entry_id IN (${entries})`;
  await tx`ALTER TABLE app.catalog_version DISABLE TRIGGER catalog_version_not_deleted`;
  await tx`DELETE FROM app.catalog_version WHERE category_id = ANY(${categories})`;
  await tx`ALTER TABLE app.catalog_version ENABLE TRIGGER catalog_version_not_deleted`;
  await removeImages(tx, tx`SELECT id FROM app.catalog_image WHERE exact_for IN (${entries})`);
  await tx`ALTER TABLE app.catalog_entry DISABLE TRIGGER catalog_entry_not_deleted`;
  await tx`DELETE FROM app.catalog_entry WHERE category_id = ANY(${categories})`;
  await tx`ALTER TABLE app.catalog_entry ENABLE TRIGGER catalog_entry_not_deleted`;
}

/**
 * Removes the buyers' suggestions `which` names (a query of their ids) with their exchanges, which
 * db/migrations/0021 keeps: their tables locked whole, after any catalog, stock or grant table the caller
 * locked (`removeCatalog`, `removeAccounts`), so two files cleaning up at once queue rather than
 * deadlock; their delete triggers set aside in this transaction alone.
 */
async function removeSuggestions(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  await tx`LOCK TABLE app.catalog_suggestion_exchange, app.catalog_suggestion IN ACCESS EXCLUSIVE MODE`;
  const ids = (await tx<{ id: string }[]>`${which}`).map((row) => row.id);
  if (ids.length === 0) return;
  await tx`ALTER TABLE app.catalog_suggestion_exchange DISABLE TRIGGER catalog_suggestion_exchange_kept`;
  await tx`DELETE FROM app.catalog_suggestion_exchange WHERE suggestion_id = ANY(${ids})`;
  await tx`ALTER TABLE app.catalog_suggestion_exchange ENABLE TRIGGER catalog_suggestion_exchange_kept`;
  await tx`ALTER TABLE app.catalog_suggestion DISABLE TRIGGER catalog_suggestion_kept`;
  await tx`DELETE FROM app.catalog_suggestion WHERE id = ANY(${ids})`;
  await tx`ALTER TABLE app.catalog_suggestion ENABLE TRIGGER catalog_suggestion_kept`;
}

/**
 * Removes the stock lines' exceptions `which` names (a query of their ids) with their snapshots, which
 * db/migrations/0028 keeps: their tables locked whole (by `removeIntents` and `removeMerchants` before the
 * ledger's, by `removeCatalog` after it, each cleanup already serialized by the request tables'
 * locks `removeIntents` takes first), their delete triggers set aside in this transaction alone.
 */
async function removeStockExceptions(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  await tx`LOCK TABLE app.stock_exception_reservation, app.stock_exception IN ACCESS EXCLUSIVE MODE`;
  const ids = (await tx<{ id: string }[]>`${which}`).map((row) => row.id);
  if (ids.length === 0) return;
  await tx`ALTER TABLE app.stock_exception_reservation DISABLE TRIGGER stock_exception_reservation_kept`;
  await tx`DELETE FROM app.stock_exception_reservation WHERE exception_id = ANY(${ids})`;
  await tx`ALTER TABLE app.stock_exception_reservation ENABLE TRIGGER stock_exception_reservation_kept`;
  await tx`ALTER TABLE app.stock_exception DISABLE TRIGGER stock_exception_kept`;
  await tx`DELETE FROM app.stock_exception WHERE id = ANY(${ids})`;
  await tx`ALTER TABLE app.stock_exception ENABLE TRIGGER stock_exception_kept`;
}

/**
 * Removes the guidance sessions `which` selects (0038 keeps them), with their cache rows and leases (0039)
 * and their voice recordings' rows (0041 keeps them too).
 */
async function removeSessions(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  await tx`DELETE FROM app.ai_cache WHERE session_id IN (${which})`;
  await tx`DELETE FROM app.ai_call WHERE session_id IN (${which})`;
  await tx`ALTER TABLE app.voice_recording DISABLE TRIGGER voice_recording_kept`;
  await tx`DELETE FROM app.voice_recording WHERE session_id IN (${which})`;
  await tx`ALTER TABLE app.voice_recording ENABLE TRIGGER voice_recording_kept`;
  await tx`ALTER TABLE app.ai_session DISABLE TRIGGER ai_session_kept`;
  await tx`DELETE FROM app.ai_session WHERE id IN (${which})`;
  await tx`ALTER TABLE app.ai_session ENABLE TRIGGER ai_session_kept`;
}

/**
 * Removes the reservations `which` names with all that follows one (0027, 0029, 0030 and the support cases about
 * them): a request's with it (`removeIntents`), those made at a price (0052), which have none, before the prices and the
 * answers they were made at, and those a plan made (0091), before its places. The caller has locked their tables through
 * `removeIntents`, but for a plan's.
 */
async function removeReservations(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  const ids = (await tx<{ id: string }[]>`${which}`).map((row) => row.id);
  if (ids.length === 0) return;
  const reservations = tx`SELECT pg_catalog.unnest(${ids}::text[])`;
  await removeCases(
    tx,
    tx`SELECT c.id FROM app.support_case c
       WHERE c.reservation_id IN (${reservations})
          OR c.purchase_id IN (SELECT p.id FROM app.purchase p WHERE p.reservation_id IN (${reservations}))`,
  );
  await tx`DELETE FROM app.job WHERE kind IN ('reservation.lapse', 'campaign.purchase') AND subject_id IN (${reservations})`;
  await tx`ALTER TABLE app.pickup_credential DISABLE TRIGGER pickup_credential_kept`;
  await tx`DELETE FROM app.pickup_credential WHERE reservation_id IN (${reservations})`;
  await tx`ALTER TABLE app.pickup_credential ENABLE TRIGGER pickup_credential_kept`;
  const purchases = tx`SELECT id FROM app.purchase WHERE reservation_id IN (${reservations})`;
  await removeSavings(tx, tx`f.reservation_id IN (${reservations})`);
  const reviews = tx`SELECT id FROM app.review WHERE purchase_id IN (${purchases})`;
  await tx`ALTER TABLE app.review_report DISABLE TRIGGER review_report_kept`;
  await tx`DELETE FROM app.review_report WHERE review_id IN (${reviews})`;
  await tx`ALTER TABLE app.review_report ENABLE TRIGGER review_report_kept`;
  await tx`ALTER TABLE app.review_response DISABLE TRIGGER review_response_kept`;
  await tx`DELETE FROM app.review_response WHERE review_id IN (${reviews})`;
  await tx`ALTER TABLE app.review_response ENABLE TRIGGER review_response_kept`;
  await tx`ALTER TABLE app.review DISABLE TRIGGER review_kept`;
  await tx`DELETE FROM app.review WHERE purchase_id IN (${purchases})`;
  await tx`ALTER TABLE app.review ENABLE TRIGGER review_kept`;
  await tx`ALTER TABLE app.pickup_attempt DISABLE TRIGGER pickup_attempt_kept`;
  await tx`DELETE FROM app.pickup_attempt WHERE purchase_id IN (${purchases})`;
  await tx`ALTER TABLE app.pickup_attempt ENABLE TRIGGER pickup_attempt_kept`;
  await tx`ALTER TABLE app.redemption DISABLE TRIGGER redemption_kept`;
  await tx`DELETE FROM app.redemption WHERE reservation_id IN (${reservations})`;
  await tx`ALTER TABLE app.redemption ENABLE TRIGGER redemption_kept`;
  await unkept(tx, ["not_supplied"], () => tx`DELETE FROM app.not_supplied WHERE purchase_id IN (${purchases})`);
  await tx`ALTER TABLE app.purchase DISABLE TRIGGER purchase_kept`;
  await tx`DELETE FROM app.purchase WHERE reservation_id IN (${reservations})`;
  await tx`ALTER TABLE app.purchase ENABLE TRIGGER purchase_kept`;
  const moves = tx`SELECT id FROM app.stock_move WHERE reservation_id IN (${reservations})`;
  await removeStockExceptions(
    tx,
    tx`SELECT e.id FROM app.stock_exception e
       WHERE e.opened_by IN (${moves}) OR e.closed_by IN (${moves})
          OR EXISTS (SELECT 1 FROM app.stock_exception_reservation x
                     WHERE x.exception_id = e.id AND x.reservation_id IN (${reservations}))`,
  );
  await tx`LOCK TABLE app.stock_move IN ACCESS EXCLUSIVE MODE`;
  await tx`ALTER TABLE app.stock_move DISABLE TRIGGER stock_move_kept`;
  await removeLooks(tx, moves);
  await tx`DELETE FROM app.stock_move WHERE reservation_id IN (${reservations})`;
  await tx`ALTER TABLE app.stock_move ENABLE TRIGGER stock_move_kept`;
  await tx`ALTER TABLE app.reservation DISABLE TRIGGER reservation_kept`;
  await tx`DELETE FROM app.reservation WHERE id = ANY(${ids})`;
  await tx`ALTER TABLE app.reservation ENABLE TRIGGER reservation_kept`;
}

/**
 * Removes the requests `which` names (a query of their ids) with the guidance sessions they were
 * published from, which db/migrations/0038 keeps, their revisions, zones, photos and
 * dispatches, which db/migrations/0023 keeps, their reports, which 0024 keeps, their offers with their
 * versions and photos, which 0025 keeps, their threads with their messages and reports, which 0026
 * keeps, and their reservations (`removeReservations`) with their purchases, pickup codes, ledger movements and
 * lapse jobs, which 0027 keeps, with their redemptions and handover attempts, which 0029 keeps, and their reviews with
 * their responses and reports, which 0030 keeps, and the support cases about any of them with their steps and
 * photos, which 0032 keeps: their tables locked whole (the cases' first, ADR-057), after the library and the catalog's versions and before
 * any other stock table (`removeMerchants`, `removeCatalog`), so two files cleaning up at once queue
 * rather than deadlock; their triggers set aside in this transaction alone.
 */
export async function removeIntents(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  await tx`
    LOCK TABLE app.ai_session, app.support_case_proof, app.support_case_photo, app.support_case_event, app.support_case,
               app.review_report, app.review_response, app.review, app.pickup_attempt, app.redemption,
               app.pickup_credential, app.purchase, app.reservation,
               app.thread_message_report,
               app.thread_message, app.thread, app.offer_photo, app.offer_version, app.offer, app.intent_report,
               app.irrelevant_report,
               app.intent_decision, app.intent_removal_preview,
               app.intent_dispatch, app.intent_photo, app.intent_zone, app.intent_revision, app.intent
    IN ACCESS EXCLUSIVE MODE`;
  const ids = (await tx<{ id: string }[]>`${which}`).map((row) => row.id);
  if (ids.length === 0) return;
  // The guidance sessions they were published from (0038) or that guide an offer to them (0042), kept as made.
  await removeSessions(
    tx,
    tx`SELECT id FROM app.ai_session WHERE intent_id = ANY(${ids}) OR lead_intent_id = ANY(${ids})`,
  );
  await removeCases(tx, tx`SELECT id FROM app.support_case WHERE intent_id = ANY(${ids})`);
  await removeReservations(tx, tx`SELECT id FROM app.reservation WHERE intent_id = ANY(${ids})`);
  const threads = tx`SELECT id FROM app.thread WHERE intent_id = ANY(${ids})`;
  await tx`ALTER TABLE app.thread_message_report DISABLE TRIGGER thread_message_report_kept`;
  await tx`DELETE FROM app.thread_message_report WHERE thread_id IN (${threads})`;
  await tx`ALTER TABLE app.thread_message_report ENABLE TRIGGER thread_message_report_kept`;
  await tx`ALTER TABLE app.thread_message DISABLE TRIGGER thread_message_not_deleted`;
  await tx`DELETE FROM app.thread_message WHERE thread_id IN (${threads})`;
  await tx`ALTER TABLE app.thread_message ENABLE TRIGGER thread_message_not_deleted`;
  await tx`DELETE FROM app.thread_seen WHERE thread_id IN (${threads})`;
  await tx`ALTER TABLE app.thread DISABLE TRIGGER thread_kept`;
  await tx`DELETE FROM app.thread WHERE intent_id = ANY(${ids})`;
  await tx`ALTER TABLE app.thread ENABLE TRIGGER thread_kept`;
  const offers = tx`SELECT id FROM app.offer WHERE intent_id = ANY(${ids})`;
  await tx`DELETE FROM app.offer_seen WHERE offer_id IN (${offers})`;
  await tx`ALTER TABLE app.offer_photo DISABLE TRIGGER offer_photo_kept`;
  await tx`DELETE FROM app.offer_photo WHERE offer_id IN (${offers})`;
  await tx`ALTER TABLE app.offer_photo ENABLE TRIGGER offer_photo_kept`;
  // An offer and its versions name each other (`offer_current_version`, checked at commit): one statement,
  // checked at its end, as a request and its revisions below.
  await tx`ALTER TABLE app.offer_version DISABLE TRIGGER offer_version_kept`;
  await tx`ALTER TABLE app.offer DISABLE TRIGGER offer_kept`;
  await tx`SET CONSTRAINTS app.offer_current_version IMMEDIATE`;
  await tx`
    WITH versions AS (DELETE FROM app.offer_version WHERE intent_id = ANY(${ids}))
    DELETE FROM app.offer WHERE intent_id = ANY(${ids})`;
  await tx`SET CONSTRAINTS app.offer_current_version DEFERRED`;
  await tx`ALTER TABLE app.offer_version ENABLE TRIGGER offer_version_kept`;
  await tx`ALTER TABLE app.offer ENABLE TRIGGER offer_kept`;
  await tx`ALTER TABLE app.intent_report DISABLE TRIGGER intent_report_kept`;
  await tx`DELETE FROM app.intent_report WHERE intent_id = ANY(${ids})`;
  await tx`ALTER TABLE app.intent_report ENABLE TRIGGER intent_report_kept`;
  await tx`ALTER TABLE app.irrelevant_report DISABLE TRIGGER irrelevant_report_kept`;
  await tx`DELETE FROM app.irrelevant_report WHERE intent_id = ANY(${ids})`;
  await tx`ALTER TABLE app.irrelevant_report ENABLE TRIGGER irrelevant_report_kept`;
  // Studio's decisions on them and the removals' previews (0035), kept as made.
  await tx`ALTER TABLE app.intent_decision DISABLE TRIGGER intent_decision_kept`;
  await tx`DELETE FROM app.intent_decision WHERE intent_id = ANY(${ids})`;
  await tx`ALTER TABLE app.intent_decision ENABLE TRIGGER intent_decision_kept`;
  await tx`ALTER TABLE app.intent_removal_preview DISABLE TRIGGER intent_removal_preview_kept`;
  await tx`DELETE FROM app.intent_removal_preview WHERE intent_id = ANY(${ids})`;
  await tx`ALTER TABLE app.intent_removal_preview ENABLE TRIGGER intent_removal_preview_kept`;
  await tx`ALTER TABLE app.intent_dispatch DISABLE TRIGGER intent_dispatch_kept`;
  await tx`DELETE FROM app.intent_dispatch WHERE intent_id = ANY(${ids})`;
  await tx`ALTER TABLE app.intent_dispatch ENABLE TRIGGER intent_dispatch_kept`;
  await tx`ALTER TABLE app.intent_photo DISABLE TRIGGER intent_photo_kept`;
  await tx`DELETE FROM app.intent_photo WHERE intent_id = ANY(${ids})`;
  await tx`ALTER TABLE app.intent_photo ENABLE TRIGGER intent_photo_kept`;
  await tx`ALTER TABLE app.intent_zone DISABLE TRIGGER intent_zone_kept`;
  await tx`DELETE FROM app.intent_zone WHERE intent_id = ANY(${ids})`;
  await tx`ALTER TABLE app.intent_zone ENABLE TRIGGER intent_zone_kept`;
  // A request and its revisions name each other (`intent_current_revision`, checked at commit), so they
  // go in one statement, checked at its end: a check left for the commit would hold the tables'
  // triggers from being switched back on.
  await tx`ALTER TABLE app.intent_revision DISABLE TRIGGER intent_revision_kept`;
  await tx`ALTER TABLE app.intent DISABLE TRIGGER intent_kept`;
  await tx`SET CONSTRAINTS app.intent_current_revision IMMEDIATE`;
  await tx`
    WITH revisions AS (DELETE FROM app.intent_revision WHERE intent_id = ANY(${ids}))
    DELETE FROM app.intent WHERE id = ANY(${ids})`;
  await tx`SET CONSTRAINTS app.intent_current_revision DEFERRED`;
  await tx`ALTER TABLE app.intent_revision ENABLE TRIGGER intent_revision_kept`;
  await tx`ALTER TABLE app.intent ENABLE TRIGGER intent_kept`;
}

/**
 * Removes the support cases `which` names (a query of their ids) with their steps and photos, which
 * db/migrations/0032 keeps: their triggers set aside in this transaction alone. The caller has locked
 * their tables (`removeIntents`, which `removeMerchants` calls first).
 */
/** The account accesses `which` selects, with the actions through them, which 0033 keeps. */
async function removeAccesses(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  const ids = (await tx<{ id: string }[]>`${which}`).map((row) => row.id);
  if (ids.length === 0) return;
  await tx`ALTER TABLE app.account_action DISABLE TRIGGER account_action_kept`;
  await tx`DELETE FROM app.account_action WHERE access_id = ANY(${ids})`;
  await tx`ALTER TABLE app.account_action ENABLE TRIGGER account_action_kept`;
  await tx`ALTER TABLE app.account_access DISABLE TRIGGER account_access_kept`;
  await tx`DELETE FROM app.account_access WHERE id = ANY(${ids})`;
  await tx`ALTER TABLE app.account_access ENABLE TRIGGER account_access_kept`;
}

async function removeCases(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  const ids = (await tx<{ id: string }[]>`${which}`).map((row) => row.id);
  if (ids.length === 0) return;
  await removeAccesses(tx, tx`SELECT id FROM app.account_access WHERE case_id = ANY(${ids})`);
  await tx`DELETE FROM app.job WHERE kind = 'purchase_case.end' AND subject_id = ANY(${ids})`;
  // Their shops' sides, which 0062 keeps, and what each keeps of its own.
  const sides = tx`SELECT id FROM app.branch_case WHERE case_id = ANY(${ids})`;
  await unkept(tx, ["branch_case_photo", "branch_case_event", "branch_case"], async () => {
    await tx`DELETE FROM app.branch_case_photo WHERE branch_case_id IN (${sides})`;
    await tx`DELETE FROM app.branch_case_event WHERE branch_case_id IN (${sides})`;
    await tx`DELETE FROM app.branch_case WHERE case_id = ANY(${ids})`;
  });
  // What was attached to it, and what two people decided there.
  await unkept(tx, ["support_case_proof", "correction"], async () => {
    await tx`DELETE FROM app.support_case_proof WHERE case_id = ANY(${ids})`;
    await tx`DELETE FROM app.correction WHERE case_id = ANY(${ids})`;
  });
  await tx`ALTER TABLE app.support_case_photo DISABLE TRIGGER support_case_photo_kept`;
  await tx`DELETE FROM app.support_case_photo WHERE case_id = ANY(${ids})`;
  await tx`ALTER TABLE app.support_case_photo ENABLE TRIGGER support_case_photo_kept`;
  await tx`ALTER TABLE app.support_case_event DISABLE TRIGGER support_case_event_kept`;
  await tx`DELETE FROM app.support_case_event WHERE case_id = ANY(${ids})`;
  await tx`ALTER TABLE app.support_case_event ENABLE TRIGGER support_case_event_kept`;
  // What a shop owes by one of them, and what it gave back of that, which 0068 keeps.
  const debts = tx`SELECT id FROM app.shop_debt WHERE decided_case_id = ANY(${ids})`;
  await unkept(tx, ["shop_debt_return", "refund"], async () => {
    await tx`DELETE FROM app.shop_debt_return WHERE debt_id IN (${debts})`;
    await tx`UPDATE app.refund SET waits_for = NULL WHERE waits_for IN (${debts})`;
  });
  // A case, what was previewed of it, the decision that waited there and what its shop owes name each other: they go in
  // one statement.
  await unkept(
    tx,
    ["support_case", "case_decision_preview", "waiting_decision", "shop_debt"],
    () => tx`
      WITH waiting AS (DELETE FROM app.waiting_decision WHERE case_id = ANY(${ids})),
           previews AS (DELETE FROM app.case_decision_preview WHERE case_id = ANY(${ids})),
           owed AS (DELETE FROM app.shop_debt WHERE decided_case_id = ANY(${ids}))
      DELETE FROM app.support_case WHERE id = ANY(${ids})`,
  );
}

/** Removes the Plans d'achat `which` selects, with their zones and their members, which 0120 keeps. */
export async function removeBuyingPlans(tx: TransactionSql, which: PendingQuery<Row[]>): Promise<void> {
  const ids = (await tx<{ id: string }[]>`${which}`).map((row) => row.id);
  if (ids.length === 0) return;
  // The members' rows before the plans': the order joining takes them in, whole, since their triggers are set aside.
  const tables = [
    "buying_plan",
    "buying_plan_zone",
    "buying_plan_member",
    "buying_plan_member_zone",
    "buying_plan_proposal",
    "buying_plan_decision",
    "buying_plan_report",
  ];
  await unkept(tx, [...tables, "campaign_quote"], async () => {
    // What a buyer accepted relies on no plan that isn't there.
    await tx`UPDATE app.campaign_quote SET buying_plan_id = NULL WHERE buying_plan_id = ANY(${ids})`;
    for (const table of tables.slice(1).reverse())
      await tx`DELETE FROM app.${tx(table)} WHERE buying_plan_id = ANY(${ids})`;
    await tx`DELETE FROM app.buying_plan WHERE id = ANY(${ids})`;
  });
}

/** The categories `roots` and every category under them, the deepest first. */
export async function categoryTree(tx: TransactionSql, roots: readonly string[]): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    WITH RECURSIVE tree (id, depth) AS (
      SELECT id, depth FROM app.category WHERE id = ANY(${roots as string[]})
      UNION
      SELECT c.id, c.depth FROM app.category c JOIN tree ON c.parent_id = tree.id
    )
    SELECT id FROM tree ORDER BY depth DESC, id`;
  return rows.map((row) => row.id);
}

/**
 * Removes the categories `roots` and every category under them (`categoryTree`): their catalog
 * (`removeCatalog`), the interests naming them, and their schema versions, which migration 0014
 * keeps, with its triggers disabled for the cleanup alone. The merchants that declared or proposed in
 * them go first (`removeMerchants`), by the caller.
 */
export async function removeCategories(tx: TransactionSql, roots: readonly string[]): Promise<void> {
  const ids = await categoryTree(tx, roots);
  await removeCatalog(tx, ids);
  await tx`DELETE FROM app.buyer_interest WHERE category_id = ANY(${ids})`;
  await tx`DELETE FROM app.shop_type_category WHERE category_id = ANY(${ids})`;
  // What 0043 keeps: the vocabulary's terms naming these categories, with their history.
  const terms = tx`SELECT id FROM app.ai_vocabulary_term
                   WHERE category_id = ANY(${ids}) OR category_ids OPERATOR(pg_catalog.&&) ${ids}::text[]`;
  await tx`ALTER TABLE app.ai_vocabulary_change DISABLE TRIGGER ai_vocabulary_change_kept`;
  await tx`DELETE FROM app.ai_vocabulary_change WHERE term_id IN (${terms})`;
  await tx`ALTER TABLE app.ai_vocabulary_change ENABLE TRIGGER ai_vocabulary_change_kept`;
  await tx`ALTER TABLE app.ai_vocabulary_term DISABLE TRIGGER ai_vocabulary_term_not_deleted`;
  await tx`DELETE FROM app.ai_vocabulary_term WHERE id IN (${terms})`;
  await tx`ALTER TABLE app.ai_vocabulary_term ENABLE TRIGGER ai_vocabulary_term_not_deleted`;
  await tx`DELETE FROM app.unmet_term WHERE category_id = ANY(${ids})`;
  await tx`LOCK TABLE app.category_schema IN ACCESS EXCLUSIVE MODE`;
  await tx`ALTER TABLE app.category_schema DISABLE TRIGGER category_schema_not_deleted`;
  await tx`DELETE FROM app.category_schema WHERE category_id = ANY(${ids})`;
  await tx`ALTER TABLE app.category_schema ENABLE TRIGGER category_schema_not_deleted`;
  // One statement: a parent and its children go together, the foreign key checked at its end.
  await tx`DELETE FROM app.category WHERE id = ANY(${ids})`;
}

/**
 * Removes the accounts holding `phones`, their sessions, roles, second factors, zones, interests,
 * receipts and suggestions of missing products (`removeSuggestions`), the merchants they own
 * (`removeMerchants`) and their other grants, and the numbers' and installations' codes and limits. Studio's history and audit trail are append-only and name no
 * account by key (db/migrations/0005), so they stay.
 */
export async function removeAccounts(
  sql: Sql,
  phones: readonly string[],
  installations: readonly string[],
): Promise<void> {
  if (phones.length === 0 && installations.length === 0) return;
  const keys = [...phones.map((phone) => `phone:${phone}`), ...installations.map((id) => `installation:${id}`)];
  await sql.begin(async (tx) => {
    // Before anything reads the grants: removeMerchants takes their table whole (see there).
    await tx`LOCK TABLE app.staff_grant IN ACCESS EXCLUSIVE MODE`;
    const users = (
      await tx<{ user_id: string }[]>`
      SELECT user_id FROM app.user_phone WHERE phone_e164 = ANY(${phones as string[]})
    `
    ).map((row) => row.user_id);
    const owned = await tx<{ merchant_id: string }[]>`
      SELECT merchant_id FROM app.staff_grant WHERE role = 'owner' AND user_id = ANY(${users})
    `;
    await removeMerchants(
      tx,
      owned.map((row) => row.merchant_id),
      users,
    );
    // What 0072 keeps: the corrections these operators proposed or decided, of a difference about nothing here.
    await unkept(
      tx,
      ["correction"],
      () => tx`DELETE FROM app.correction WHERE by_operator = ANY(${users}) OR decided_by = ANY(${users})`,
    );
    // What 0033 keeps: the accesses to these accounts, and those their operators opened.
    await removeAccesses(
      tx,
      tx`SELECT id FROM app.account_access WHERE user_id = ANY(${users}) OR operator_id = ANY(${users})`,
    );
    await tx`DELETE FROM app.session_token WHERE session_id IN (SELECT id FROM app.session WHERE user_id = ANY(${users}))`;
    await tx`DELETE FROM app.session WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.second_factor_token WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.studio_second_factor WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.studio_role WHERE user_id = ANY(${users})`;
    // What 0038 keeps: these accounts' guidance sessions, those that published a request gone with it.
    await removeSessions(tx, tx`SELECT id FROM app.ai_session WHERE user_id = ANY(${users})`);
    // What 0041 keeps: these accounts' voice consents.
    await tx`ALTER TABLE app.voice_consent DISABLE TRIGGER voice_consent_kept`;
    await tx`DELETE FROM app.voice_consent WHERE user_id = ANY(${users})`;
    await tx`ALTER TABLE app.voice_consent ENABLE TRIGGER voice_consent_kept`;
    await tx`DELETE FROM app.buyer_zone WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.buyer_interest WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.read_limit WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.idempotency_record WHERE caller_id = ANY(${users})`;
    await removeSuggestions(tx, tx`SELECT id FROM app.catalog_suggestion WHERE buyer_id = ANY(${users})`);
    await tx`DELETE FROM app.user_phone WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.app_user WHERE id = ANY(${users})`;
    await tx`DELETE FROM app.sign_in_code WHERE phone_e164 = ANY(${phones as string[]})`;
    await tx`DELETE FROM app.sign_in_limit WHERE limit_key = ANY(${keys})`;
  });
}
