// The photo library holds the shapes db/migrations/0017_catalog_images.sql gives it, whatever the API
// sends (cat §4.1 to §4.3; ADR-046; FQ40; T14, T59, T64, T71): Studio's own uploads have no merchant,
// may be WebP and may be refused as too small, and keep their checksum; an image is made undecided
// from its uploader's library upload; Studio decides once, on a checked image, and revokes only an
// approved one, for an approved replacement or none; an approval's record never changes; derivatives
// are only made again, while approved; nothing is deleted; a version names only an approved image, as
// it was approved, an exact one on its own variant; a library original is never discarded. Each test
// writes its own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const URL_END = "2026-12-02T08:55:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";
const REQUEST = `req_${"c".repeat(22)}`;
const SUM = "a".repeat(64);
const OTHER_SUM = "b".repeat(64);
const SIDES = [160, 320, 640, 1200];

const id = (prefix: string) => randomId(prefix);

async function user(tx: TransactionSql): Promise<string> {
  const usr = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
  return usr;
}

async function merchant(tx: TransactionSql): Promise<string> {
  const mer = id("mer");
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
  return mer;
}

interface UploadFields {
  merchant?: string | null;
  purpose?: string;
  contentType?: string;
  status?: "pending" | "processing" | "ready" | "rejected";
  rejection?: string | null;
  checksum?: string | null;
}

/** An upload by `usr`: a library upload, ready with its checksum, unless `fields` say otherwise. */
async function upload(sp: TransactionSql, usr: string, fields: UploadFields = {}): Promise<string> {
  const upl = id("upl");
  const status = fields.status ?? "ready";
  const ready = status === "ready";
  const checksum = fields.checksum === undefined ? (ready ? SUM : null) : fields.checksum;
  const rejection = fields.rejection === undefined ? (status === "rejected" ? "type" : null) : fields.rejection;
  await sp`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, rejection,
                            ready_byte_size, width, height, checksum, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${upl}, ${fields.merchant ?? null}, ${usr}, ${fields.purpose ?? "catalog_image"},
            ${fields.contentType ?? "image/jpeg"}, 1000, ${status}, ${rejection}, ${ready ? 900 : null},
            ${ready ? 1600 : null}, ${ready ? 1200 : null}, ${checksum}, ${URL_END}, ${AT}, ${ready ? AT : null}, ${AT})`;
  return upl;
}

/** A library image made from `upl`, undecided at version 1, unless `fields` say otherwise. */
async function image(
  sp: TransactionSql,
  upl: string,
  usr: string,
  fields: { decision?: string; derivatives?: number; version?: number } = {},
): Promise<string> {
  const img = id("img");
  await sp`
    INSERT INTO app.catalog_image (id, upload_id, decision, derivatives, sides, uploaded_by, version, created_at,
                                   updated_at)
    VALUES (${img}, ${upl}, ${fields.decision ?? null}, ${fields.derivatives ?? 0}, '{}'::integer[], ${usr},
            ${fields.version ?? 1}, ${AT}, ${AT})`;
  return img;
}

/**
 * Studio's approval of `img` at `version`, as representative unless `exactFor` names an entry, with
 * `overrides` in place of its fields.
 */
function approve(
  sp: TransactionSql,
  img: string,
  version: number,
  exactFor: string | null = null,
  overrides: Record<string, string | null> = {},
) {
  const fields = {
    decision: "approved",
    kind: exactFor === null ? "representative" : "exact",
    exact_for: exactFor,
    rights_basis: "owned",
    source: "Photo prise par Mon Bro",
    alt_text: "Sac de riz de 25 kg",
    approved_by: "usr_admin",
    approved_at: LATER,
    decided_by: "usr_admin",
    decided_at: LATER,
    version: version + 1,
    updated_at: LATER,
    ...overrides,
  };
  return sp`UPDATE app.catalog_image SET ${sp(fields)} WHERE id = ${img}`;
}

function revoke(sp: TransactionSql, img: string, version: number, replacement: string | null = null) {
  return sp`
    UPDATE app.catalog_image
    SET decision = 'revoked', reason = 'Droits retirés par le photographe', replacement_id = ${replacement},
        decided_by = 'usr_admin', decided_at = ${LATER}, version = ${version + 1}, updated_at = ${LATER}
    WHERE id = ${img}`;
}

/** An approved representative image (at version 2), from a fresh library upload. */
async function approvedImage(tx: TransactionSql, usr: string): Promise<string> {
  const img = await image(tx, await upload(tx, usr), usr);
  await approve(tx, img, 1);
  return img;
}

