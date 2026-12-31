// A shop's own photos of a product hold the shapes db/migrations/0115_product_photos.sql gives them, whatever the API
// sends (ADR-104; T7, T9, T14, T59, T71; docs/plans/stage-6-own-photos.md): three places at most, filled when the set
// is made and never after, each by a ready photo of its shop's, one product's alone, sold new, never one Studio took
// off; kept as they were saved, in use for good; and a public copy only of a photo a shop's page or its product has.
// Each test writes its own rows, with random ids, in a transaction rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { AT, branch as shopBranch, variant } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const LATER = "2026-12-24T09:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";

/** A registration of a fresh product at the branch, in that condition; its id. */
async function registered(tx: TransactionSql, branchId: string, condition: "new" | "used" = "new"): Promise<string> {
  const [made, product] = [id("bpr"), await variant(tx)];
  if (condition === "used") {
    // Its next version allows used goods too.
    await tx`
      INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                       title, generic, pack_count, attributes, conditions, aliases, placeholder,
                                       saved_at, saved_by)
      SELECT entry_id, kind, category_id, 2, 'draft', false, schema_version, title, generic, pack_count, attributes,
             ARRAY['new', 'used'], aliases, placeholder, ${AT}, 'usr_admin'
      FROM app.catalog_version WHERE entry_id = ${product} AND number = 1`;
    await tx`UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
             WHERE entry_id = ${product} AND number = 2`;
  }
  await tx`
    INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                    registered_at, updated_at, version)
    VALUES (${made}, ${branchId}, ${product}, ${condition}, 'active', 'available', ${AT}, ${AT}, ${AT}, 1)`;
  return made;
}

