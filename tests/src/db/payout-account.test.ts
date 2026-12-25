// A payout account, its codes and the names verified for a shop hold the shape db/migrations/0065_payout_account.sql gives
// them, whatever the API sends (spec §16, §18; T13, T15, T20, T21, T44; FQ129; docs/plans/stage-4-payout-account.md). Each
// test writes its own rows, with random ids, in a transaction that is rolled back.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";

const sql = appSql(3);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN = "23503";
const REFUSED = "23000";
const AT = "2027-01-04T08:00:00Z";
const LATER = "2027-01-04T09:00:00Z";
const LAST = "2027-01-04T10:00:00Z";
const SEALED = Buffer.from("sealed");

type Row = Readonly<Record<string, unknown>>;

/** A shop Studio decided on, its names, and what a test writes for it. */
async function world(tx: TransactionSql, status = "approved") {
  const merchant = id("mer");
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${merchant}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
  await tx`INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, reason, version,
                                         created_at, updated_at)
           VALUES (${id("ver")}, ${merchant}, ${status}, '{}', '[]'::jsonb, ${status === "rejected" ? "Non." : null}, 1, ${AT}, ${AT})`;
  const name = async (holder: string, said: string, of = merchant) => {
    const one = id("vnm");
    await tx`INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_by, recorded_at)
             VALUES (${one}, ${of}, ${holder}, ${said}, 'usr_admin', ${AT})`;
    return one;
  };
  const shop = await name("shop", "Maison Awa");
  const row = (over: Row = {}): Row => ({
    id: id("pac"),
    merchant_id: merchant,
    provider: "simulated",
    environment: "simulation",
    simulated: true,
    network_id: "reseau_a",
    network: "Réseau A",
    number_suffix: "12",
    number_sealed: SEALED,
    holder: "shop",
    verified_name_id: shop,
    state: "checking",
    given_at: AT,
    given_by: "usr_owner",
    version: 1,
    ...over,
  });
  /** What the database says of an account written so. */
  const gives = (over: Row = {}, on = tx) => sqlState(on, (sp) => sp`INSERT INTO app.payout_account ${sp(row(over))}`);
  /** The account given, and what the database says of a change to it, a version on. */
  const account = async () => {
    const one = row();
    await tx`INSERT INTO app.payout_account ${tx(one)}`;
    const of = one["id"] as string;
    const moves = (over: Row, version = 2) =>
      sqlState(tx, (sp) => sp`UPDATE app.payout_account SET ${sp({ ...over, version })} WHERE id = ${of}`);
    return { id: of, moves };
  };
  return { merchant, shop, name, gives, account };
}
const SETTLED = { state: "verified", asked_at: LATER, settled_at: LATER, number_sealed: null } as const;

