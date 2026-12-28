// A reservation holds the shapes db/migrations/0027_reservations.sql gives it, whatever the API sends
// (docs/plans/stage-2-reservations.md section 2; spec §4, §9, §14; T1, T13, T22, T23, T59, T72): it is made
// reserved, at version 1, from its offer's own branch and registration, with its offer version's terms, and
// keeps them; it moves one version at a time and ends once; one is held per request and per offer; its
// deadline is never under 24 hours; it is made with its units reserved on its own line, its purchase and a
// current code, and its request reserved until its deadline; once cancelled or expired its units were
// released, once, and no code is current. A request's state reads reserved only while its hold lasts
// (`app.intent_state`). The purchase's reference is a label a person reads out, and the purchase is kept;
// a credential is a 32-byte digest and a sealed copy, one current, voided once. Row-level security is on,
// as on every `app` table (closed.test.ts). From db/migrations/0028_stock_exceptions.sql (spec §9's physical
// exceptions, docs/plans/stage-2-stock-exceptions.md section 2): a line's uncovered units keep
// on_hand + uncovered = free + reserved + pooled, with free stock zero while any is uncovered, and a
// receipt, a merge in or a release covers them first; a line holds an open exception exactly while it has
// uncovered units, naming every reservation then reserved on it, closed once and kept. Each test writes its
// own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const DAY = "2026-12-03T08:40:00Z";
const DEADLINE = "2026-12-03T18:00:00Z";
const WEEK = "2026-12-09T08:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
/** A division by zero: a test's way to undo a savepoint whose checks all passed. */
const DIVIDED = "22012";
const REQUEST = `req_${"d".repeat(22)}`;
const KEY = "00000000-0000-4000-8000-000000000000";

const id = (prefix: string) => randomId(prefix);
const reference = () => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const pick = () => Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  return `${pick()}-${pick()}`;
};

interface World {
  readonly usr: string;
  readonly int: string;
  readonly vrt: string;
  readonly brn: string;
  readonly bpr: string;
  readonly off: string;
  readonly rivalBrn: string;
  readonly rivalBpr: string;
  readonly rivalOff: string;
}

/**
 * A buyer's active request for 2 units of a published variant; two shops' branches registering it new,
 * each holding 5 units free and each having offered 2 at 80 000 F CFA with a 5 000 F CFA fee.
 */
async function world(tx: TransactionSql): Promise<World> {
  const [usr, clerk, cat, prd, vrt, loc, zon, int] = [
    id("usr"),
    id("usr"),
    id("cat"),
    id("prd"),
    id("var"),
    id("loc"),
    id("zon"),
    id("int"),
  ];
  for (const user of [usr, clerk])
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                            published_at, published_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin', NULL, NULL)`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat} AND number = 1`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Smart TV', ${`smart tv ${prd.slice(-6).toLowerCase()}`}, ${AT})`;
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Smart TV · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'smart tv', 'active', 1, ${AT},
            ${AT})`;
  await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description, version,
                            expires_at, created_at, updated_at)
    VALUES (${int}, ${usr}, ${reference()}, 'active', 1, 1, 175000, 'Un téléviseur pour le salon', 1, ${WEEK},
            ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition, quantity,
                                     warranty, accepts_alternatives, created_at)
    VALUES (${int}, 1, ${vrt}, 1, '[]'::jsonb, 'new', 2, 'preferred', false, ${AT})`;
  const shop = async (name: string) => {
    const [mer, brn, bpr, off] = [id("mer"), id("brn"), id("bpr"), id("off")];
    await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
             VALUES (${mer}, ${name}, '+22670123456', 1, ${AT}, ${AT})`;
    await tx`
      INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                              created_at, updated_at)
      VALUES (${brn}, ${mer}, ${id("bq")}, ${name}, ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
    await tx`
      INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                      registered_at, updated_at, version)
      VALUES (${bpr}, ${brn}, ${vrt}, 'new', 'active', 'available', ${AT}, ${AT}, ${AT}, 1)`;
    await tx`INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version)
             VALUES (${brn}, ${vrt}, 'new', 0, 0, 0, 0, 0)`;
    await tx`
      INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                  reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after, pooled_after,
                                  version_after, source, recorder_id, grant_id, idempotency_key, request_id,
                                  recorded_at)
      VALUES (${id("smv")}, ${brn}, ${vrt}, 'new', 'received', 5, 5, 0, 0, 5, 5, 0, 0, 1, 'branch', ${clerk}, 'grt_x',
              ${KEY}, ${REQUEST}, ${AT})`;
    await tx`UPDATE app.branch_stock SET on_hand = 5, free = 5, version = 1, updated_at = ${AT}
             WHERE branch_id = ${brn} AND variant_id = ${vrt} AND condition = 'new'`;
    await tx`INSERT INTO app.offer (id, intent_id, branch_id, registration_id, version, state, created_at, updated_at)
             VALUES (${off}, ${int}, ${brn}, ${bpr}, 1, 'sent', ${AT}, ${AT})`;
    await tx`
      INSERT INTO app.offer_version (offer_id, version, intent_id, intent_revision, intent_expires_at, variant_id,
                                     catalog_version, condition, alternative, quantity, unit_price_xof, fees, total_xof,
                                     valid_until, warranty_months, note, photo_count, sent_by, sent_at)
      VALUES (${off}, 1, ${int}, 1, ${WEEK}, ${vrt}, 1, 'new', false, 2, 80000,
              ${tx.json([{ label: "Livraison", amount_xof: 5000 }])}, 165000, ${DAY}, 12, NULL, 0, ${clerk}, ${AT})`;
    return { brn, bpr, off };
  };
  const awa = await shop("Maison Awa");
  const rival = await shop("Wend Électro");
  return {
    usr,
    int,
    vrt,
    brn: awa.brn,
    bpr: awa.bpr,
    off: awa.off,
    rivalBrn: rival.brn,
    rivalBpr: rival.bpr,
    rivalOff: rival.off,
  };
}

interface Reserving {
  readonly id?: string;
  readonly offer?: string;
  readonly branch?: string;
  readonly registration?: string;
  readonly variant?: string;
  readonly catalogVersion?: number;
  readonly user?: string;
  readonly offerVersion?: number;
  readonly quantity?: number;
  readonly price?: number;
  readonly total?: number;
  readonly state?: string;
  readonly version?: number;
  readonly onHold?: boolean;
  readonly deadline?: string;
  readonly endedAt?: string | null;
}

/** Inserts a reservation of `w.off`'s version 1 (2 units, 165 000 F CFA), unless `r` says otherwise. */
const reservationRow =
  (w: World, r: Reserving = {}) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.reservation (id, user_id, intent_id, offer_id, offer_version, branch_id, registration_id,
                                    variant_id, catalog_version, condition, alternative, quantity, unit_price_xof, fees,
                                    total_xof, deadline, pickup_address, pickup_landmark, pickup_hours, state, on_hold,
                                    version, created_at, updated_at, ended_at)
       VALUES (${r.id ?? id("rsv")}, ${r.user ?? w.usr}, ${w.int}, ${r.offer ?? w.off}, ${r.offerVersion ?? 1},
               ${r.branch ?? w.brn},
               ${r.registration ?? w.bpr}, ${r.variant ?? w.vrt}, ${r.catalogVersion ?? 1}, 'new', false, ${r.quantity ?? 2}, ${r.price ?? 80000},
               ${sp.json([{ label: "Livraison", amount_xof: 5000 }])}, ${r.total ?? 165000}, ${r.deadline ?? DEADLINE},
               'Rue 12', 'Face à la pharmacie', '[]'::jsonb, ${r.state ?? "reserved"}, ${r.onHold ?? false},
               ${r.version ?? 1}, ${AT}, ${AT}, ${r.endedAt ?? null})`;