/** A category with a published schema, a family and one of its variants. */
async function catalog(tx: TransactionSql) {
  const cat = id("cat");
  await tx`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${id("n")}`}, NULL, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                            published_at, published_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin', NULL, NULL)`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat}`;
  const family = id("prd");
  const variant = id("var");
  const other = id("var");
  await tx`INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
           VALUES (${family}, 'family', ${cat}, NULL, 1, ${AT}, ${AT}),
                  (${variant}, 'variant', ${cat}, ${family}, 1, ${AT}, ${AT}),
                  (${other}, 'variant', ${cat}, ${family}, 1, ${AT}, ${AT})`;
  return { cat, family, variant, other };
}

/** A draft version 1 of `entryId` naming `img` as `imageKind`. */
function version(
  sp: TransactionSql,
  entryId: string,
  kind: "family" | "variant",
  cat: string,
  img: string | null,
  imageKind: string | null,
) {
  const variant = kind === "variant";
  return sp`
    INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version, title,
                                     generic, pack_count, attributes, required_attribute_keys, conditions, aliases,
                                     image_id, image_kind, placeholder, saved_at, saved_by)
    VALUES (${entryId}, ${kind}, ${cat}, 1, 'draft', false, 1, 'Riz parfumé · sac de 25 kg',
            ${variant ? true : null}, ${variant ? 1 : null}, '[]'::jsonb, ${variant ? null : []}::text[],
            ${variant ? ["new"] : null}::text[], ${[]}::text[], ${img}, ${imageKind}, false, ${AT}, 'usr_admin')`;
}

function publish(sp: TransactionSql, entryId: string) {
  return sp`UPDATE app.catalog_version SET state = 'published', published_at = ${LATER}, published_by = 'usr_admin'
            WHERE entry_id = ${entryId} AND number = 1`;
}