describe("a verified name (0065)", () => {
  it("is never changed or taken away: another follows it", async () => {
    await rolledBack(sql, async (tx) => {
      const { shop, name, merchant } = await world(tx);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.verified_name SET name = 'Autre' WHERE id = ${shop}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.verified_name WHERE id = ${shop}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.verified_name CASCADE`)).toBe(REFUSED);
      await name("shop", "Maison Awa et fils");
      const rows = await tx`SELECT name FROM app.verified_name WHERE merchant_id = ${merchant} ORDER BY seq`;
      expect(rows.map((row) => row["name"] as string)).toEqual(["Maison Awa", "Maison Awa et fils"]);
    });
  });

  it("is a holder's we know, in words we can show", async () => {
    await rolledBack(sql, async (tx) => {
      const { merchant } = await world(tx);
      const says = (holder: string, name: string, of = merchant) =>
        sqlState(
          tx,
          (sp) => sp`INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
                     VALUES (${id("vnm")}, ${of}, ${holder}, ${name}, ${AT})`,
        );
      expect(await says("owner", "Awa Sawadogo")).toBe("none");
      expect(await says("cousin", "Awa Sawadogo")).toBe(CHECK);
      for (const bad of ["", " Awa", "Awa\u0000Sawadogo".replace("\u0000", "\u0007"), "a".repeat(121)])
        expect(await says("owner", bad), JSON.stringify(bad)).toBe(CHECK);
      expect(await says("owner", "Awa Sawadogo", "mer_absent")).toBe(FOREIGN);
    });
  });

  it("is a step of the history that decides nothing, for a shop decided on", async () => {
    await rolledBack(sql, async (tx) => {
      const { merchant } = await world(tx);
      let version = 1;
      const step = (status: string, recorded: string | null) => {
        version += 1;
        const [party, items] = [
          status === "submitted" ? "merchant" : "studio",
          status === "needs_information" ? ["branch_photo"] : [],
        ];
        return sqlState(
          tx,
          (sp) => sp`
            INSERT INTO app.verification_event (id, verification_id, status, by_party, actor_id, requested_items,
                                                permitted_activities, request_id, occurred_at, version, recorded)
            SELECT ${id("vev")}, id, ${status}, ${party}, 'usr_admin', ${sp.json(items)}, '{}',
                   ${`req_${"u".repeat(22)}`}, ${AT}, ${version}, ${recorded}
            FROM app.verification WHERE merchant_id = ${merchant}`,
        );
      };
      for (const status of ["approved", "restricted"]) {
        expect(await step(status, null), status).toBe("none");
        expect(await step(status, "owner_name"), status).toBe("none");
        expect(await step(status, "shop_name"), status).toBe(CHECK);
      }
      for (const status of ["submitted", "needs_information", "rejected"]) {
        expect(await step(status, null), status).toBe("none");
        expect(await step(status, "owner_name"), status).toBe(CHECK);
      }
    });
  });
});

describe("a payout account (0065)", () => {
  it("is given to be checked, one at a time, under the last name verified for its holder, for a shop decided on", async () => {
    await rolledBack(sql, async (tx) => {
      const { gives, name, shop } = await world(tx);
      for (const early of [
        { state: "verified", asked_at: AT, settled_at: AT, number_sealed: null },
        { version: 2 },
        { replaced_at: AT, number_sealed: null },
        { asked_at: AT },
        { provider_reference: "SIM-CPT-1" },
        { provider_code: "DONE" },
      ])
        expect(await gives(early), JSON.stringify(early)).toBe(REFUSED);
      // Another holder's name, another shop's, and one since corrected.
      const owner = await name("owner", "Awa Sawadogo");
      expect(await gives({ verified_name_id: owner })).toBe(FOREIGN);
      const elsewhere = await world(tx);
      expect(await gives({ verified_name_id: elsewhere.shop })).toBe(FOREIGN);
      const corrected = await name("shop", "Maison Awa et fils");
      expect(await gives({ verified_name_id: shop })).toBe(REFUSED);
      expect(await gives({ verified_name_id: corrected })).toBe("none");
      expect(await gives({ verified_name_id: corrected })).toBe(UNIQUE);
    });
  });

  it("waits for Studio's word on the shop", async () => {
    await rolledBack(sql, async (tx) => {
      for (const status of ["draft", "submitted", "rejected"])
        expect(await (await world(tx, status)).gives()).toBe(REFUSED);
      expect(await (await world(tx, "restricted")).gives()).toBe("none");
    });
  });

  it("holds the number sealed while it's checked and stands, and never after (T13)", async () => {
    await rolledBack(sql, async (tx) => {
      const { gives, account } = await world(tx);
      expect(await gives({ number_sealed: null })).toBe(CHECK);
      for (const suffix of ["1", "123", "1a", "+2"]) expect(await gives({ number_suffix: suffix }), suffix).toBe(CHECK);
      const { moves } = await account();
      expect(await moves({ ...SETTLED, number_sealed: SEALED })).toBe(CHECK);
      expect(await moves({ replaced_at: LATER })).toBe(CHECK);
      expect(await moves({ number_sealed: null })).toBe(CHECK);
      expect(await moves({ number_sealed: Buffer.from("another") })).toBe(REFUSED);
      expect(await moves({ asked_at: LATER })).toBe("none");
    });
  });

  it("is refused without a question when its name was corrected before it (FQ129)", async () => {
    await rolledBack(sql, async (tx) => {
      const { moves } = await (await world(tx)).account();
      expect(await moves({ state: "refused", settled_at: LATER, number_sealed: null })).toBe("none");
    });
  });

  it("is settled once, verified only after it was asked about, and keeps what it is", async () => {
    await rolledBack(sql, async (tx) => {
      const { account, name } = await world(tx);
      const { id: of, moves } = await account();
      expect(await moves({ ...SETTLED, asked_at: null })).toBe(CHECK);
      expect(await moves({ state: "refused", asked_at: LATER, number_sealed: null })).toBe(CHECK);
      const owner = await name("owner", "Awa Sawadogo");
      const others: Row[] = [
        { id: id("pac") },
        { merchant_id: (await world(tx)).merchant },
        { provider: "autre" },
        { environment: "test" },
        { network_id: "reseau_b" },
        { network: "Réseau B" },
        { number_suffix: "13" },
        { holder: "owner", verified_name_id: owner },
        { given_at: LATER },
        { given_by: "usr_other" },
      ];
      for (const other of others) expect(await moves(other), JSON.stringify(other)).toBe(REFUSED);
      expect(await moves({ asked_at: LATER }, 3)).toBe(REFUSED);
      expect(await moves({ asked_at: LATER }, 1)).toBe(REFUSED);

      expect(await moves(SETTLED)).toBe("none");
      expect(await moves({ state: "refused" }, 3)).toBe(REFUSED);
      expect(await moves({ settled_at: LAST }, 3)).toBe(REFUSED);
      expect(await moves({ state: "checking", settled_at: null, number_sealed: SEALED }, 3)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.payout_account WHERE id = ${of}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.payout_account CASCADE`)).toBe(REFUSED);
    });
  });

  it("gives its place to the next, and never moves again", async () => {
    await rolledBack(sql, async (tx) => {
      const { account, gives } = await world(tx);
      const { moves } = await account();
      expect(await gives({ given_at: LATER })).toBe(UNIQUE);
      expect(await moves({ replaced_at: LATER, number_sealed: null })).toBe("none");
      expect(await gives({ given_at: LATER })).toBe("none");
      for (const late of [{ replaced_at: null, number_sealed: SEALED }, SETTLED, { asked_at: LATER }])
        expect(await moves(late, 3), JSON.stringify(late)).toBe(REFUSED);
    });
  });

  it("is a simulated partner's only beside its books, and says so (T44)", async () => {
    await rolledBack(sql, async (tx) => {
      const { gives } = await world(tx);
      expect(await gives({ simulated: false })).toBe(CHECK);
      expect(await gives({ simulated: false, environment: "live" })).toBe(CHECK);
      expect(await gives({ simulated: false, environment: "live", provider: "autre" })).toBe("none");
    });
    await rolledBack(sql, async (tx) => {
      const { gives } = await world(tx);
      await dropBooks(tx);
      expect(await gives()).toBe(REFUSED);
    });
  });
});