/** A movement of `brn`'s line for reservation `rsv`: 2 units reserved at version 2 unless `m` says otherwise. */
const movement =
  (
    w: World,
    rsv: string,
    m: {
      reason?: string;
      delta?: [number, number, number, number];
      after?: [number, number, number, number];
      version?: number;
      branch?: string;
      recorder?: string;
      key?: string | null;
      source?: string;
    } = {},
  ) =>
  (sp: TransactionSql) => {
    const [dh, df, dr, dp] = m.delta ?? [0, -2, 2, 0];
    const [ah, af, ar, ap] = m.after ?? [5, 3, 2, 0];
    return sp`
      INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                  reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after, pooled_after,
                                  version_after, source, recorder_id, grant_id, idempotency_key, request_id,
                                  recorded_at, reservation_id)
      VALUES (${id("smv")}, ${m.branch ?? w.brn}, ${w.vrt}, 'new', ${m.reason ?? "reserve"}, ${dh}, ${df}, ${dr}, ${dp},
              ${ah}, ${af}, ${ar}, ${ap}, ${m.version ?? 2}, ${m.source ?? "reservation"}, ${m.recorder ?? w.usr},
              NULL, ${m.key === undefined ? KEY : m.key}, ${REQUEST}, ${AT}, ${rsv})`;
  };

/** Applies a movement's change to `brn`'s line, as the ledger does after writing it. */
const applied = (w: World, counts: [number, number, number, number], version: number, branch = w.brn) => {
  const [h, f, r, p] = counts;
  return (sp: TransactionSql) =>
    sp`UPDATE app.branch_stock SET on_hand = ${h}, free = ${f}, reserved = ${r}, pooled = ${p}, version = ${version},
                                   updated_at = ${AT}
       WHERE branch_id = ${branch} AND variant_id = ${w.vrt} AND condition = 'new'`;
};

const purchaseRow =
  (rsv: string, ref = reference(), amount = 165000) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
       VALUES (${id("pur")}, ${rsv}, ${ref}, ${amount}, 'pending', ${AT})`;

const credentialRow =
  (w: World, rsv: string, c: { digest?: Buffer; sealed?: Buffer; voidedAt?: string | null } = {}) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.pickup_credential (id, reservation_id, digest, sealed, issued_by, request_id, issued_at,
                                          voided_at)
       VALUES (${id("pkc")}, ${rsv}, ${c.digest ?? Buffer.alloc(32, 7)}, ${c.sealed ?? Buffer.alloc(34, 9)}, ${w.usr},
               ${REQUEST}, ${AT}, ${c.voidedAt ?? null})`;

const requestReserved =
  (w: World, until = DEADLINE) =>
  (sp: TransactionSql) =>
    sp`UPDATE app.intent SET state = 'reserved', reserved_until = ${until}, version = version + 1, updated_at = ${AT}
     WHERE id = ${w.int}`;

/** Makes a whole reservation of `w.off`, as createReservation writes it, and returns its id. */
async function reserved(tx: TransactionSql, w: World): Promise<string> {
  const rsv = id("rsv");
  await reservationRow(w, { id: rsv })(tx);
  await movement(w, rsv)(tx);
  await applied(w, [5, 3, 2, 0], 2)(tx);
  await purchaseRow(rsv)(tx);
  await credentialRow(w, rsv)(tx);
  await requestReserved(w)(tx);
  return rsv;
}

/** The reservation's commit-time rules, on its own rows, its movements' and its credentials'. */
const WHOLE = "app.reservation_whole, app.reservation_move_whole, app.reservation_code_whole";
/** Checks the reservation's commit-time rules at once, as at commit. */
const whole = (sp: TransactionSql) => sp.unsafe(`SET CONSTRAINTS ${WHOLE} IMMEDIATE`);
/** Leaves them to the commit again. */
const deferred = (sp: TransactionSql) => sp.unsafe(`SET CONSTRAINTS ${WHOLE} DEFERRED`);

