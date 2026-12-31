// A shop's own details on a product hold the shapes db/migrations/0108_shop_details.sql gives them, whatever the API
// sends (ADR-092; T7, T9, T14, T59, T72; docs/plans/stage-6-shop-details.md): a recording is its branch's own upload,
// with a length; details are made for a product that stands, shown, from a ready recording of that branch, one product's
// alone and never one Studio took off; then they only end, once, and are only hidden, once; a product taken out of the
// shop ends its own; a report is of details still shown, one waiting from an account at a time, kept as received and
// decided once, as the details are. What a branch says of itself (db/migrations/0113_shop_presentation.sql; ADR-099) is
// kept the same way, on the branch in the product's place. Each test writes its own rows, with random ids, in a
// transaction rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { AT, branch as shopBranch, variant } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const LATER = "2026-12-24T09:40:00Z";
const LAST = "2026-12-24T10:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN_KEY = "23503";
const REFUSED = "23000";
const REASON = "Un numéro de téléphone y est donné";

async function person(tx: TransactionSql): Promise<string> {
  const made = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${made}, 1, ${AT}, ${AT})`;
  return made;
}

/** A registration of the variant at the branch, new; its id. */
async function registered(tx: TransactionSql, branchId: string, variantId: string): Promise<string> {
  const made = id("bpr");
  await tx`
    INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                    registered_at, updated_at, version)
    VALUES (${made}, ${branchId}, ${variantId}, 'new', 'active', 'available', ${AT}, ${AT}, ${AT}, 1)`;
  return made;
}

/** A shop with two products and its owner. */
async function world(tx: TransactionSql) {
  const at = await shopBranch(tx);
  const owner = await person(tx);
  const rice = await registered(tx, at.id, await variant(tx));
  const soap = await registered(tx, at.id, await variant(tx));
  return { branch: at.id, merchant: at.merchant, owner, rice, soap };
}
type World = Awaited<ReturnType<typeof world>>;

interface Sound {
  readonly branch?: string | null;
  readonly merchant?: string | null;
  readonly purpose?: string;
  readonly type?: string;
  readonly status?: string;
  readonly ms?: number | null;
  readonly bytes?: number;
  readonly rejection?: string | null;
}

/** An upload, by the owner: a ready recording of the branch's, unless said otherwise; its id. */
async function sound(tx: TransactionSql, w: World, said: Sound = {}): Promise<string> {
  const made = id("upl");
  const { status = "ready" } = said;
  const ready = status === "ready";
  await tx`
    INSERT INTO app.upload (id, merchant_id, branch_id, uploader_id, purpose, content_type, byte_size, status,
                            rejection, ready_byte_size, sound_ms, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${made}, ${said.merchant === undefined ? w.merchant : said.merchant},
            ${said.branch === undefined ? w.branch : said.branch}, ${w.owner}, ${said.purpose ?? "product_voice"},
            ${said.type ?? "audio/mp4"}, ${said.bytes ?? 48_000}, ${status}, ${said.rejection ?? null},
            ${ready ? 47_000 : null}, ${said.ms === undefined ? (ready ? 12_400 : null) : said.ms}, ${LATER}, ${AT},
            ${ready ? AT : null}, ${AT})`;
  return made;
}

interface Said {
  readonly note?: string | null;
  readonly upload?: string | null;
  readonly by?: string;
  readonly at?: string;
  readonly ended?: string | null;
  readonly hidden?: string | null;
}

/** The product's details, a note unless said otherwise; their id. */
async function details(tx: TransactionSql, w: World, registration: string, said: Said = {}): Promise<string> {
  const made = id("pdt");
  await tx`
    INSERT INTO app.product_details (id, registration_id, note, upload_id, saved_by, saved_at, ended_at, hidden_at)
    VALUES (${made}, ${registration}, ${said.note === undefined ? "Livré avec sa télécommande" : said.note},
            ${said.upload ?? null}, ${said.by ?? w.owner}, ${said.at ?? AT}, ${said.ended ?? null},
            ${said.hidden ?? null})`;
  return made;
}
const end = (tx: TransactionSql, detailsId: string, at: string | null = LATER) =>
  tx`UPDATE app.product_details SET ended_at = ${at} WHERE id = ${detailsId}`;
const hide = (tx: TransactionSql, detailsId: string, at: string | null = LATER) =>
  tx`UPDATE app.product_details SET hidden_at = ${at} WHERE id = ${detailsId}`;

describe("a recording among the uploads", () => {
  it("is a branch's own, in its one type, with a length once ready, and at most a million bytes", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const other = await shopBranch(tx);
      const made = (said: Sound) => sqlState(tx, (sp) => sound(sp, w, said));
      expect(await made({})).toBe("none");
      expect(await made({ status: "pending" })).toBe("none");
      for (const said of [
        { branch: null },
        { type: "image/jpeg" },
        { purpose: "branch_photo" },
        { purpose: "branch_photo", branch: null, ms: null },
        { purpose: "branch_photo", type: "image/jpeg", ms: null },
        { bytes: 1_000_001 },
        { ms: null },
        { ms: 999 },
        { ms: 31_001 },
        { status: "pending", ms: 5_000 },
      ]) {
        expect(await made(said), JSON.stringify(said)).toBe(CHECK);
      }
      expect(await made({ branch: other.id })).toBe(FOREIGN_KEY);
      // Too short or too long is a recording's refusal alone.
      expect(await made({ status: "rejected", rejection: "length" })).toBe("none");
      expect(
        await made({
          status: "rejected",
          rejection: "length",
          purpose: "branch_photo",
          type: "image/jpeg",
          branch: null,
        }),
      ).toBe(CHECK);
    });
  });

  it("keeps its branch and its length, and is in use while a product has it or had it", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const second = id("brn");
      await tx`
        INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                                created_at, updated_at)
        SELECT ${second}, merchant_id, ${id("bq")}, 'Deuxième adresse', zone_id, locality_id, address, hours, 1, ${AT}, ${AT}
        FROM app.branch WHERE id = ${w.branch}`;
      const taken = await sound(tx, w);
      const free = await sound(tx, w);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.upload SET branch_id = ${second} WHERE id = ${taken}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`UPDATE app.upload SET sound_ms = 2000 WHERE id = ${taken}`)).toBe(REFUSED);
      const discard = (upload: string) =>
        sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.upload SET status = 'discarded', discarded_at = ${LATER}, updated_at = ${LATER} WHERE id = ${upload}`,
        );
      const said = await details(tx, w, w.rice, { upload: taken });
      expect(await discard(taken)).toBe(REFUSED);
      await end(tx, said);
      expect(await discard(taken)).toBe(REFUSED);
      expect(await discard(free)).toBe("none");
    });
  });
});