describe("Studio's library uploads (app.upload)", () => {
  it("have no merchant, and only they", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const mer = await merchant(tx);
      expect(await sqlState(tx, (sp) => upload(sp, usr))).toBe("none");
      expect(await sqlState(tx, (sp) => upload(sp, usr, { merchant: mer }))).toBe(CHECK);
      for (const purpose of ["branch_photo", "catalog_photo", "verification_document"]) {
        expect(await sqlState(tx, (sp) => upload(sp, usr, { purpose, checksum: null }))).toBe(CHECK);
        expect(await sqlState(tx, (sp) => upload(sp, usr, { purpose, merchant: mer, checksum: null }))).toBe("none");
      }
      expect(await sqlState(tx, (sp) => upload(sp, usr, { purpose: "studio_photo" }))).toBe(CHECK);
    });
  });

  it("may be WebP and refused as too small, and only they", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const mer = await merchant(tx);
      expect(await sqlState(tx, (sp) => upload(sp, usr, { contentType: "image/webp" }))).toBe("none");
      expect(
        await sqlState(tx, (sp) =>
          upload(sp, usr, { purpose: "branch_photo", merchant: mer, contentType: "image/webp", checksum: null }),
        ),
      ).toBe(CHECK);
      expect(await sqlState(tx, (sp) => upload(sp, usr, { contentType: "image/gif" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => upload(sp, usr, { status: "rejected", rejection: "dimensions" }))).toBe("none");
      expect(
        await sqlState(tx, (sp) =>
          upload(sp, usr, { purpose: "catalog_photo", merchant: mer, status: "rejected", rejection: "dimensions" }),
        ),
      ).toBe(CHECK);
    });
  });

  it("carry the checked copy's checksum once ready, as every upload may from now on, and keep it", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const mer = await merchant(tx);
      expect(await sqlState(tx, (sp) => upload(sp, usr, { checksum: null }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => upload(sp, usr, { checksum: "A".repeat(64) }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => upload(sp, usr, { checksum: "a".repeat(63) }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => upload(sp, usr, { status: "processing", checksum: SUM }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => upload(sp, usr, { status: "pending" }))).toBe("none");
      // A merchant's upload checked before 0017 has none; one checked after has one.
      expect(
        await sqlState(tx, (sp) => upload(sp, usr, { purpose: "branch_photo", merchant: mer, checksum: null })),
      ).toBe("none");
      expect(await sqlState(tx, (sp) => upload(sp, usr, { purpose: "branch_photo", merchant: mer }))).toBe("none");

      const ready = await upload(tx, usr);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.upload SET checksum = ${OTHER_SUM} WHERE id = ${ready}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`UPDATE app.upload SET checksum = NULL WHERE id = ${ready}`)).toBe(REFUSED);
      const old = await upload(tx, usr, { purpose: "branch_photo", merchant: mer, checksum: null });
      expect(await sqlState(tx, (sp) => sp`UPDATE app.upload SET checksum = ${SUM} WHERE id = ${old}`)).toBe(REFUSED);
      // The worker writes it with ready, from processing.
      const checking = await upload(tx, usr, { status: "processing" });
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.upload SET status = 'ready', ready_at = ${LATER}, ready_byte_size = 900, width = 1600,
                       height = 1200, checksum = ${SUM}, updated_at = ${LATER} WHERE id = ${checking}`,
        ),
      ).toBe("none");
    });
  });

  it("keep 0009's rules: a ready one's facts stay as written, and its owner is kept", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const mer = await merchant(tx);
      const ready = await upload(tx, usr);
      for (const change of [
        tx`UPDATE app.upload SET width = 800 WHERE id = ${ready}`,
        tx`UPDATE app.upload SET ready_at = ${LATER} WHERE id = ${ready}`,
        tx`UPDATE app.upload SET merchant_id = ${mer} WHERE id = ${ready}`,
        tx`UPDATE app.upload SET status = 'processing' WHERE id = ${ready}`,
      ]) {
        expect(await sqlState(tx, () => change)).toBe(REFUSED);
      }
    });
  });
});

describe("an image (app.catalog_image)", () => {
  it("is made undecided at version 1, from its uploader's own library upload, once", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const other = await user(tx);
      const mer = await merchant(tx);
      const upl = await upload(tx, usr);
      expect(await sqlState(tx, (sp) => image(sp, upl, usr, { decision: "approved" }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => image(sp, upl, usr, { derivatives: 1 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => image(sp, upl, usr, { version: 2 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => image(sp, upl, other))).toBe(REFUSED);
      const photo = await upload(tx, usr, { purpose: "catalog_photo", merchant: mer });
      expect(await sqlState(tx, (sp) => image(sp, photo, usr))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => image(sp, id("upl"), usr))).toBe(REFUSED);
      // Made while its file is still on its way.
      expect(await sqlState(tx, async (sp) => image(sp, await upload(sp, usr, { status: "pending" }), usr))).toBe(
        "none",
      );
      await image(tx, upl, usr);
      expect(await sqlState(tx, (sp) => image(sp, upl, usr))).toBe(UNIQUE);
      // Never from an upload FQ40's retention discarded (made here as it would be, before any image).
      const discarded = await upload(tx, usr);
      await tx`UPDATE app.upload SET status = 'discarded', discarded_at = ${LATER}, updated_at = ${LATER}
               WHERE id = ${discarded}`;
      expect(await sqlState(tx, (sp) => image(sp, discarded, usr))).toBe(REFUSED);
    });
  });

  it("is decided by Studio only once checked, approved or rejected once, and only an approved one revoked", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      for (const status of ["pending", "processing", "rejected"] as const) {
        const waiting = await image(tx, await upload(tx, usr, { status }), usr);
        expect(await sqlState(tx, (sp) => approve(sp, waiting, 1))).toBe(REFUSED);
      }
      const rejected = await image(tx, await upload(tx, usr), usr);
      expect(
        await sqlState(
          tx,
          (
            sp,
          ) => sp`UPDATE app.catalog_image SET decision = 'rejected', decided_by = 'usr_admin', decided_at = ${LATER},
                       version = 2, updated_at = ${LATER} WHERE id = ${rejected}`,
        ),
      ).toBe(CHECK);
      await tx`UPDATE app.catalog_image SET decision = 'rejected', reason = 'Photo floue', decided_by = 'usr_admin',
                 decided_at = ${LATER}, version = 2, updated_at = ${LATER} WHERE id = ${rejected}`;
      expect(await sqlState(tx, (sp) => approve(sp, rejected, 2))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => revoke(sp, rejected, 2))).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_image SET reason = 'Autre motif', version = 3 WHERE id = ${rejected}`,
        ),
      ).toBe(REFUSED);

      const img = await image(tx, await upload(tx, usr), usr);
      expect(await sqlState(tx, (sp) => revoke(sp, img, 1))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => approve(sp, img, 2))).toBe(REFUSED);
      await approve(tx, img, 1);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_image SET decision = 'rejected', reason = 'Photo floue', version = 3
                     WHERE id = ${img}`,
        ),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_image SET decision = NULL, kind = NULL, exact_for = NULL, rights_basis = NULL,
                       source = NULL, alt_text = NULL, approved_by = NULL, approved_at = NULL, decided_by = NULL,
                       decided_at = NULL, version = 3 WHERE id = ${img}`,
        ),
      ).toBe(REFUSED);
      await revoke(tx, img, 2);
      expect(await sqlState(tx, (sp) => approve(sp, img, 3))).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_image SET reason = 'Autre motif', version = 4 WHERE id = ${img}`,
        ),
      ).toBe(REFUSED);
    });
  });

  it("records an approval whole: its rights basis, source, alt text, kind and approver, never changed after", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const img = await image(tx, await upload(tx, usr), usr);
      for (const column of ["kind", "rights_basis", "source", "alt_text", "approved_by", "approved_at"]) {
        expect(await sqlState(tx, (sp) => approve(sp, img, 1, null, { [column]: null }))).toBe(CHECK);
      }
      for (const wrong of [
        { rights_basis: "found" },
        { source: " Mon Bro" },
        { source: "x".repeat(201) },
        { alt_text: "" },
        { alt_text: "x".repeat(161) },
        { decided_by: null },
        { approved_at: "2026-12-01T08:00:00Z" },
        { reason: "Pourquoi pas" },
      ]) {
        expect(await sqlState(tx, (sp) => approve(sp, img, 1, null, wrong))).toBe(CHECK);
      }
      await approve(tx, img, 1);
      for (const change of [
        tx`UPDATE app.catalog_image SET alt_text = 'Autre texte', version = 3 WHERE id = ${img}`,
        tx`UPDATE app.catalog_image SET rights_basis = 'licensed', version = 3 WHERE id = ${img}`,
        tx`UPDATE app.catalog_image SET approved_at = ${AT}, version = 3 WHERE id = ${img}`,
      ]) {
        expect(await sqlState(tx, () => change)).toBe(REFUSED);
      }
      await revoke(tx, img, 2);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.catalog_image SET source = 'Autre', version = 4 WHERE id = ${img}`),
      ).toBe(REFUSED);
      const [kept] = await tx<{ alt_text: string; approved_by: string; decision: string }[]>`
        SELECT alt_text, approved_by, decision FROM app.catalog_image WHERE id = ${img}`;
      expect(kept).toEqual({ alt_text: "Sac de riz de 25 kg", approved_by: "usr_admin", decision: "revoked" });
    });
  });

  it("is exact for one variant's entry, or representative of none", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const { family, variant } = await catalog(tx);
      const img = await image(tx, await upload(tx, usr), usr);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_image SET decision = 'approved', kind = 'exact', rights_basis = 'owned',
                       source = 'Mon Bro', alt_text = 'Riz', approved_by = 'usr_admin', approved_at = ${LATER},
                       decided_by = 'usr_admin', decided_at = ${LATER}, version = 2 WHERE id = ${img}`,
        ),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (
            sp,
          ) => sp`UPDATE app.catalog_image SET decision = 'approved', kind = 'representative', exact_for = ${variant},
                       rights_basis = 'owned', source = 'Mon Bro', alt_text = 'Riz', approved_by = 'usr_admin',
                       approved_at = ${LATER}, decided_by = 'usr_admin', decided_at = ${LATER}, version = 2
                     WHERE id = ${img}`,
        ),
      ).toBe(CHECK);
      expect(await sqlState(tx, (sp) => approve(sp, img, 1, id("var")))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => approve(sp, img, 1, family))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => approve(sp, img, 1, variant))).toBe("none");
    });
  });

  it("is revoked for an approved replacement, never itself, or for none", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const img = await approvedImage(tx, usr);
      const waiting = await image(tx, await upload(tx, usr), usr);
      expect(await sqlState(tx, (sp) => revoke(sp, img, 2, waiting))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => revoke(sp, img, 2, img))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => revoke(sp, img, 2, id("img")))).toBe(REFUSED);
      const gone = await approvedImage(tx, usr);
      await revoke(tx, gone, 2);
      expect(await sqlState(tx, (sp) => revoke(sp, img, 2, gone))).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_image SET replacement_id = ${waiting}, version = 3 WHERE id = ${img}`,
        ),
      ).toBe(CHECK);
      const replacement = await approvedImage(tx, usr);
      expect(await sqlState(tx, (sp) => revoke(sp, img, 2, replacement))).toBe("none");
      expect(await sqlState(tx, async (sp) => revoke(sp, await approvedImage(sp, usr), 2))).toBe("none");
    });
  });

  it("counts its derivatives only up, only while approved, the sides with them, keeping Studio's version", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const waiting = await image(tx, await upload(tx, usr), usr);
      const made = (sp: TransactionSql, img: string, derivatives: number, sides: number[], version: number) =>
        sp`UPDATE app.catalog_image SET derivatives = ${derivatives}, sides = ${sides}::integer[], version = ${version},
             updated_at = ${LATER} WHERE id = ${img}`;
      expect(await sqlState(tx, (sp) => made(sp, waiting, 1, SIDES, 1))).toBe(REFUSED);
      const img = await approvedImage(tx, usr);
      expect(await sqlState(tx, (sp) => made(sp, img, 0, SIDES, 2))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => made(sp, img, 1, [160, 320], 2))).toBe(CHECK);
      // The worker's record keeps the version an operator's If-Match names.
      expect(await sqlState(tx, (sp) => made(sp, img, 1, SIDES, 3))).toBe(REFUSED);
      await made(tx, img, 1, SIDES, 2);
      await made(tx, img, 2, SIDES, 2);
      expect(await sqlState(tx, (sp) => made(sp, img, 1, SIDES, 2))).toBe(REFUSED);
      // A decision makes none.
      expect(
        await sqlState(tx, async (sp) => {
          await revoke(sp, img, 2);
          await sp`UPDATE app.catalog_image SET derivatives = 3 WHERE id = ${img}`;
        }),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (
            sp,
          ) => sp`UPDATE app.catalog_image SET decision = 'revoked', reason = 'Droits retirés', decided_by = 'usr_admin',
                       decided_at = ${LATER}, derivatives = 3, version = 3, updated_at = ${LATER} WHERE id = ${img}`,
        ),
      ).toBe(REFUSED);
      await revoke(tx, img, 2);
      expect(await sqlState(tx, (sp) => made(sp, img, 3, SIDES, 3))).toBe(REFUSED);
    });
  });

  it("ties each decision's fields to that decision while undecided too, never taking a null comparison as a yes", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const { variant } = await catalog(tx);
      const waiting = await image(tx, await upload(tx, usr), usr);
      const approved = await approvedImage(tx, usr);
      for (const fields of [
        {
          kind: "representative",
          rights_basis: "owned",
          source: "Photo prise par Mon Bro",
          alt_text: "Sac de riz de 25 kg",
          approved_by: "usr_admin",
          approved_at: LATER,
        },
        { reason: "Photo floue" },
        { replacement_id: approved },
        { exact_for: variant },
      ]) {
        const change = { ...fields, version: 2, updated_at: LATER };
        expect(
          await sqlState(tx, (sp) => sp`UPDATE app.catalog_image SET ${sp(change)} WHERE id = ${waiting}`),
          Object.keys(fields).join(", "),
        ).toBe(CHECK);
      }
      // A rejected image names no variant either.
      const rejected = await image(tx, await upload(tx, usr), usr);
      await tx`UPDATE app.catalog_image SET decision = 'rejected', reason = 'Photo floue', decided_by = 'usr_admin',
                 decided_at = ${LATER}, version = 2, updated_at = ${LATER} WHERE id = ${rejected}`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_image SET exact_for = ${variant}, version = 3 WHERE id = ${rejected}`,
        ),
      ).toBe(CHECK);
    });
  });

  it("keeps a decision's operator and time, and its squares' sides while it has squares", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const img = await approvedImage(tx, usr);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_image SET decided_by = 'usr_other', version = 3 WHERE id = ${img}`,
        ),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_image SET decided_at = ${URL_END}, version = 3 WHERE id = ${img}`,
        ),
      ).toBe(REFUSED);
      await tx`UPDATE app.catalog_image SET derivatives = 1, sides = ${SIDES}::integer[] WHERE id = ${img}`;
      expect(await sqlState(tx, (sp) => sp`UPDATE app.catalog_image SET sides = '{}' WHERE id = ${img}`)).toBe(CHECK);
    });
  });

  it("keeps its upload, uploader and creation, raises its version by one each decision, and is never deleted", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const img = await image(tx, await upload(tx, usr), usr);
      const other = await upload(tx, usr);
      for (const change of [
        tx`UPDATE app.catalog_image SET upload_id = ${other}, version = 2 WHERE id = ${img}`,
        tx`UPDATE app.catalog_image SET uploaded_by = 'usr_admin', version = 2 WHERE id = ${img}`,
        tx`UPDATE app.catalog_image SET created_at = ${LATER}, version = 2 WHERE id = ${img}`,
        tx`UPDATE app.catalog_image SET updated_at = ${LATER}, version = 2 WHERE id = ${img}`,
        approve(tx, img, 0),
        approve(tx, img, 2),
      ]) {
        expect(await sqlState(tx, () => change)).toBe(REFUSED);
      }
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.catalog_image WHERE id = ${img}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.catalog_image CASCADE`)).toBe(REFUSED);
    });
  });
});