describe("app.intent_state", () => {
  it("reads reserved only while the hold lasts; past it, active or expired by the request's expiry", async () => {
    const state = async (stored: string, reservedUntil: string | null, at: string) => {
      const [row] = await sql<{ state: string }[]>`
        SELECT app.intent_state(${stored}, ${WEEK}::timestamptz, ${reservedUntil}::timestamptz, ${at}::timestamptz)
          AS state`;
      return row?.state;
    };
    expect(await state("reserved", DEADLINE, AT)).toBe("reserved");
    expect(await state("reserved", DEADLINE, "2026-12-03T17:59:59.999999Z")).toBe("reserved");
    expect(await state("reserved", DEADLINE, DEADLINE)).toBe("active");
    expect(await state("reserved", "infinity", "2026-12-20T00:00:00Z")).toBe("reserved");
    expect(await state("reserved", DEADLINE, WEEK)).toBe("expired");
    // A hold past the request's expiry reads reserved until the hold ends (spec §14: the reservation holds).
    expect(await state("reserved", "2026-12-10T08:40:00Z", WEEK)).toBe("reserved");
    expect(await state("active", null, AT)).toBe("active");
    expect(await state("active", null, WEEK)).toBe("expired");
    for (const stored of ["closed", "fulfilled", "removed"]) expect(await state(stored, null, WEEK)).toBe(stored);
  });

  it("ties a reserved request to its hold, and nothing else to one", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const set = (state: string, until: string | null) => (sp: TransactionSql) =>
        sp`UPDATE app.intent SET state = ${state}, reserved_until = ${until}, version = version + 1,
             updated_at = ${AT} WHERE id = ${w.int}`;
      expect(await sqlState(tx, set("reserved", null))).toBe(CHECK);
      expect(await sqlState(tx, set("active", DEADLINE))).toBe(CHECK);
      expect(await sqlState(tx, set("reserved", DEADLINE))).toBe("none");
      expect(await sqlState(tx, set("active", null))).toBe("none");
    });
  });
});