describe("a product's details (app.product_details)", () => {
  it("are a note, a recording or both, for a product that stands, shown, one at a time", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const made = (said: Said, registration = w.rice) => sqlState(tx, (sp) => details(sp, w, registration, said));
      expect(await made({ note: null })).toBe(CHECK);
      expect(await made({ note: "" })).toBe(CHECK);
      expect(await made({ note: "a".repeat(301) })).toBe(CHECK);
      expect(await made({ ended: LATER })).toBe(REFUSED);
      expect(await made({ hidden: LATER })).toBe(REFUSED);
      expect(await made({}, id("bpr"))).toBe(REFUSED);
      expect(await made({ by: id("usr") })).toBe(FOREIGN_KEY);
      const first = await details(tx, w, w.rice, { note: "a".repeat(300), upload: await sound(tx, w) });
      expect(await made({ at: LATER })).toBe(UNIQUE);
      await end(tx, first);
      expect(await made({ at: LATER })).toBe("none");
      await tx`UPDATE app.branch_product SET state = 'removed', updated_at = ${LATER}, version = version + 1
               WHERE id = ${w.soap}`;
      expect(await made({}, w.soap)).toBe(REFUSED);
    });
  });

  it("take a ready recording of their branch's, one product's alone, never one taken off", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const other = await shopBranch(tx);
      const refused = (upload: string, registration = w.rice) =>
        sqlState(tx, (sp) => details(sp, w, registration, { upload }));
      expect(await refused(await sound(tx, w, { status: "pending" }))).toBe(REFUSED);
      expect(await refused(await sound(tx, w, { branch: other.id, merchant: other.merchant }))).toBe(REFUSED);
      expect(await refused(id("upl"))).toBe(REFUSED);
      const discarded = await sound(tx, w);
      await tx`UPDATE app.upload SET status = 'discarded', discarded_at = ${LATER}, updated_at = ${LATER}
               WHERE id = ${discarded}`;
      expect(await refused(discarded)).toBe(REFUSED);
      const upload = await sound(tx, w);
      const first = await details(tx, w, w.rice, { upload });
      expect(await refused(upload, w.soap)).toBe(REFUSED);
      await end(tx, first);
      expect(await refused(upload, w.soap)).toBe(REFUSED);
      const second = await details(tx, w, w.rice, { upload, note: null, at: LATER });
      await end(tx, second, LAST);
      // Hidden for its words, the first; the second, shown, still has the recording: it isn't taken off.
      await hide(tx, first);
      const third = await details(tx, w, w.rice, { upload, at: LAST });
      await end(tx, third, LAST);
      await hide(tx, second, LAST);
      await hide(tx, third, LAST);
      expect(await refused(upload)).toBe(REFUSED);
    });
  });

  it("are kept as saved: they only end, once, and are only hidden, once", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const said = await details(tx, w, w.rice);
      const other = await sound(tx, w);
      const state = (change: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, change);
      expect(await state((sp) => sp`UPDATE app.product_details SET note = 'Autre' WHERE id = ${said}`)).toBe(REFUSED);
      expect(await state((sp) => sp`UPDATE app.product_details SET upload_id = ${other} WHERE id = ${said}`)).toBe(
        REFUSED,
      );
      expect(
        await state((sp) => sp`UPDATE app.product_details SET registration_id = ${w.soap} WHERE id = ${said}`),
      ).toBe(REFUSED);
      expect(await state((sp) => sp`UPDATE app.product_details SET saved_at = ${LATER} WHERE id = ${said}`)).toBe(
        REFUSED,
      );
      expect(await state((sp) => end(sp, said, "2026-12-24T08:39:59Z"))).toBe(CHECK);
      await hide(tx, said);
      expect(await state((sp) => hide(sp, said, LAST))).toBe(REFUSED);
      expect(await state((sp) => hide(sp, said, null))).toBe(REFUSED);
      await end(tx, said);
      expect(await state((sp) => end(sp, said, null))).toBe(REFUSED);
      expect(await state((sp) => sp`DELETE FROM app.product_details WHERE id = ${said}`)).toBe(REFUSED);
      expect(await state((sp) => sp`TRUNCATE app.product_details CASCADE`)).not.toBe("none");
    });
  });

  it("end with the product taken out of the shop, whoever takes it out", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const [rice, soap] = [await details(tx, w, w.rice), await details(tx, w, w.soap)];
      await tx`UPDATE app.branch_product SET state = 'paused', updated_at = ${LATER}, version = version + 1
               WHERE id = ${w.rice}`;
      const ends = async () =>
        Object.fromEntries(
          (
            await tx<{ id: string; ended_at: Date | null }[]>`
              SELECT id, ended_at FROM app.product_details WHERE id IN (${rice}, ${soap})`
          ).map((row) => [row.id, row.ended_at?.toISOString() ?? null]),
        );
      expect(await ends()).toEqual({ [rice]: null, [soap]: null });
      await tx`UPDATE app.branch_product SET state = 'removed', updated_at = ${LAST}, version = version + 1
               WHERE id = ${w.rice}`;
      expect(await ends()).toEqual({ [rice]: new Date(LAST).toISOString(), [soap]: null });
    });
  });
});

