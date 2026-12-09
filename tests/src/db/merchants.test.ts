// Merchants, branches, staff grants and verification hold the shapes db/migrations/0006_merchants.sql
// gives them, whatever the API sends (spec §2, §18, §26; T13, T16, T17, T20). Each test writes its
// own rows, with random ids, in a transaction that is rolled back.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const BEFORE = "2026-12-01T08:40:00Z";
const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-03T08:40:00Z";
const LATER_STILL = "2026-12-04T08:40:00Z";
const CHECK = "23514";
const FOREIGN_KEY = "23503";
const UNIQUE = "23505";
const REFUSED = "23000";

function id(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "")}`;
}

interface Place {
  readonly locality: string;
  readonly zone: string;
  readonly otherLocality: string;
  readonly otherZone: string;
}

async function place(tx: TransactionSql): Promise<Place> {
  const [locality, otherLocality, zone, otherZone] = [id("loc"), id("loc"), id("zon"), id("zon")];
  for (const loc of [locality, otherLocality]) {
    await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
             VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  }
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zone}, ${locality}, 'Gounghin', true, ${AT}, ${AT}),
                  (${otherZone}, ${otherLocality}, 'Dapoya', true, ${AT}, ${AT})`;
  return { locality, zone, otherLocality, otherZone };
}

async function user(tx: TransactionSql): Promise<string> {
  const usr = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
  return usr;
}

function merchant(tx: TransactionSql, mer: string, phone = "+22670123456") {
  return tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
            VALUES (${mer}, 'Maison Awa', ${phone}, 1, ${AT}, ${AT})`;
}

function branch(
  tx: TransactionSql,
  brn: string,
  mer: string,
  zone: string,
  locality: string,
  overrides: { publicId?: string; hours?: unknown } = {},
) {
  return tx`
    INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                            created_at, updated_at)
    VALUES (${brn}, ${mer}, ${overrides.publicId ?? id("bq")}, 'Maison Awa', ${zone}, ${locality}, 'Rue 12',
            ${tx.json(overrides.hours ?? [])}, 1, ${AT}, ${AT})`;
}

function grant(tx: TransactionSql, mer: string, brn: string | null, usr: string, role: string, grt = id("grt")) {
  return tx`
    INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
    VALUES (${grt}, ${mer}, ${brn}, ${usr}, ${role}, ${AT}, ${AT}, ${AT})`;
}

/** A merchant with one branch in `where.zone`, answered as its ids. */
async function shop(tx: TransactionSql, where: Place): Promise<{ mer: string; brn: string }> {
  const [mer, brn] = [id("mer"), id("brn")];
  await merchant(tx, mer);
  await branch(tx, brn, mer, where.zone, where.locality);
  return { mer, brn };
}

describe("a merchant and its branches (spec §2, §18; T13, T16, T17)", () => {
  it("keep the business number in E.164, and nothing that isn't a Burkina Faso number", async () => {
    await rolledBack(sql, async (tx) => {
      expect(await sqlState(tx, (sp) => merchant(sp, id("mer"), "+22670123456"))).toBe("none");
      for (const phone of ["70123456", "+2267012345", "+33612345678", "+226 70123456"]) {
        expect(await sqlState(tx, (sp) => merchant(sp, id("mer"), phone)), phone).toBe(CHECK);
      }
    });
  });

  it("put a branch in a zone of its own locality, with a public id no other branch has", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await place(tx);
      const mer = id("mer");
      await merchant(tx, mer);
      expect(await sqlState(tx, (sp) => branch(sp, id("brn"), mer, where.zone, where.otherLocality))).toBe(FOREIGN_KEY);
      const publicId = id("bq");
      await branch(tx, id("brn"), mer, where.zone, where.locality, { publicId });
      expect(await sqlState(tx, (sp) => branch(sp, id("brn"), mer, where.zone, where.locality, { publicId }))).toBe(
        UNIQUE,
      );
    });
  });

  it("keep a branch its merchant's, under its own id and public id; its details change", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await place(tx);
      const a = await shop(tx, where);
      const b = await shop(tx, where);
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.branch SET public_id = ${id("bq")} WHERE id = ${a.brn}`,
        (sp: TransactionSql) => sp`UPDATE app.branch SET merchant_id = ${b.mer} WHERE id = ${a.brn}`,
        (sp: TransactionSql) => sp`UPDATE app.branch SET id = ${id("brn")} WHERE id = ${a.brn}`,
        (sp: TransactionSql) => sp`UPDATE app.branch SET created_at = ${LATER} WHERE id = ${a.brn}`,
      ]) {
        expect(await sqlState(tx, change)).toBe(REFUSED);
      }
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.branch SET name = 'Maison Awa 2', updated_at = ${LATER} WHERE id = ${a.brn}`,
        ),
      ).toBe("none");
    });
  });

  it("keep a branch's hours as a list", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await place(tx);
      const mer = id("mer");
      await merchant(tx, mer);
      const hours = { day: "monday", opens: "08:00", closes: "19:00" };
      expect(await sqlState(tx, (sp) => branch(sp, id("brn"), mer, where.zone, where.locality, { hours }))).toBe(CHECK);
    });
  });
});

describe("a staff grant (spec §18, §26; T20)", () => {
  it("names no branch for the owner, one of the merchant's own for every other role", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await place(tx);
      const a = await shop(tx, where);
      const b = await shop(tx, where);
      const person = await user(tx);
      expect(await sqlState(tx, (sp) => grant(sp, a.mer, a.brn, person, "owner"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => grant(sp, a.mer, null, person, "cashier"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => grant(sp, a.mer, b.brn, person, "cashier"))).toBe(FOREIGN_KEY);
      expect(await sqlState(tx, (sp) => grant(sp, a.mer, a.brn, person, "boss"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => grant(sp, a.mer, null, person, "owner"))).toBe("none");
      expect(await sqlState(tx, (sp) => grant(sp, a.mer, a.brn, person, "cashier"))).toBe("none");
    });
  });

  it("is one owner's per merchant, with no end, never revoked", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await place(tx);
      const a = await shop(tx, where);
      const owner = id("grt");
      await grant(tx, a.mer, null, await user(tx), "owner", owner);
      expect(await sqlState(tx, async (sp) => grant(sp, a.mer, null, await user(sp), "owner"))).toBe(UNIQUE);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.staff_grant SET revoked_at = ${LATER}, updated_at = ${LATER} WHERE id = ${owner}`,
        ),
      ).toBe(CHECK);
      const b = await shop(tx, where);
      expect(
        await sqlState(
          tx,
          async (sp) => sp`
            INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, ends_at, created_at, updated_at)
            VALUES (${id("grt")}, ${b.mer}, NULL, ${await user(sp)}, 'owner', ${AT}, ${LATER}, ${AT}, ${AT})`,
        ),
      ).toBe(CHECK);
    });
  });

  it("is kept for audit: no delete, no truncate, and its merchant, branch, person, role, start and end never change", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await place(tx);
      const a = await shop(tx, where);
      const second = id("brn");
      await branch(tx, second, a.mer, where.zone, where.locality);
      const [person, other] = [await user(tx), await user(tx)];
      const grt = id("grt");
      await grant(tx, a.mer, a.brn, person, "sales_clerk", grt);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.staff_grant WHERE id = ${grt}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.staff_grant`)).toBe(REFUSED);
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.staff_grant SET role = 'manager' WHERE id = ${grt}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_grant SET user_id = ${other} WHERE id = ${grt}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_grant SET branch_id = ${second} WHERE id = ${grt}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_grant SET created_at = ${LATER} WHERE id = ${grt}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_grant SET starts_at = ${LATER} WHERE id = ${grt}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_grant SET ends_at = ${LATER} WHERE id = ${grt}`,
      ]) {
        expect(await sqlState(tx, change)).toBe(REFUSED);
      }
      // An ended grant can't be revived: its end stays where it was written.
      const ended = id("grt");
      await tx`
        INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, ends_at, created_at, updated_at)
        VALUES (${ended}, ${a.mer}, ${a.brn}, ${person}, 'cashier', ${AT}, ${LATER}, ${AT}, ${AT})`;
      for (const end of [null, LATER_STILL]) {
        expect(await sqlState(tx, (sp) => sp`UPDATE app.staff_grant SET ends_at = ${end} WHERE id = ${ended}`)).toBe(
          REFUSED,
        );
      }
      // A revocation is written once, never before the grant was made, and stays.
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.staff_grant SET revoked_at = ${BEFORE}, updated_at = ${LATER} WHERE id = ${grt}`,
        ),
      ).toBe(CHECK);
      await tx`UPDATE app.staff_grant SET revoked_at = ${LATER}, updated_at = ${LATER} WHERE id = ${grt}`;
      expect(await sqlState(tx, (sp) => sp`UPDATE app.staff_grant SET revoked_at = NULL WHERE id = ${grt}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`UPDATE app.staff_grant SET revoked_at = ${AT} WHERE id = ${grt}`)).toBe(
        REFUSED,
      );
    });
  });
});