describe("app.reservation", () => {
  it("is made reserved at version 1 with its offer version's terms, from the offer's own branch", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const made = (r: Reserving) => sqlState(tx, reservationRow(w, r));
      // Another state, version or hold; terms other than the version's; another branch or registration.
      expect(await made({ state: "cancelled", endedAt: LATER })).toBe(REFUSED);
      expect(await made({ version: 2 })).toBe(REFUSED);
      expect(await made({ onHold: true })).toBe(REFUSED);
      expect(await made({ quantity: 1, total: 85000 })).toBe(REFUSED);
      expect(await made({ price: 79000, total: 163000 })).toBe(REFUSED);
      expect(await made({ branch: w.rivalBrn })).toBe(REFUSED);
      expect(await made({ registration: w.rivalBpr })).toBe(REFUSED);
      expect(await made({ offer: w.rivalOff })).toBe(REFUSED);
      // A total other than the version's; a deadline under 24 hours.
      expect(await made({ total: 160000 })).toBe(REFUSED);
      expect(await made({ deadline: "2026-12-03T08:39:59Z" })).toBe(CHECK);
      // Someone other than the request's buyer, whether or not they're there.
      const other = id("usr");
      expect(await made({ user: other })).toBe(REFUSED);
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${other}, 1, ${AT}, ${AT})`;
      expect(await made({ user: other })).toBe(REFUSED);
      // Exactly 24 hours, and the version's terms, are fine.
      expect(await made({ deadline: DAY })).toBe("none");
      // Once the offer is revised, its older version can't be reserved, even with that version's terms.
      await tx`UPDATE app.offer SET version = 2, updated_at = ${LATER} WHERE id = ${w.rivalOff}`;
      await tx`
        INSERT INTO app.offer_version (offer_id, version, intent_id, intent_revision, intent_expires_at, variant_id,
                                       catalog_version, condition, alternative, quantity, unit_price_xof, fees,
                                       total_xof, valid_until, warranty_months, note, photo_count, sent_by, sent_at)
        SELECT offer_id, 2, intent_id, intent_revision, intent_expires_at, variant_id, catalog_version, condition,
               alternative, quantity, unit_price_xof, fees, total_xof, valid_until, warranty_months, note, photo_count,
               sent_by, ${LATER}
        FROM app.offer_version WHERE offer_id = ${w.rivalOff} AND version = 1`;
      const rival = { offer: w.rivalOff, branch: w.rivalBrn, registration: w.rivalBpr };
      expect(await made({ ...rival, deadline: DAY })).toBe(REFUSED);
      // Its current version passes the insert's checks: what stops it is the request's reservation made above.
      expect(await made({ ...rival, offerVersion: 2, deadline: DAY })).toBe(UNIQUE);
    });
  });

  it("follows its offer's product into the one kept once Studio merged it, at a published version of that one, and into nothing else (0075)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const other = async () => {
        const vrt = id("var");
        await tx`
          INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                                   created_at, updated_at)
          SELECT ${vrt}, product_id, ${`Écran · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'smart tv', 'active', 1, ${AT}, ${AT}
          FROM app.variant WHERE id = ${w.vrt}`;
        await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
        return vrt;
      };
      const [kept, stranger] = [await other(), await other()];
      const made = (r: Reserving) => sqlState(tx, reservationRow(w, r));
      // Before the merge, only the offer's own product, and only where the registration still sells it.
      expect(await made({ variant: kept })).toBe(REFUSED);
      expect(await made({ catalogVersion: 2 })).toBe(REFUSED);
      const registered = (vrt: string) =>
        tx`UPDATE app.branch_product SET variant_id = ${vrt}, version = version + 1, updated_at = ${AT} WHERE id = ${w.bpr}`;
      await mergedInto(tx, w.vrt, kept);
      await registered(kept);
      // A draft of the one kept, beside its published version.
      await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, brand, model, generic, pack_count, attributes, conditions, aliases,
                                         placeholder, saved_at, saved_by)
        SELECT entry_id, kind, category_id, 2, 'draft', false, schema_version, title, brand, model, generic, pack_count,
               attributes, conditions, aliases, placeholder, ${AT}, saved_by
        FROM app.catalog_version WHERE entry_id = ${kept} AND number = 1`;
      expect(await made({})).toBe(REFUSED);
      expect(await made({ variant: stranger })).toBe(REFUSED);
      expect(await made({ variant: kept, catalogVersion: 2 })).toBe(REFUSED);
      expect(await made({ variant: kept, catalogVersion: 3 })).toBe(REFUSED);
      expect(await made({ variant: kept, price: 79000, total: 163000 })).toBe(REFUSED);
      expect(await made({ variant: kept })).toBe("none");
    });
  });

  it("is held once per request and per offer", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      await reserved(tx, w);
      // The same offer again, or another offer on the same request, while the first is held.
      expect(await sqlState(tx, reservationRow(w))).toBe(UNIQUE);
      expect(
        await sqlState(tx, reservationRow(w, { offer: w.rivalOff, branch: w.rivalBrn, registration: w.rivalBpr })),
      ).toBe(UNIQUE);
      expect(await sqlState(tx, whole)).toBe("none");
    });
  });

  it("keeps its terms, moves one version at a time, ends once, and is kept", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = await reserved(tx, w);
      const change = (set: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, set);
      expect(
        await change(
          (sp) => sp`UPDATE app.reservation SET total_xof = 1, version = 2, updated_at = ${LATER}
                                WHERE id = ${rsv}`,
        ),
      ).toBe(REFUSED);
      expect(
        await change(
          (sp) => sp`UPDATE app.reservation SET quantity = 1, total_xof = 85000, version = 2, updated_at = ${LATER}
                     WHERE id = ${rsv}`,
        ),
      ).toBe(REFUSED);
      expect(
        await change(
          (sp) => sp`UPDATE app.reservation SET pickup_address = 'Rue 13', version = 2, updated_at = ${LATER}
                     WHERE id = ${rsv}`,
        ),
      ).toBe(REFUSED);
      expect(await change((sp) => sp`UPDATE app.reservation SET updated_at = ${LATER} WHERE id = ${rsv}`)).toBe(
        REFUSED,
      );
      expect(
        await change((sp) => sp`UPDATE app.reservation SET version = 3, updated_at = ${LATER} WHERE id = ${rsv}`),
      ).toBe(REFUSED);
      // Ended needs its time.
      expect(
        await change(
          (sp) => sp`UPDATE app.reservation SET state = 'cancelled', version = 2, updated_at = ${LATER}
                     WHERE id = ${rsv}`,
        ),
      ).toBe(CHECK);
      await tx`UPDATE app.reservation SET state = 'cancelled', version = 2, updated_at = ${LATER}, ended_at = ${LATER}
               WHERE id = ${rsv}`;
      expect(
        await change(
          (sp) => sp`UPDATE app.reservation SET state = 'reserved', version = 3, updated_at = ${LATER}, ended_at = NULL
                     WHERE id = ${rsv}`,
        ),
      ).toBe(REFUSED);
      expect(await change((sp) => sp`DELETE FROM app.reservation WHERE id = ${rsv}`)).toBe(REFUSED);
    });
  });
});

describe("a reservation at commit", () => {
  it("is made with its units reserved on its own line, its purchase, a current code and its request reserved", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      // Each part left out in turn.
      const without = async (
        leave: "move" | "purchase" | "amount" | "nothing" | "credential" | "request" | "until" | "voided",
      ) => {
        return sqlState(tx, async (sp) => {
          const rsv = id("rsv");
          await reservationRow(w, { id: rsv })(sp);
          if (leave !== "move") {
            await movement(w, rsv)(sp);
            await applied(w, [5, 3, 2, 0], 2)(sp);
          }
          if (leave !== "purchase")
            await purchaseRow(rsv, reference(), leave === "amount" ? 160000 : leave === "nothing" ? 0 : 165000)(sp);
          if (leave !== "credential") await credentialRow(w, rsv, { voidedAt: leave === "voided" ? LATER : null })(sp);
          if (leave !== "request") await requestReserved(w, leave === "until" ? WEEK : DEADLINE)(sp);
          await whole(sp);
        });
      };
      for (const part of [
        "move",
        "purchase",
        "amount",
        "nothing",
        "credential",
        "request",
        "until",
        "voided",
      ] as const) {
        expect(await without(part), part).toBe(REFUSED);
      }
      // Whole, it commits.
      await reserved(tx, w);
      expect(await sqlState(tx, whole)).toBe("none");
    });
  });

  it("releases its units once and voids its code when cancelled or expired, never while reserved", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = await reserved(tx, w);
      await whole(tx);
      await deferred(tx);
      const release = movement(w, rsv, {
        reason: "release",
        delta: [0, 2, -2, 0],
        after: [5, 5, 0, 0],
        version: 3,
        key: null,
      });
      const ended =
        (state: string, at = state === "expired" ? DEADLINE : LATER) =>
        (sp: TransactionSql) =>
          sp`UPDATE app.reservation SET state = ${state}, version = 2, updated_at = ${at}, ended_at = ${at}
             WHERE id = ${rsv}`;
      const voided = (sp: TransactionSql) =>
        sp`UPDATE app.pickup_credential SET voided_at = ${LATER} WHERE reservation_id = ${rsv}`;
      // Expired without its release, or without its code voided.
      expect(
        await sqlState(tx, async (sp) => {
          await ended("expired")(sp);
          await voided(sp);
          await whole(sp);
        }),
      ).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await ended("expired")(sp);
          await release(sp);
          await applied(w, [5, 5, 0, 0], 3)(sp);
          await whole(sp);
        }),
      ).toBe(REFUSED);
      // A release, or a void, alone, while still reserved: the reservation's own row untouched.
      expect(
        await sqlState(tx, async (sp) => {
          await release(sp);
          await applied(w, [5, 5, 0, 0], 3)(sp);
          await whole(sp);
        }),
      ).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await voided(sp);
          await whole(sp);
        }),
      ).toBe(REFUSED);
      // Expired before its deadline.
      expect(
        await sqlState(tx, async (sp) => {
          await ended("expired", LATER)(sp);
          await release(sp);
          await applied(w, [5, 5, 0, 0], 3)(sp);
          await voided(sp);
          await whole(sp);
        }),
      ).toBe(REFUSED);
      // Cancelled before it, whole: past the checks, then undone (division by zero) for the case below.
      expect(
        await sqlState(tx, async (sp) => {
          await ended("cancelled")(sp);
          await release(sp);
          await applied(w, [5, 5, 0, 0], 3)(sp);
          await voided(sp);
          await whole(sp);
          await sp`SELECT 1 / 0`;
        }),
      ).toBe(DIVIDED);
      // Ended by a case, whole, where no case cancelled it.
      expect(
        await sqlState(tx, async (sp) => {
          await ended("resolved")(sp);
          await release(sp);
          await applied(w, [5, 5, 0, 0], 3)(sp);
          await voided(sp);
          await whole(sp);
        }),
      ).toBe(REFUSED);
      // Whole: released once, voided, expired at its deadline.
      await ended("expired")(tx);
      await release(tx);
      await applied(w, [5, 5, 0, 0], 3)(tx);
      await voided(tx);
      expect(await sqlState(tx, whole)).toBe("none");
    });
  });
});

describe("a reservation's movements", () => {
  it("move its quantity between free and reserved on its own line, recorded as its buyer's, once each", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = id("rsv");
      await reservationRow(w, { id: rsv })(tx);
      const moved = (m: Parameters<typeof movement>[2]) => sqlState(tx, movement(w, rsv, m));
      // Another line, another quantity, another recorder.
      expect(await moved({ branch: w.rivalBrn })).toBe(REFUSED);
      expect(await moved({ delta: [0, -1, 1, 0], after: [5, 4, 1, 0] })).toBe(REFUSED);
      expect(await moved({ recorder: id("usr") })).toBe(REFUSED);
      // The shapes: a reserve moves nothing on hand, from free to reserved; a release back.
      expect(await moved({ delta: [2, 0, 2, 0], after: [7, 5, 2, 0] })).toBe(CHECK);
      expect(await moved({ delta: [0, 2, -2, 0], after: [5, 7, -2, 0] })).toBe(CHECK);
      expect(await moved({ reason: "release", delta: [0, -2, 2, 0], after: [5, 3, 2, 0], key: null })).toBe(CHECK);
      // Only a release has no key; a reservation's movement is the reservation's source alone.
      expect(await moved({ key: null })).toBe(CHECK);
      expect(await moved({ source: "branch" })).toBe(CHECK);
      // Another reason may not move reserved units.
      expect(await moved({ reason: "count" })).toBe(CHECK);
      // The reserve, once.
      expect(await moved({})).toBe("none");
      await applied(w, [5, 3, 2, 0], 2)(tx);
      expect(await moved({ delta: [0, -2, 2, 0], after: [5, 1, 4, 0], version: 3 })).toBe(UNIQUE);
    });
  });

  it("are refused on a line that doesn't move to them", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = id("rsv");
      await reservationRow(w, { id: rsv })(tx);
      await movement(w, rsv)(tx);
      // The line moved otherwise than the movement says.
      expect(await sqlState(tx, applied(w, [5, 4, 1, 0], 2))).toBe(REFUSED);
    });
  });
});

describe("app.purchase", () => {
  it("names a reference a person reads out, once per reservation, and is kept", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = id("rsv");
      await reservationRow(w, { id: rsv })(tx);
      for (const ref of ["RCH7-K4T", "RCH7-K4TO", "RCH1-K4TX", "rch7-k4tx", "RCH7K4TX", "RCH7-K4TI"]) {
        expect(await sqlState(tx, purchaseRow(rsv, ref)), ref).toBe(CHECK);
      }
      expect(await sqlState(tx, purchaseRow(rsv, reference(), -1))).toBe(CHECK);
      const ref = reference();
      expect(await sqlState(tx, purchaseRow(rsv, ref))).toBe("none");
      expect(await sqlState(tx, purchaseRow(rsv))).toBe(UNIQUE);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.purchase SET amount_due_xof = 1 WHERE reservation_id = ${rsv}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.purchase WHERE reservation_id = ${rsv}`)).toBe(REFUSED);
    });
  });
});