describe("what a branch says of itself (app.product_details.branch_id, 0113; ADR-099)", () => {
  /** What the branch says of itself, a note unless said otherwise, on a product too when one is named; its id. */
  const presentation = async (tx: TransactionSql, w: World, said: Said & { branch?: string; on?: string } = {}) => {
    const made = id("pdt");
    await tx`
      INSERT INTO app.product_details (id, registration_id, branch_id, note, upload_id, saved_by, saved_at)
      VALUES (${made}, ${said.on ?? null}, ${said.branch ?? w.branch}, ${said.note === undefined ? "Ouvert depuis 2019" : said.note},
              ${said.upload ?? null}, ${w.owner}, ${said.at ?? AT})`;
    return made;
  };

  it("is on a branch or on a product, one of the two, and one at a time for each", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const made = (said: Parameters<typeof presentation>[2]) => sqlState(tx, (sp) => presentation(sp, w, said));
      expect(await made({ on: w.rice })).toBe(CHECK);
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.product_details (id, note, saved_by, saved_at)
                     VALUES (${id("pdt")}, 'Ouvert depuis 2019', ${w.owner}, ${AT})`,
        ),
      ).toBe(REFUSED);
      expect(await made({ branch: id("brn") })).toBe(FOREIGN_KEY);
      expect(await made({ note: null })).toBe(CHECK);
      const first = await presentation(tx, w);
      expect(await made({ at: LATER })).toBe(UNIQUE);
      // Its products' own stand beside it, and another branch's.
      await details(tx, w, w.rice);
      const other = await shopBranch(tx);
      expect(await made({ branch: other.id })).toBe("none");
      await end(tx, first);
      expect(await made({ at: LATER })).toBe("none");
    });
  });

  it("takes a ready recording of that branch, its presentation's alone, never one taken off, and stays its branch's", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const other = await shopBranch(tx);
      const refused = (said: Parameters<typeof presentation>[2]) => sqlState(tx, (sp) => presentation(sp, w, said));
      expect(await refused({ upload: await sound(tx, w, { status: "pending" }) })).toBe(REFUSED);
      expect(await refused({ upload: await sound(tx, w, { branch: other.id, merchant: other.merchant }) })).toBe(
        REFUSED,
      );
      const ofRice = await sound(tx, w);
      await details(tx, w, w.rice, { upload: ofRice });
      expect(await refused({ upload: ofRice })).toBe(REFUSED);
      const upload = await sound(tx, w);
      const first = await presentation(tx, w, { upload });
      expect(await sqlState(tx, (sp) => details(sp, w, w.soap, { upload }))).toBe(REFUSED);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.product_details SET branch_id = ${other.id} WHERE id = ${first}`),
      ).toBe(REFUSED);
      await end(tx, first);
      const second = await presentation(tx, w, { upload, note: null, at: LATER });
      await hide(tx, first);
      await hide(tx, second, LAST);
      await end(tx, second, LAST);
      expect(await refused({ upload, at: LAST })).toBe(REFUSED);
      expect(await refused({ at: LAST })).toBe("none");
    });
  });
});

