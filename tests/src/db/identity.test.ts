// Geography and identity hold the shapes the specs give them, whatever the API sends (spec §2, §26;
// T13, T17; docs/TECH-DESIGN.md section 7; db/migrations/0003_identity_geography.sql). Each test
// writes its own rows, with random ids, in a transaction that is rolled back, so the tests leave
// nothing behind and don't depend on each other's rows.
import { displayText } from "@monbro/contracts";
import Schema from "typebox/schema";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const CHECK = "23514";
const FOREIGN_KEY = "23503";
const UNIQUE = "23505";

function id(prefix: string): string {
  return randomId(prefix);
}

async function locality(tx: TransactionSql, name = id("Ville")): Promise<string> {
  const loc = id("loc");
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${name}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  return loc;
}

async function zone(tx: TransactionSql, localityId: string, name = id("Zone")): Promise<string> {
  const zon = id("zon");
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zon}, ${localityId}, ${name}, true, ${AT}, ${AT})`;
  return zon;
}

async function user(tx: TransactionSql, localityId: string | null, displayName: string | null = null): Promise<string> {
  const usr = id("usr");
  await tx`INSERT INTO app.app_user (id, display_name, locality_id, version, created_at, updated_at)
           VALUES (${usr}, ${displayName}, ${localityId}, 1, ${AT}, ${AT})`;
  return usr;
}

function buyerZone(tx: TransactionSql, userId: string, zoneId: string, localityId: string) {
  return tx`INSERT INTO app.buyer_zone (user_id, zone_id, locality_id, created_at)
            VALUES (${userId}, ${zoneId}, ${localityId}, ${AT})`;
}

describe("geography (spec §26; T17)", () => {
  it("keeps one country and its time zone, and unique names", async () => {
    await rolledBack(sql, async (tx) => {
      const name = id("Ville");
      await locality(tx, name);
      expect(await sqlState(tx, (sp) => locality(sp, name))).toBe(UNIQUE);
      const insert = (country: string, timeZone: string) => (sp: TransactionSql) =>
        sp`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${id("loc")}, ${id("Ville")}, ${country}, ${timeZone}, true, ${AT}, ${AT})`;
      expect(await sqlState(tx, insert("CI", "Africa/Ouagadougou"))).toBe(CHECK);
      expect(await sqlState(tx, insert("BF", "Africa/Abidjan"))).toBe(CHECK);
      expect(await sqlState(tx, insert("BF", "Africa/Ouagadougou"))).toBe("none");
    });
  });

  it("names a zone once in its locality, and the same name may stand in another", async () => {
    await rolledBack(sql, async (tx) => {
      const [ouaga, bobo] = [await locality(tx), await locality(tx)];
      await zone(tx, ouaga, "Gounghin");
      expect(await sqlState(tx, (sp) => zone(sp, ouaga, "Gounghin"))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => zone(sp, bobo, "Gounghin"))).toBe("none");
    });
  });

  it("refuses an id that isn't the contract's", async () => {
    await rolledBack(sql, async (tx) => {
      for (const bad of ["", "loc 1", "loc/1", "l".repeat(65), "lôc"]) {
        const state = await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
                     VALUES (${bad}, ${id("Ville")}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`,
        );
        expect(state, JSON.stringify(bad)).toBe(CHECK);
      }
    });
  });
});