describe("app.pickup_credential", () => {
  it("keeps a 32-byte digest and a sealed copy, one current per reservation, voided once", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = id("rsv");
      await reservationRow(w, { id: rsv })(tx);
      expect(await sqlState(tx, credentialRow(w, rsv, { digest: Buffer.alloc(31) }))).toBe(CHECK);
      expect(await sqlState(tx, credentialRow(w, rsv, { sealed: Buffer.alloc(28) }))).toBe(CHECK);
      expect(await sqlState(tx, credentialRow(w, rsv, { sealed: Buffer.alloc(65) }))).toBe(CHECK);
      await credentialRow(w, rsv)(tx);
      expect(await sqlState(tx, credentialRow(w, rsv))).toBe(UNIQUE);
      // Nothing but the void changes, and only once.
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.pickup_credential SET digest = ${Buffer.alloc(32, 1)}
                                      WHERE reservation_id = ${rsv}`,
        ),
      ).toBe(REFUSED);
      await tx`UPDATE app.pickup_credential SET voided_at = ${LATER} WHERE reservation_id = ${rsv}`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.pickup_credential SET voided_at = ${DAY} WHERE reservation_id = ${rsv}`,
        ),
      ).toBe(REFUSED);
      // The next one, current.
      expect(await sqlState(tx, credentialRow(w, rsv))).toBe("none");
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.pickup_credential WHERE reservation_id = ${rsv}`)).toBe(
        REFUSED,
      );
    });
  });
});

describe("app.job", () => {
  it("takes the reservation's lapse", async () => {
    await rolledBack(sql, async (tx) => {
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at,
                                          updated_at)
                     VALUES (${id("job")}, 'reservation.lapse', ${id("rsv")}, 'queued', 0, 0, 0, ${DEADLINE}, ${AT}, ${AT})`,
        ),
      ).toBe("none");
    });
  });
});

// ---- A line's physical exceptions (db/migrations/0028; docs/plans/stage-2-stock-exceptions.md section 2;
// spec §9; T22, T23): uncovered units, each reason's shape with them, and the line's exception.

type Counted = readonly [number, number, number, number, number];

/**
 * A movement of `w.brn`'s line with its uncovered units ([on hand, free, reserved, pooled, uncovered]): a
 * branch's under a grant, or `reservation`'s, recorded as its buyer's.
 */