interface Report {
  readonly id?: string;
  readonly by?: string;
  readonly reason?: string;
  readonly note?: string | null;
  readonly decided?: boolean;
}

/** A report of the details, by a new account unless said otherwise; its id. */
async function report(tx: TransactionSql, detailsId: string, said: Report = {}): Promise<string> {
  const made = said.id ?? id("drp");
  const decided = said.decided === true;
  await tx`
    INSERT INTO app.product_details_report (id, details_id, user_id, reason, note, created_at, decided_at, outcome,
                                            decision_reason, decided_by)
    VALUES (${made}, ${detailsId}, ${said.by ?? (await person(tx))}, ${said.reason ?? "contact_details"},
            ${said.note ?? null}, ${AT}, ${decided ? AT : null}, ${decided ? "kept" : null}, ${decided ? REASON : null},
            ${decided ? "usr_admin" : null})`;
  return made;
}

/** Studio's decision on it. */
const decide = (tx: TransactionSql, reportId: string, outcome: string | null, by: string, at: string | null = LATER) =>
  tx`UPDATE app.product_details_report
     SET decided_at = ${at}, outcome = ${outcome}, decision_reason = ${REASON}, decided_by = ${by}
     WHERE id = ${reportId}`;

describe("a report (app.product_details_report)", () => {
  it("is of details still shown, for a reason we take, and one waits from an account", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const said = await details(tx, w, w.rice);
      const [awa, admin] = [await person(tx), await person(tx)];
      const made = (fields: Report, of = said) => sqlState(tx, (sp) => report(sp, of, fields));
      expect(await made({ reason: "too_expensive" })).toBe(CHECK);
      expect(await made({ note: "" })).toBe(CHECK);
      expect(await made({ decided: true })).toBe(REFUSED);
      expect(await made({}, id("pdt"))).toBe(REFUSED);
      expect(await made({ by: id("usr") })).toBe(FOREIGN_KEY);
      const first = await report(tx, said, { by: awa });
      expect(await made({ by: awa })).toBe(UNIQUE);
      expect(await made({})).toBe("none");
      await decide(tx, first, "kept", admin);
      expect(await made({ by: awa })).toBe("none");
      // Still so once the shop changed them; no longer once Studio took them off.
      await end(tx, said);
      expect(await made({})).toBe("none");
      await hide(tx, said);
      expect(await made({})).toBe(REFUSED);
    });
  });

  it("is kept as received, and decided once, whole, as the details are", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const said = await details(tx, w, w.rice);
      const admin = await person(tx);
      const [one, two] = [await report(tx, said), await report(tx, said)];
      const state = (change: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, change);
      expect(await state((sp) => sp`UPDATE app.product_details_report SET note = 'Autre' WHERE id = ${one}`)).toBe(
        REFUSED,
      );
      expect(await state((sp) => decide(sp, one, null, admin))).not.toBe("none");
      expect(await state((sp) => decide(sp, one, "hidden", admin))).toBe(REFUSED);
      expect(await state((sp) => decide(sp, one, "kept", admin, "2026-12-24T08:39:59Z"))).toBe(CHECK);
      await decide(tx, one, "kept", admin);
      expect(await state((sp) => decide(sp, one, "kept", admin, LAST))).toBe(REFUSED);
      await hide(tx, said);
      expect(await state((sp) => decide(sp, two, "kept", admin))).toBe(REFUSED);
      expect(await state((sp) => decide(sp, two, "hidden", admin))).toBe("none");
      expect(await state((sp) => sp`DELETE FROM app.product_details_report WHERE id = ${two}`)).toBe(REFUSED);
      expect(await state((sp) => sp`TRUNCATE app.product_details_report`)).not.toBe("none");
    });
  });
});