describe("a version naming a library image (T64, T71)", () => {
  it("names only an approved image, never an unknown one", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const { cat, family } = await catalog(tx);
      const waiting = await image(tx, await upload(tx, usr), usr);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, waiting, "representative"))).toBe(CHECK);
      const rejected = await image(tx, await upload(tx, usr), usr);
      await tx`UPDATE app.catalog_image SET decision = 'rejected', reason = 'Photo floue', decided_by = 'usr_admin',
                 decided_at = ${LATER}, version = 2, updated_at = ${LATER} WHERE id = ${rejected}`;
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, rejected, "representative"))).toBe(CHECK);
      const revoked = await approvedImage(tx, usr);
      await revoke(tx, revoked, 2);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, revoked, "representative"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, id("img"), "representative"))).toBe(
        FOREIGN_KEY,
      );
      const img = await approvedImage(tx, usr);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, img, "representative"))).toBe("none");
    });
  });

  it("shows it as approved: an exact image only on its own variant, a representative one as representative", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const { cat, family, variant, other } = await catalog(tx);
      const exact = await image(tx, await upload(tx, usr), usr);
      await approve(tx, exact, 1, variant);
      const representative = await approvedImage(tx, usr);
      expect(await sqlState(tx, (sp) => version(sp, other, "variant", cat, exact, "exact"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => version(sp, variant, "variant", cat, exact, "representative"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => version(sp, variant, "variant", cat, representative, "exact"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, exact, "representative"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => version(sp, variant, "variant", cat, exact, "exact"))).toBe("none");
      expect(await sqlState(tx, (sp) => version(sp, other, "variant", cat, representative, "representative"))).toBe(
        "none",
      );
    });
  });

  it("is published only while its image is approved, and once published keeps naming it after a revocation", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const { cat, family, variant } = await catalog(tx);
      const img = await approvedImage(tx, usr);
      await version(tx, family, "family", cat, img, "representative");
      await version(tx, variant, "variant", cat, img, "representative");
      await publish(tx, family);
      await revoke(tx, img, 2);
      expect(await sqlState(tx, (sp) => publish(sp, variant))).toBe(CHECK);
      const [shown] = await tx<{ image_id: string; state: string }[]>`
        SELECT image_id, state FROM app.catalog_version WHERE entry_id = ${family} AND number = 1`;
      expect(shown).toEqual({ image_id: img, state: "published" });
      // Its draft's image kind alone changed is checked again, as a change of its image.
      const exact = await image(tx, await upload(tx, usr), usr);
      await approve(tx, exact, 1, variant);
      await tx`UPDATE app.catalog_version SET image_id = ${exact}, image_kind = 'exact'
               WHERE entry_id = ${variant} AND number = 1`;
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.catalog_version SET image_kind = 'representative' WHERE entry_id = ${variant} AND number = 1`,
        ),
      ).toBe(CHECK);
      // A draft that still names it is saved again without it, or with another approved image.
      const replacement = await approvedImage(tx, usr);
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.catalog_version SET image_id = ${replacement}, image_kind = 'representative'
                WHERE entry_id = ${variant} AND number = 1`,
        ),
      ).toBe("none");
      expect(await sqlState(tx, (sp) => publish(sp, variant))).toBe("none");
    });
  });
});