const countedMove =
  (
    w: World,
    m: {
      reason: string;
      delta: Counted;
      after: Counted;
      version: number;
      id?: string;
      reservation?: string;
      note?: string | null;
      at?: string;
    },
  ) =>
  (sp: TransactionSql) => {
    const [dh, df, dr, dp, du] = m.delta;
    const [ah, af, ar, ap, au] = m.after;
    const ours = m.reservation !== undefined;
    return sp`
      INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                  reserved_delta, pooled_delta, uncovered_delta, on_hand_after, free_after,
                                  reserved_after, pooled_after, uncovered_after, version_after, note, source,
                                  recorder_id, grant_id, idempotency_key, request_id, recorded_at, reservation_id)
      VALUES (${m.id ?? id("smv")}, ${w.brn}, ${w.vrt}, 'new', ${m.reason}, ${dh}, ${df}, ${dr}, ${dp}, ${du}, ${ah},
              ${af}, ${ar}, ${ap}, ${au}, ${m.version},
              ${m.note === undefined ? (m.reason === "discrepancy" ? "Écrans fissurés" : null) : m.note},
              ${ours ? "reservation" : "branch"}, ${ours ? w.usr : "usr_x"}, ${ours ? null : "grt_x"},
              ${m.reason === "release" ? null : KEY}, ${REQUEST}, ${m.at ?? AT}, ${m.reservation ?? null})`;
  };

/** The merge of `source` into `target`, previewed and made, with nothing on any line; and both rows as it leaves them. */
async function mergedInto(tx: TransactionSql, source: string, target: string): Promise<void> {
  const [pvw, mrg] = [id("vmp"), id("vmg")];
  await tx`
    INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                           target_version, branches, stock_lines, units, lines, created_at, expires_at)
    VALUES (${pvw}, 'usr_admin', ${source}, ${target}, 1, 1, 0, 0, 0, '[]'::jsonb, ${AT}, ${LATER})`;
  await tx`
    INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                   movements, merged_at)
    VALUES (${mrg}, ${pvw}, ${source}, ${target}, 'Doublon du même téléviseur', 'usr_admin', 0, ${AT})`;
  await tx`UPDATE app.variant SET status = 'merged', merged_into = ${target}, version = version + 1, updated_at = ${AT}
           WHERE id = ${source}`;
}

/**
 * A merge of a duplicate of `w.vrt` into it, previewed and made (no movement yet; its balance is the
 * commit's), so a test can write the merge's movements on `w.brn`'s line. Answers the merge's id.
 */
async function merged(tx: TransactionSql, w: World): Promise<string> {
  const [dup, pvw, mrg] = [id("var"), id("vmp"), id("vmg")];
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    SELECT ${dup}, product_id, ${`Doublon · ${dup}`}, 1, '[]'::jsonb, ${id("key")}, 'smart tv', 'active', 1, ${AT}, ${AT}
    FROM app.variant WHERE id = ${w.vrt}`;
  await tx`
    INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                           target_version, branches, stock_lines, units, lines, created_at, expires_at)
    VALUES (${pvw}, 'usr_admin', ${dup}, ${w.vrt}, 1, 1, 0, 0, 0, '[]'::jsonb, ${AT}, ${LATER})`;
  await tx`
    INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                   movements, merged_at)
    VALUES (${mrg}, ${pvw}, ${dup}, ${w.vrt}, 'Doublon du même téléviseur', 'usr_admin', 2, ${AT})`;
  return mrg;
}

/** A merge's movement of `w.brn`'s line, as Studio's: no grant, the merge named. */
const mergeMove = (w: World, merge: string, reason: string, delta: Counted, after: Counted) => (sp: TransactionSql) => {
  const [dh, df, dr, dp, du] = delta;
  const [ah, af, ar, ap, au] = after;
  return sp`
    INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                reserved_delta, pooled_delta, uncovered_delta, on_hand_after, free_after,
                                reserved_after, pooled_after, uncovered_after, version_after, source, recorder_id,
                                merge_id, idempotency_key, request_id, recorded_at)
    VALUES (${id("smv")}, ${w.brn}, ${w.vrt}, 'new', ${reason}, ${dh}, ${df}, ${dr}, ${dp}, ${du}, ${ah}, ${af},
            ${ar}, ${ap}, ${au}, 3, 'studio', 'usr_admin', ${merge}, ${KEY}, ${REQUEST}, ${AT})`;
};

/** Applies a movement's change to `w.brn`'s line, uncovered units included. */
const appliedCounts = (w: World, counts: Counted, version: number, at = AT) => {
  const [h, f, r, p, u] = counts;
  return (sp: TransactionSql) =>
    sp`UPDATE app.branch_stock SET on_hand = ${h}, free = ${f}, reserved = ${r}, pooled = ${p}, uncovered = ${u},
                                   version = ${version}, updated_at = ${at}
       WHERE branch_id = ${w.brn} AND variant_id = ${w.vrt} AND condition = 'new'`;
};

/** Opens `w.brn`'s line's exception on movement `smv`, at `at`. */
const openedOn =
  (w: World, exc: string, smv: string, at = AT) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.stock_exception (id, branch_id, variant_id, condition, opened_by, opened_at)
       VALUES (${exc}, ${w.brn}, ${w.vrt}, 'new', ${smv}, ${at})`;

const snapshotOf = (exc: string, rsv: string) => (sp: TransactionSql) =>
  sp`INSERT INTO app.stock_exception_reservation (exception_id, reservation_id) VALUES (${exc}, ${rsv})`;

/** A line's exception rules, checked at commit. */
const EXCEPTIONS = "app.stock_move_exception_kept, app.stock_exception_kept_whole, app.stock_exception_snapshot_kept";
const exceptionsNow = (sp: TransactionSql) => sp.unsafe(`SET CONSTRAINTS ${EXCEPTIONS} IMMEDIATE`);
/** Leaves them to the commit again. */
const exceptionsLater = (sp: TransactionSql) => sp.unsafe(`SET CONSTRAINTS ${EXCEPTIONS} DEFERRED`);

/** Four units found broken on a line holding 5, 2 of them reserved: free stock to zero, 1 reserved unit uncovered. */
const DISCREPANCY = { reason: "discrepancy", delta: [-4, -3, 0, 0, 1], after: [1, 0, 2, 0, 1], version: 3 } as const;