describe("a merchant's verification (spec §18)", () => {
  function verification(
    tx: TransactionSql,
    mer: string,
    status: string,
    overrides: { activities?: string[]; reason?: string } = {},
  ) {
    return tx`
      INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, reason, version,
                                    created_at, updated_at)
      VALUES (${id("ver")}, ${mer}, ${status}, ${overrides.activities ?? []}, '[]'::jsonb, ${overrides.reason ?? null},
              1, ${AT}, ${AT})`;
  }

  it("is one per merchant, in one of spec §18's six states", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await place(tx);
      const a = await shop(tx, where);
      expect(await sqlState(tx, (sp) => verification(sp, a.mer, "pending"))).toBe(CHECK);
      await verification(tx, a.mer, "draft");
      expect(await sqlState(tx, (sp) => verification(sp, a.mer, "draft"))).toBe(UNIQUE);
    });
  });

  it("permits activities only once approved or restricted, and only spec §18's three", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await place(tx);
      for (const [status, activities, state] of [
        ["draft", ["answer_requests"], CHECK],
        ["submitted", ["offer_plans"], CHECK],
        ["approved", ["answer_requests", "confirm_daily_prices", "offer_plans"], "none"],
        ["restricted", ["answer_requests"], "none"],
        ["approved", ["paid_joins"], CHECK],
      ] as const) {
        const a = await shop(tx, where);
        expect(
          await sqlState(tx, (sp) => verification(sp, a.mer, status, { activities: [...activities] })),
          status,
        ).toBe(state);
      }
      const a = await shop(tx, where);
      expect(await sqlState(tx, (sp) => verification(sp, a.mer, "rejected", { reason: " " }))).toBe(CHECK);
    });
  });
});