describe("a version's one to five photographs (ADR-084; T64, T71; db/migrations/0103)", () => {
  /** `entryId`'s draft with `more` after its main one. */
  const naming = (sp: TransactionSql, entryId: string, more: readonly (string | null)[]) =>
    sp`UPDATE app.catalog_version SET more_image_ids = ${[...more]}::text[] WHERE entry_id = ${entryId} AND number = 1`;

  it("names up to four more after its main one, each once, and none without a main one", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const { cat, family, variant } = await catalog(tx);
      const [main = "", ...more] = await Promise.all(Array.from({ length: 6 }, () => approvedImage(tx, usr)));
      await version(tx, family, "family", cat, main, "representative");
      await version(tx, variant, "variant", cat, null, null);
      const first = more.slice(0, 4);
      expect(await sqlState(tx, (sp) => naming(sp, family, first))).toBe("none");
      for (const wrong of [more, [...first.slice(0, 3), first[0] ?? ""], [main], [first[0] ?? "", null]])
        expect(await sqlState(tx, (sp) => naming(sp, family, wrong)), String(wrong.length)).toBe(CHECK);
      expect(await sqlState(tx, (sp) => naming(sp, variant, first.slice(0, 1)))).toBe(CHECK);
      // Its main one leaves only with the others.
      const without = (sp: TransactionSql, list: string[]) =>
        sp`UPDATE app.catalog_version SET image_id = NULL, image_kind = NULL, more_image_ids = ${list}::text[]
           WHERE entry_id = ${family} AND number = 1`;
      expect(await sqlState(tx, (sp) => without(sp, first))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => without(sp, []))).toBe("none");
    });
  });

  it("names among them only approved ones it may show, an exact one on its own variant alone", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const { cat, family, variant, other } = await catalog(tx);
      const main = await approvedImage(tx, usr);
      const look = await approvedImage(tx, usr);
      const own = await image(tx, await upload(tx, usr), usr);
      await approve(tx, own, 1, variant);
      const waiting = await image(tx, await upload(tx, usr), usr);
      const revoked = await approvedImage(tx, usr);
      await revoke(tx, revoked, 2, look);
      for (const [entry, kind] of [
        [family, "family"],
        [variant, "variant"],
        [other, "variant"],
      ] as const)
        await version(tx, entry, kind, cat, main, "representative");
      for (const wrong of [waiting, revoked, id("img")])
        expect(await sqlState(tx, (sp) => naming(sp, variant, [look, wrong]))).toBe(CHECK);
      for (const entry of [family, other]) expect(await sqlState(tx, (sp) => naming(sp, entry, [own]))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => naming(sp, variant, [own, look]))).toBe("none");
    });
  });

  it("is published only while each is approved, as it was saved, and never changes after", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const { cat, family, variant } = await catalog(tx);
      const [main, second, third] = [
        await approvedImage(tx, usr),
        await approvedImage(tx, usr),
        await approvedImage(tx, usr),
      ];
      await version(tx, family, "family", cat, main, "representative");
      await naming(tx, family, [second, third]);
      await version(tx, variant, "variant", cat, main, "representative");
      await naming(tx, variant, [third]);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_version SET state = 'published', published_at = ${LATER},
                            published_by = 'usr_admin', more_image_ids = ${[third, second]}::text[]
                     WHERE entry_id = ${family} AND number = 1`,
        ),
      ).toBe(REFUSED);
      await publish(tx, family);
      expect(await sqlState(tx, (sp) => naming(sp, family, [third]))).toBe(REFUSED);
      await revoke(tx, third, 2);
      expect(await sqlState(tx, (sp) => publish(sp, variant))).toBe(CHECK);
      const [kept] = await tx<{ more_image_ids: string[] }[]>`
        SELECT more_image_ids FROM app.catalog_version WHERE entry_id = ${family} AND number = 1`;
      expect(kept?.more_image_ids).toEqual([second, third]);
    });
  });

  it("shows them in order: a replacement in its place, once, a withdrawn one gone, only where each fits", async () => {
    await rolledBack(sql, async (tx) => {
      const shown = async (main: string | null, more: readonly string[], entry: string) =>
        (await tx<{ shown: string[] }[]>`SELECT app.images_shown(${main}, ${[...more]}::text[], ${entry}) AS shown`)[0]
          ?.shown;
      const usr = await user(tx);
      const { family, variant } = await catalog(tx);
      const [a, b, c, d] = [
        await approvedImage(tx, usr),
        await approvedImage(tx, usr),
        await approvedImage(tx, usr),
        await approvedImage(tx, usr),
      ];
      const own = await image(tx, await upload(tx, usr), usr);
      await approve(tx, own, 1, variant);
      expect(await shown(null, [], family)).toEqual([]);
      expect(await shown(a, [], family)).toEqual([a]);
      expect(await shown(c, [a, b], family)).toEqual([c, a, b]);
      expect(await shown(own, [a], variant)).toEqual([own, a]);
      expect(await shown(own, [a], family)).toEqual([a]);
      // Replaced by one of its own, or by another; then with none in its place, the next is the main one.
      await revoke(tx, b, 2, c);
      expect(await shown(a, [b, c], family)).toEqual([a, c]);
      expect(await shown(c, [a, b], family)).toEqual([c, a]);
      await revoke(tx, a, 2, d);
      expect(await shown(a, [b, c], family)).toEqual([d, c]);
      await revoke(tx, d, 2);
      expect(await shown(a, [b, c], family)).toEqual([c]);
      await revoke(tx, c, 2);
      expect(await shown(a, [b, c], family)).toEqual([]);
    });
  });
});

describe("the image a version shows (app.image_shown)", () => {
  const shown = async (tx: TransactionSql, named: string, entry: string) =>
    (await tx<{ shown: string | null }[]>`SELECT app.image_shown(${named}, ${entry}) AS shown`)[0]?.shown;

  it("is the image while approved, the replacements followed once revoked, and only where it fits the entry", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const { family, variant, other } = await catalog(tx);
      const representative = await approvedImage(tx, usr);
      const exact = await image(tx, await upload(tx, usr), usr);
      await approve(tx, exact, 1, variant);
      for (const entry of [family, variant, other]) expect(await shown(tx, representative, entry)).toBe(representative);
      expect(await shown(tx, exact, variant)).toBe(exact);
      expect(await shown(tx, exact, other)).toBeNull();
      expect(await shown(tx, exact, family)).toBeNull();
      // Undecided, rejected, or revoked with no replacement: none.
      const waiting = await image(tx, await upload(tx, usr), usr);
      expect(await shown(tx, waiting, family)).toBeNull();
      const rejected = await image(tx, await upload(tx, usr), usr);
      await tx`UPDATE app.catalog_image SET decision = 'rejected', reason = 'Photo floue', decided_by = 'usr_admin',
                 decided_at = ${LATER}, version = 2, updated_at = ${LATER} WHERE id = ${rejected}`;
      expect(await shown(tx, rejected, family)).toBeNull();
      const dropped = await approvedImage(tx, usr);
      await revoke(tx, dropped, 2);
      expect(await shown(tx, dropped, family)).toBeNull();
      // A chain: first replaced by second, then second by an exact image of the variant. An entry that
      // isn't that variant shows none, never another variant's photograph.
      const first = await approvedImage(tx, usr);
      const second = await approvedImage(tx, usr);
      await revoke(tx, first, 2, second);
      expect(await shown(tx, first, family)).toBe(second);
      await revoke(tx, second, 2, exact);
      expect(await shown(tx, first, variant)).toBe(exact);
      expect(await shown(tx, first, other)).toBeNull();
      expect(await shown(tx, first, family)).toBeNull();
    });
  });
});

describe("the library's originals, jobs and records", () => {
  it("are always in use, so FQ40's retention never discards an original, whatever Studio decided", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const upl = await upload(tx, usr);
      const loose = await upload(tx, usr);
      const img = await image(tx, upl, usr);
      await tx`UPDATE app.catalog_image SET decision = 'rejected', reason = 'Photo floue', decided_by = 'usr_admin',
                 decided_at = ${LATER}, version = 2, updated_at = ${LATER} WHERE id = ${img}`;
      const [use] = await tx<{ kept: boolean; free: boolean }[]>`
        SELECT app.upload_in_use(${upl}) AS kept, app.upload_in_use(${loose}) AS free`;
      expect(use).toEqual({ kept: true, free: false });
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.upload SET status = 'discarded', discarded_at = ${LATER}, updated_at = ${LATER}
                     WHERE id = ${upl}`,
        ),
      ).toBe(REFUSED);
    });
  });

  it("take the worker's two jobs, the audit's four actions and the outbox's two events", async () => {
    await rolledBack(sql, async (tx) => {
      const job = (sp: TransactionSql, kind: string) =>
        sp`INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
           VALUES (${id("job")}, ${kind}, ${id("img")}, 'queued', 0, 0, 0, ${AT}, ${AT}, ${AT})`;
      for (const kind of ["catalog_image.derive", "catalog_image.withdraw"]) {
        expect(await sqlState(tx, (sp) => job(sp, kind))).toBe("none");
      }
      expect(await sqlState(tx, (sp) => job(sp, "catalog_image.publish"))).toBe(CHECK);

      const audit = (sp: TransactionSql, action: string, reason: string | null, target = "catalog_image") =>
        sp`INSERT INTO app.audit_event (id, actor_id, action, target_type, target_id, reason, request_id, occurred_at)
           VALUES (${id("aud")}, 'usr_admin', ${action}, ${target}, 'img_x', ${reason}, ${REQUEST}, ${AT})`;
      for (const action of ["catalog_image.create", "catalog_image.approve"]) {
        expect(await sqlState(tx, (sp) => audit(sp, action, null))).toBe("none");
      }
      for (const action of ["catalog_image.reject", "catalog_image.revoke"]) {
        expect(await sqlState(tx, (sp) => audit(sp, action, null))).toBe(CHECK);
        expect(await sqlState(tx, (sp) => audit(sp, action, "Photo floue"))).toBe("none");
      }
      expect(await sqlState(tx, (sp) => audit(sp, "catalog_image.delete", "Motif"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => audit(sp, "catalog_image.approve", null, "image"))).toBe(CHECK);

      const event = (sp: TransactionSql, type: string, aggregate = "catalog_image") =>
        sp`INSERT INTO app.outbox_event (event_id, event_type, aggregate_type, aggregate_id, aggregate_version,
                                         occurred_at, correlation_id, schema_version, payload)
           VALUES (${id("evt")}, ${type}, ${aggregate}, 'img_x', 2, ${AT}, ${REQUEST}, 1,
                   ${sp.json({ image_id: "img_x", derivatives: 0 })})`;
      for (const type of ["catalog_image.approved", "catalog_image.revoked"]) {
        expect(await sqlState(tx, (sp) => event(sp, type))).toBe("none");
      }
      expect(await sqlState(tx, (sp) => event(sp, "catalog_image.rejected"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => event(sp, "catalog_image.approved", "image"))).toBe(CHECK);
    });
  });
});