describe("an account (spec §26; T13)", () => {
  it("takes a name as people type it, in one line, up to 60 characters, with no control or bidi character, and no invisible one at either end", async () => {
    await rolledBack(sql, async (tx) => {
      const loc = await locality(tx);
      for (const good of ["Ben Ouédraogo", "Awa", "A".repeat(60), "Salif K.", "Ben\u00a0Ouédraogo", "Ben\u200dO"]) {
        expect(await sqlState(tx, (sp) => user(sp, loc, good)), good).toBe("none");
      }
      for (const bad of [
        "",
        " Ben",
        "Ben ",
        "Ben\nOuédraogo",
        "Ben\tO",
        "Ben\u2028O",
        "Ben\u007fO",
        "\u0001",
        "\u0001Ben",
        "Ben\u007f",
        "Ben\u0085",
        "\u00a0Ben",
        "Ben\u202f",
        "Ben\u202eO",
        "\u2066Ben",
        "Ben\ufeff",
        "Ben\u200fO",
        "Ben\u200eO",
        "Ben\u061cO",
        "\u200b",
        "\u2060",
        "\u2800",
        "\u3164",
        "\u00adBen",
        "Ben\u200d",
        "\u115fBen",
        "A".repeat(61),
      ]) {
        expect(await sqlState(tx, (sp) => user(sp, loc, bad)), JSON.stringify(bad)).toBe(CHECK);
      }
      expect(await sqlState(tx, (sp) => user(sp, null, null)), "no name and no city yet").toBe("none");
    });
  });

  it("agrees with the contract's displayText on every name, the database being the backstop", async () => {
    const check = Schema.Compile(displayText(60, "A name."));
    for (const value of [
      "Ben Ouédraogo",
      "Awa",
      "A",
      "Salif K.",
      "Ben\u00a0O",
      "Ben\u202fO",
      " Ben",
      "Ben ",
      "Ben\tO",
      "Ben\nO",
      "\u0001Ben",
      "Ben\u007f",
      "Ben\u0085O",
      "\u00a0Ben",
      "Ben\u2007",
      "Ben\u3000",
      "Ben\u2028O",
      "Ben\u202eO",
      "Ben\u2069",
      "\ufeffBen",
      "Ben\u200fO",
      "Ben\u200eO",
      "Ben\u061cO",
      "Ben\u200dO",
      "\u200b",
      "\u2060",
      "\u2800",
      "\u3164",
      "\uffa0",
      "\u00adBen",
      "\u180eBen",
      "Ben\u1160",
      "Ben\u2064",
      "A".repeat(60),
      "A".repeat(61),
    ]) {
      const [row] = await sql<{ ok: boolean }[]>`SELECT app.is_display_text(${value}, 60) AS ok`;
      expect(row?.ok, JSON.stringify(value)).toBe(check.Check(value));
    }
  });

  it("starts its version at 1", async () => {
    await rolledBack(sql, async (tx) => {
      const state = await sqlState(
        tx,
        (sp) => sp`INSERT INTO app.app_user (id, display_name, locality_id, version, created_at, updated_at)
                   VALUES (${id("usr")}, null, null, 0, ${AT}, ${AT})`,
      );
      expect(state).toBe(CHECK);
    });
  });

  it("keeps the number apart, in Burkina Faso's E.164 form, one account per number", async () => {
    await rolledBack(sql, async (tx) => {
      const [first, second] = [await user(tx, null), await user(tx, null)];
      const phone = (userId: string, number: string) => (sp: TransactionSql) =>
        sp`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${userId}, ${number}, ${AT})`;
      // Synthetic numbers only, in the +226 00 range no subscriber holds (T60).
      for (const bad of [
        "00123456",
        "+2260012345",
        "+226001234567",
        "+226 00 12 34 56",
        "+33000000001",
        "00226001234",
      ]) {
        expect(await sqlState(tx, phone(first, bad)), bad).toBe(CHECK);
      }
      expect(await sqlState(tx, phone(first, "+22600123456"))).toBe("none");
      expect(await sqlState(tx, phone(second, "+22600123456")), "the same number twice").toBe(UNIQUE);
      expect(await sqlState(tx, phone(first, "+22600543210")), "a second number").toBe(UNIQUE);
      expect(await sqlState(tx, phone(id("usr"), "+22600111111")), "no such account").toBe(FOREIGN_KEY);
    });
  });

  it("has no column that holds the number, so a read of the profile can't carry it", async () => {
    // `reference` (db/migrations/0032) is a random label Studio's lists show for an account, never the number.
    const columns = await sql<{ name: string }[]>`
      SELECT a.attname AS name FROM pg_catalog.pg_attribute a
       WHERE a.attrelid = 'app.app_user'::pg_catalog.regclass AND a.attnum > 0 AND NOT a.attisdropped
       ORDER BY a.attnum`;
    expect(columns.map((c) => c.name)).toEqual([
      "id",
      "display_name",
      "locality_id",
      "version",
      "created_at",
      "updated_at",
      "reference",
    ]);
  });
});

describe("Mes zones (docs/TECH-DESIGN.md section 7; T17)", () => {
  it("holds a buyer's zone once", async () => {
    await rolledBack(sql, async (tx) => {
      const loc = await locality(tx);
      const [buyer, gounghin] = [await user(tx, loc), await zone(tx, loc)];
      expect(await sqlState(tx, (sp) => buyerZone(sp, buyer, gounghin, loc))).toBe("none");
      expect(await sqlState(tx, (sp) => buyerZone(sp, buyer, gounghin, loc))).toBe(UNIQUE);
    });
  });

  it("refuses a zone of another locality, however the row names the locality", async () => {
    await rolledBack(sql, async (tx) => {
      const [ouaga, bobo] = [await locality(tx), await locality(tx)];
      const buyer = await user(tx, ouaga);
      const elsewhere = await zone(tx, bobo);
      expect(await sqlState(tx, (sp) => buyerZone(sp, buyer, elsewhere, ouaga)), "the buyer's locality").toBe(
        FOREIGN_KEY,
      );
      expect(await sqlState(tx, (sp) => buyerZone(sp, buyer, elsewhere, bobo)), "the zone's locality").toBe(
        FOREIGN_KEY,
      );
    });
  });

  it("refuses a zone for a buyer who hasn't chosen a city", async () => {
    await rolledBack(sql, async (tx) => {
      const loc = await locality(tx);
      const [buyer, gounghin] = [await user(tx, null), await zone(tx, loc)];
      expect(await sqlState(tx, (sp) => buyerZone(sp, buyer, gounghin, loc))).toBe(FOREIGN_KEY);
    });
  });

  it("refuses to move a buyer to another city while the old city's zones remain", async () => {
    await rolledBack(sql, async (tx) => {
      const [ouaga, bobo] = [await locality(tx), await locality(tx)];
      const [buyer, gounghin] = [await user(tx, ouaga), await zone(tx, ouaga)];
      await buyerZone(tx, buyer, gounghin, ouaga);
      const move = (sp: TransactionSql) => sp`UPDATE app.app_user SET locality_id = ${bobo} WHERE id = ${buyer}`;
      expect(await sqlState(tx, move)).toBe(FOREIGN_KEY);
      // As `PUT /v1/me/zones` will: the zones go, then the city changes.
      await tx`DELETE FROM app.buyer_zone WHERE user_id = ${buyer}`;
      expect(await sqlState(tx, move)).toBe("none");
    });
  });

  it("refuses to move a zone to another locality while buyers hold it", async () => {
    await rolledBack(sql, async (tx) => {
      const [ouaga, bobo] = [await locality(tx), await locality(tx)];
      const [buyer, gounghin] = [await user(tx, ouaga), await zone(tx, ouaga)];
      await buyerZone(tx, buyer, gounghin, ouaga);
      const move = (sp: TransactionSql) => sp`UPDATE app.zone SET locality_id = ${bobo} WHERE id = ${gounghin}`;
      expect(await sqlState(tx, move)).toBe(FOREIGN_KEY);
    });
  });
});