describe("a line's uncovered units (0028)", () => {
  it("add up with on hand to free, reserved and pooled, with free stock zero while any is uncovered", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      await reserved(tx, w);
      const move = (delta: Counted, after: Counted) => sqlState(tx, countedMove(w, { ...DISCREPANCY, delta, after }));
      // The deltas, then the counts after, not adding up with the uncovered units.
      expect(await move([-4, -3, 0, 0, 0], [1, 0, 2, 0, 1])).toBe(CHECK);
      expect(await move([-4, -3, 0, 0, 1], [1, 0, 2, 0, 0])).toBe(CHECK);
      // Free stock beside an uncovered unit.
      expect(await move([-4, -3, 0, 0, 1], [2, 1, 2, 0, 1])).toBe(CHECK);
      // Never negative.
      expect(await move([-4, -3, 0, 0, 1], [1, 0, 2, 0, -1])).toBe(CHECK);
      // As found: the line after it, by exactly its deltas.
      const smv = id("smv");
      expect(await sqlState(tx, countedMove(w, { ...DISCREPANCY, id: smv }))).toBe("none");
      expect(await sqlState(tx, appliedCounts(w, [1, 0, 2, 0, 0], 3))).toBe(REFUSED);
      expect(await sqlState(tx, appliedCounts(w, [1, 0, 2, 0, 1], 3))).toBe("none");
    });
  });

  it("give each reason its shape: arriving units and releases cover first, a discrepancy uncovers, a shelf sale takes free stock", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = await reserved(tx, w);
      const move = (reason: string, delta: Counted, after: Counted) =>
        sqlState(
          tx,
          countedMove(w, { reason, delta, after, version: 3, ...(reason === "release" ? { reservation: rsv } : {}) }),
        );
      // A receipt uncovering, or taking free stock down.
      expect(await move("received", [1, 2, 0, 0, 1], [6, 5, 2, 0, 1])).toBe(CHECK);
      expect(await move("received", [1, -1, 0, 0, -2], [6, 2, 2, 0, 0])).toBe(CHECK);
      // A shelf sale moving uncovered units.
      expect(await move("shelf_sale", [-1, 0, 0, 0, 1], [4, 3, 2, 0, 1])).toBe(CHECK);
      // A discrepancy covering units, or giving free stock.
      expect(await move("discrepancy", [-1, -2, 0, 0, -1], [4, 1, 2, 0, 0])).toBe(CHECK);
      expect(await move("discrepancy", [-1, 1, 0, 0, 2], [4, 4, 2, 0, 2])).toBe(CHECK);
      // A release moving units on hand, or uncovering units.
      expect(await move("release", [-1, 0, -2, 0, -1], [4, 3, 0, 0, 0])).toBe(CHECK);
      expect(await move("release", [0, 3, -2, 0, 1], [5, 6, 0, 0, 1])).toBe(CHECK);
      // A merge's: units brought in uncovering; units taken out with uncovered units, or leaving some.
      const merge = await merged(tx, w);
      const merging = (reason: string, delta: Counted, after: Counted) =>
        sqlState(tx, mergeMove(w, merge, reason, delta, after));
      expect(await merging("merge_in", [1, 2, 0, 0, 1], [6, 5, 2, 0, 1])).toBe(CHECK);
      expect(await merging("merge_out", [-1, 0, 0, 0, 1], [0, 0, 2, 0, 2])).toBe(CHECK);
      expect(await merging("merge_out", [-1, -1, 0, 0, 0], [0, 0, 2, 0, 2])).toBe(CHECK);
      // Each as it may be: a receipt covering first (here, nothing to cover), and units merged in covering
      // the line's uncovered one first, past the checks, then undone.
      expect(
        await sqlState(tx, async (sp) => {
          await countedMove(w, { reason: "received", delta: [1, 1, 0, 0, 0], after: [6, 4, 2, 0, 0], version: 3 })(sp);
          await sp`SELECT 1 / 0`;
        }),
      ).toBe(DIVIDED);
      expect(
        await sqlState(tx, async (sp) => {
          await mergeMove(w, merge, "merge_in", [3, 2, 0, 0, -1], [4, 2, 2, 0, 0])(sp);
          await sp`SELECT 1 / 0`;
        }),
      ).toBe(DIVIDED);
    });
  });
});