/** A shop with two products sold new and one sold used, and its owner. */
async function world(tx: TransactionSql) {
  const at = await shopBranch(tx);
  const owner = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${owner}, 1, ${AT}, ${AT})`;
  const [rice, soap] = [await registered(tx, at.id), await registered(tx, at.id)];
  return { branch: at.id, merchant: at.merchant, owner, rice, soap, used: await registered(tx, at.id, "used") };
}
type World = Awaited<ReturnType<typeof world>>;

/** A photo the owner sent, ready and of a product unless said otherwise; its id. */
async function photo(
  tx: TransactionSql,
  w: World,
  { merchant = w.merchant, purpose = "product_photo", status = "ready" } = {},
): Promise<string> {
  const made = id("upl");
  const ready = status === "ready";
  await tx`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, small_copy, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${made}, ${merchant}, ${w.owner}, ${purpose}, 'image/jpeg', 120000, ${status}, ${ready ? 98_000 : null},
            ${ready ? 1200 : null}, ${ready ? 900 : null}, ${ready && purpose === "product_photo"}, ${LATER}, ${AT},
            ${ready ? AT : null}, ${AT})`;
  return made;
}

/** Details of the product with these photos, in `places` places (theirs unless said otherwise); their id. */
async function details(
  tx: TransactionSql,
  w: World,
  photos: readonly string[],
  { on = w.rice, places = photos.length, at = AT, note = null as string | null } = {},
): Promise<string> {
  const made = id("pdt");
  await tx`
    INSERT INTO app.product_details (id, registration_id, note, photos, saved_by, saved_at)
    VALUES (${made}, ${on}, ${note}, ${places}, ${w.owner}, ${at})`;
  for (const [position, upload] of photos.entries()) await placed(tx, made, position, upload);
  return made;
}
const placed = (tx: TransactionSql, detailsId: string, position: number, upload: string) =>
  tx`INSERT INTO app.product_photo (details_id, position, upload_id) VALUES (${detailsId}, ${position}, ${upload})`;
const ended = (tx: TransactionSql, detailsId: string) =>
  tx`UPDATE app.product_details SET ended_at = ${LATER} WHERE id = ${detailsId}`;
const hidden = (tx: TransactionSql, detailsId: string) =>
  tx`UPDATE app.product_details SET hidden_at = ${LATER} WHERE id = ${detailsId}`;
/** What the transaction would answer at its end. */
const committed = (tx: TransactionSql) => tx`SET CONSTRAINTS ALL IMMEDIATE`;

describe("a product's own photos (app.product_photo)", () => {
  it("are three at most, each in one place, all there when the details are made and none after", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const four = [await photo(tx, w), await photo(tx, w), await photo(tx, w), await photo(tx, w)] as const;
      const made = (photos: readonly string[], places?: number) =>
        sqlState(tx, async (sp) => {
          await details(sp, w, photos, places === undefined ? {} : { places });
          await committed(sp);
        });
      expect(await made(four)).toBe(CHECK);
      expect(await made([four[0], four[0]])).toBe(UNIQUE);
      expect(await made([four[0]], 2)).toBe(REFUSED);
      expect(await made([four[0], four[1]], 1)).toBe(REFUSED);
      // Details with nothing: no note, no recording, no photo.
      expect(await made([])).toBe(CHECK);
      expect(await made(four.slice(0, 3))).toBe("none");
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      const said = await details(tx, w, [four[3]], { on: w.soap });
      const late = await photo(tx, w);
      expect(await sqlState(tx, (sp) => placed(sp, said, 1, late))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => placed(sp, said, 0, late))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => placed(sp, id("pdt"), 0, late))).toBe(REFUSED);
    });
  });

  it("are ready photos of the product's own shop, sold new, one product's alone, never one taken off", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const other = await shopBranch(tx);
      const refused = (upload: string, more: Parameters<typeof details>[3] = {}) =>
        sqlState(tx, (sp) => details(sp, w, [upload], more));
      expect(await refused(await photo(tx, w, { status: "pending" }))).toBe(REFUSED);
      expect(await refused(await photo(tx, w, { purpose: "branch_photo" }))).toBe(REFUSED);
      expect(await refused(await photo(tx, w, { merchant: other.merchant }))).toBe(REFUSED);
      expect(await refused(id("upl"))).toBe(REFUSED);
      expect(await refused(await photo(tx, w), { on: w.used })).toBe(REFUSED);
      const upload = await photo(tx, w);
      const first = await details(tx, w, [upload]);
      expect(await refused(upload, { on: w.soap })).toBe(REFUSED);
      await ended(tx, first);
      expect(await refused(upload, { on: w.soap })).toBe(REFUSED);
      // Hidden for its words, the first; another, shown, still has the photo: it isn't taken off.
      const second = await details(tx, w, [upload], { note: "Neuf", at: LATER });
      await hidden(tx, first);
      await ended(tx, second);
      const third = await details(tx, w, [upload], { at: LATER });
      await ended(tx, third);
      await hidden(tx, second);
      await hidden(tx, third);
      expect(await refused(upload, { at: LATER })).toBe(REFUSED);
    });
  });

  it("are never on what a branch says of itself, whose page has photos of its own", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.product_details (id, branch_id, note, photos, saved_by, saved_at)
                     VALUES (${id("pdt")}, ${w.branch}, 'Ouvert depuis 2019', 1, ${w.owner}, ${AT})`,
        ),
      ).toBe(CHECK);
    });
  });

  it("are kept as saved, their uploads in use for good", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const [upload, free] = [await photo(tx, w), await photo(tx, w)];
      const said = await details(tx, w, [upload]);
      const state = (change: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, change);
      expect(await state((sp) => sp`UPDATE app.product_details SET photos = 0 WHERE id = ${said}`)).toBe(REFUSED);
      expect(await state((sp) => sp`UPDATE app.product_photo SET upload_id = ${free} WHERE details_id = ${said}`)).toBe(
        REFUSED,
      );
      expect(await state((sp) => sp`DELETE FROM app.product_photo WHERE details_id = ${said}`)).toBe(REFUSED);
      expect(await state((sp) => sp`TRUNCATE app.product_photo`)).toBe(REFUSED);
      await ended(tx, said);
      const discard = (one: string) =>
        state(
          (sp) =>
            sp`UPDATE app.upload SET status = 'discarded', discarded_at = ${LATER}, updated_at = ${LATER} WHERE id = ${one}`,
        );
      expect(await discard(upload)).toBe(REFUSED);
      expect(await discard(free)).toBe("none");
    });
  });
});

describe("a photo's public copies (app.branch_photo_copy)", () => {
  it("are of a photo a shop's page or a product has, never of another upload", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const [taken, free] = [await photo(tx, w), await photo(tx, w)];
      await details(tx, w, [taken]);
      const copied = (upload: string) =>
        sqlState(
          tx,
          (sp) => sp`INSERT INTO app.branch_photo_copy (photo_id, key, made, taken_at, updated_at)
                     VALUES (${upload}, ${id("bpc")}, 2, ${LATER}, ${LATER})`,
        );
      expect(await copied(free)).toBe(REFUSED);
      expect(await copied(taken)).toBe("none");
      const page = await photo(tx, w, { purpose: "branch_photo" });
      expect(await copied(page)).toBe(REFUSED);
      await tx`
        INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at)
        VALUES (${page}, ${w.merchant}, ${w.branch}, 0, ${AT})`;
      expect(await copied(page)).toBe("none");
    });
  });
});

describe("the server from before 0115", () => {
  it("still saves a note or a recording, with no photo", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      await tx`
        INSERT INTO app.product_details (id, registration_id, note, upload_id, saved_by, saved_at)
        VALUES (${id("pdt")}, ${w.used}, 'Livré avec sa télécommande', NULL, ${w.owner}, ${AT})`;
      await committed(tx);
      const [row] = await tx`SELECT photos FROM app.product_details WHERE registration_id = ${w.used}`;
      expect(row).toEqual({ photos: 0 });
    });
  });
});