describe("the code that changes it (0065; T21)", () => {
  it("is one at a time for an owner, and forgets its installation once it ends", async () => {
    await rolledBack(sql, async (tx) => {
      const { merchant } = await world(tx);
      const owner = id("usr");
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${owner}, 1, ${AT}, ${AT})`;
      const code = (over: Row = {}): Row => ({
        ...{ id: id("pcc"), user_id: owner, merchant_id: merchant, installation_id: randomUUID() },
        ...{ code_hash: Buffer.alloc(32), created_at: AT, expires_at: LATER, ...over },
      });
      const asks = (over: Row = {}) => sqlState(tx, (sp) => sp`INSERT INTO app.payout_account_code ${sp(code(over))}`);
      expect(await asks({ code_hash: Buffer.alloc(31) })).toBe(CHECK);
      expect(await asks({ expires_at: AT })).toBe(CHECK);
      expect(await asks({ installation_id: null })).toBe(CHECK);
      expect(await asks({ ended_at: LATER, ended_because: "used" })).toBe(CHECK);
      expect(await asks({ ended_at: LATER, ended_because: "lost", installation_id: null })).toBe(CHECK);
      expect(await asks({ user_id: "usr_absent" })).toBe(FOREIGN);
      expect(await asks()).toBe("none");
      expect(await asks()).toBe(UNIQUE);
      expect(await asks({ ended_at: LATER, ended_because: "tries", installation_id: null })).toBe("none");
    });
  });

  it("is counted beside a sign-in's, under keys of its own", async () => {
    await rolledBack(sql, async (tx) => {
      const counts = (key: string, over: Row = {}) =>
        sqlState(
          tx,
          (sp) =>
            sp`INSERT INTO app.sign_in_limit ${sp({ limit_key: key, window_started_at: AT, codes: 0, wrong_tries: 0, last_code_at: null, ...over })}`,
        );
      const uuid = randomUUID();
      for (const key of ["phone:+22670999912", "payout_phone:+22670999912"]) {
        expect(await counts(key, { wrong_tries: 2, last_code_at: AT }), key).toBe("none");
        expect(await counts(key), key).toBe(UNIQUE);
      }
      for (const key of [`installation:${uuid}`, `payout_installation:${uuid}`]) {
        expect(await counts(key, { wrong_tries: 1 }), key).toBe(CHECK);
        expect(await counts(key, { last_code_at: AT }), key).toBe(CHECK);
        expect(await counts(key), key).toBe("none");
      }
      for (const key of [
        "payout:+22670999912",
        "payout_phone:70999912",
        "payout_payout_phone:+22670999912",
        "x_phone:+22670999912",
      ])
        expect(await counts(key), key).toBe(CHECK);
    });
  });
});