describe("a line's exception (0028)", () => {
  it("opens on the movement that uncovers its first units, naming the reservations then reserved", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = await reserved(tx, w);
      await whole(tx);
      await deferred(tx);
      const uncovered = async (sp: TransactionSql, smv: string) => {
        await countedMove(w, { ...DISCREPANCY, id: smv })(sp);
        await appliedCounts(w, [1, 0, 2, 0, 1], 3)(sp);
      };
      // Units uncovered with no exception.
      expect(
        await sqlState(tx, async (sp) => {
          await uncovered(sp, id("smv"));
          await exceptionsNow(sp);
        }),
      ).toBe(REFUSED);
      // An exception that doesn't name the line's reservation still reserved.
      expect(
        await sqlState(tx, async (sp) => {
          const smv = id("smv");
          await uncovered(sp, smv);
          await openedOn(w, id("sxc"), smv)(sp);
          await exceptionsNow(sp);
        }),
      ).toBe(REFUSED);
      // One that names a reservation of another line (the request's first one ended, so the rival's can be
      // reserved; the reservations' own rules are left to the commit).
      expect(
        await sqlState(tx, async (sp) => {
          const [smv, exc, rival] = [id("smv"), id("sxc"), id("rsv")];
          await uncovered(sp, smv);
          await openedOn(w, exc, smv)(sp);
          await snapshotOf(exc, rsv)(sp);
          await sp`UPDATE app.reservation SET state = 'cancelled', version = 2, updated_at = ${LATER},
                                              ended_at = ${LATER}
                   WHERE id = ${rsv}`;
          await reservationRow(w, { id: rival, offer: w.rivalOff, branch: w.rivalBrn, registration: w.rivalBpr })(sp);
          await snapshotOf(exc, rival)(sp);
          await exceptionsNow(sp);
        }),
      ).toBe(REFUSED);
      // A snapshot names the reservations the line held when the exception opened, by the line's versions:
      // here an exception opened and closed by two movements (the line's own rules left to the commit), its
      // snapshot naming the reservation it held, whole, and leaving it out, refused; then, with the reservation
      // released before it opened, leaving it out, whole, and naming it, refused.
      const openedAndClosed = async (sp: TransactionSql, version: number, naming: boolean) => {
        const [opener, closer, exc] = [id("smv"), id("smv"), id("sxc")];
        await countedMove(w, { ...DISCREPANCY, id: opener, version })(sp);
        await countedMove(w, {
          reason: "received",
          id: closer,
          delta: [1, 0, 0, 0, -1],
          after: [2, 0, 2, 0, 0],
          version: version + 1,
        })(sp);
        await openedOn(w, exc, opener)(sp);
        if (naming) await snapshotOf(exc, rsv)(sp);
        await sp`UPDATE app.stock_exception SET closed_by = ${closer}, closed_at = ${AT} WHERE id = ${exc}`;
        await exceptionsNow(sp);
      };
      const releasedFirst = countedMove(w, {
        reason: "release",
        reservation: rsv,
        delta: [0, 2, -2, 0, 0],
        after: [5, 5, 0, 0, 0],
        version: 3,
      });
      for (const [released, naming, state] of [
        [false, true, DIVIDED],
        [false, false, REFUSED],
        [true, false, DIVIDED],
        [true, true, REFUSED],
      ] as const) {
        expect(
          await sqlState(tx, async (sp) => {
            if (released) await releasedFirst(sp);
            await openedAndClosed(sp, released ? 4 : 3, naming);
            await sp`SELECT 1 / 0`;
          }),
        ).toBe(state);
      }
      // Opened at another time than its movement's, or on a movement that uncovered nothing.
      expect(
        await sqlState(tx, async (sp) => {
          const [smv, exc] = [id("smv"), id("sxc")];
          await uncovered(sp, smv);
          await openedOn(w, exc, smv, LATER)(sp);
          await snapshotOf(exc, rsv)(sp);
          await exceptionsNow(sp);
        }),
      ).toBe(REFUSED);
      const [reserveMove] = await tx<{ id: string }[]>`
        SELECT id FROM app.stock_move WHERE reservation_id = ${rsv} AND reason = 'reserve'`;
      expect(
        await sqlState(tx, async (sp) => {
          const exc = id("sxc");
          await uncovered(sp, id("smv"));
          await openedOn(w, exc, reserveMove?.id ?? "")(sp);
          await snapshotOf(exc, rsv)(sp);
          await exceptionsNow(sp);
        }),
      ).toBe(REFUSED);
      // An exception on a line with nothing uncovered.
      expect(
        await sqlState(tx, async (sp) => {
          const exc = id("sxc");
          await openedOn(w, exc, reserveMove?.id ?? "")(sp);
          await snapshotOf(exc, rsv)(sp);
          await exceptionsNow(sp);
        }),
      ).toBe(REFUSED);
      // Whole: the movement, the line, the exception and its snapshot.
      const [smv, exc] = [id("smv"), id("sxc")];
      await uncovered(tx, smv);
      await openedOn(w, exc, smv)(tx);
      await snapshotOf(exc, rsv)(tx);
      expect(await sqlState(tx, exceptionsNow)).toBe("none");
      // A second open exception on the line.
      expect(await sqlState(tx, openedOn(w, id("sxc"), smv))).toBe(UNIQUE);
    });
  });

  it("closes once, on the movement that covers its last unit, and is kept with its snapshot", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = await reserved(tx, w);
      const [smv, exc] = [id("smv"), id("sxc")];
      await countedMove(w, { ...DISCREPANCY, id: smv })(tx);
      await appliedCounts(w, [1, 0, 2, 0, 1], 3)(tx);
      await openedOn(w, exc, smv)(tx);
      await snapshotOf(exc, rsv)(tx);
      await whole(tx);
      await exceptionsNow(tx);
      await deferred(tx);
      await exceptionsLater(tx);
      // The buyer cancels: the release covers the uncovered unit first, then gives one unit back free.
      const release = id("smv");
      const cancelled = async (sp: TransactionSql) => {
        await sp`UPDATE app.reservation SET state = 'cancelled', version = 2, updated_at = ${LATER}, ended_at = ${LATER}
                 WHERE id = ${rsv}`;
        await sp`UPDATE app.pickup_credential SET voided_at = ${LATER} WHERE reservation_id = ${rsv}`;
        await countedMove(w, {
          reason: "release",
          id: release,
          reservation: rsv,
          delta: [0, 1, -2, 0, -1],
          after: [1, 1, 0, 0, 0],
          version: 4,
          at: LATER,
        })(sp);
        await appliedCounts(w, [1, 1, 0, 0, 0], 4, LATER)(sp);
      };
      const closed =
        (by: string, at = LATER) =>
        (sp: TransactionSql) =>
          sp`UPDATE app.stock_exception SET closed_by = ${by}, closed_at = ${at} WHERE id = ${exc}`;
      // Covered, but left open; closed on the movement that opened it; closed at another time.
      expect(
        await sqlState(tx, async (sp) => {
          await cancelled(sp);
          await exceptionsNow(sp);
        }),
      ).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await cancelled(sp);
          await closed(smv, AT)(sp);
          await exceptionsNow(sp);
        }),
      ).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await cancelled(sp);
          await closed(release, DEADLINE)(sp);
          await exceptionsNow(sp);
        }),
      ).toBe(REFUSED);
      // Whole: covered and closed by the release, as the buyer's cancellation leaves it.
      await cancelled(tx);
      await closed(release)(tx);
      expect(await sqlState(tx, whole)).toBe("none");
      expect(await sqlState(tx, exceptionsNow)).toBe("none");
      // Closed once; kept, with its snapshot.
      expect(await sqlState(tx, closed(release, DEADLINE))).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.stock_exception SET closed_by = NULL, closed_at = NULL WHERE id = ${exc}`,
        ),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.stock_exception WHERE id = ${exc}`)).toBe(REFUSED);
      expect(
        await sqlState(tx, (sp) => sp`DELETE FROM app.stock_exception_reservation WHERE exception_id = ${exc}`),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.stock_exception_reservation SET reservation_id = ${id("rsv")} WHERE exception_id = ${exc}`,
        ),
      ).toBe(REFUSED);
      // Nothing joins it once closed.
      expect(await sqlState(tx, snapshotOf(exc, id("rsv")))).toBe(REFUSED);
    });
    // Truncating, in a transaction of its own (one with rows waiting for the commit's checks can't).
    await rolledBack(sql, async (tx) => {
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.stock_exception_reservation`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.stock_exception CASCADE`)).toBe(REFUSED);
    });
  });
});
