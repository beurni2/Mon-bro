// Staff invitations hold the shapes db/migrations/0012_staff.sql gives them, whatever the API sends
// (spec §18, §26, §32; T13, T21, T59): one of the four roles an owner invites, at a branch of its
// merchant, for a number in E.164 with its last two digits apart; open when made; accepted (by the
// account of that verified number) or revoked, never both, each written once; terms that never change;
// the number cleared only once it's closed; an acceptance that makes its grant by the commit; kept for
// audit. Each test writes its own rows, with random ids, in a transaction that is rolled back.
import { randomInt } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
// An end still to come by the database's own clock, which `app.keep_invitation` reads: no test run gets there.
const END = "2126-12-31T00:00:00Z";
const CHECK = "23514";
const REFUSED = "23000";
const FOREIGN = "23503";

const id = (prefix: string) => randomId(prefix);

/** A synthetic number no one holds, for an account rolled back with its test. */
const fresh = () => `+2267${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;

/** A merchant with one branch in a fresh locality, and an account with its verified number. */
async function shop(tx: TransactionSql): Promise<{ mer: string; brn: string; usr: string; phone: string }> {
  const [loc, zon, mer, brn, usr] = [id("loc"), id("zon"), id("mer"), id("brn"), id("usr")];
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                            created_at, updated_at)
    VALUES (${brn}, ${mer}, ${id("bq")}, 'Maison Awa', ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
  const phone = fresh();
  await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${usr}, ${phone}, ${AT})`;
  return { mer, brn, usr, phone };
}

interface Invite {
  role?: string;
  phone?: string | null;
  suffix?: string;
  branch?: string;
  ends?: string | null;
  accepted?: [string, string];
  revoked?: string;
}

async function invite(tx: TransactionSql, mer: string, brn: string, invite: Invite = {}): Promise<string> {
  const inv = id("grt");
  const phone = invite.phone === undefined ? "+22670000001" : invite.phone;
  await tx`
    INSERT INTO app.staff_invitation (id, merchant_id, branch_id, role, phone_e164, phone_suffix, invited_by, ends_at,
                                      created_at, accepted_at, accepted_by, revoked_at)
    VALUES (${inv}, ${mer}, ${invite.branch ?? brn}, ${invite.role ?? "cashier"}, ${phone},
            ${invite.suffix ?? (phone ?? "+22670000001").slice(-2)}, 'usr_owner',
            ${invite.ends === undefined ? END : invite.ends}, ${AT}, ${invite.accepted?.[0] ?? null},
            ${invite.accepted?.[1] ?? null}, ${invite.revoked ?? null})`;
  return inv;
}

/** The grant an acceptance makes, as the API writes it, then the acceptance itself, its number kept. */
async function accept(tx: TransactionSql, inv: string, mer: string, brn: string, usr: string, role = "cashier") {
  await tx`
    INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, ends_at, created_at, updated_at)
    VALUES (${inv}, ${mer}, ${brn}, ${usr}, ${role}, ${LATER}, ${END}, ${LATER}, ${LATER})`;
  await tx`UPDATE app.staff_invitation SET accepted_at = ${LATER}, accepted_by = ${usr} WHERE id = ${inv}`;
}

describe("a staff invitation", () => {
  it("names one of the four roles an owner invites, at a branch of its merchant, for a number in E.164", async () => {
    await rolledBack(sql, async (tx) => {
      const { mer, brn } = await shop(tx);
      const other = await shop(tx);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { role: "owner" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { role: "boss" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { phone: "70000001" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { phone: "+33612345678" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { branch: other.brn }))).toBe(FOREIGN);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { ends: AT }))).toBe(CHECK);
      // Its last two digits kept apart are the number's own.
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { suffix: "02" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { suffix: "1" }))).toBe(CHECK);
      for (const role of ["manager", "sales_clerk", "cashier", "finance"]) {
        expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { role })), role).toBe("none");
      }
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { ends: null }))).toBe("none");
    });
  });

  it("starts open, with its number: never already accepted or revoked", async () => {
    await rolledBack(sql, async (tx) => {
      const { mer, brn, usr } = await shop(tx);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { accepted: [LATER, usr] }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { revoked: LATER }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => invite(sp, mer, brn, { phone: null, suffix: "01" }))).toBe(REFUSED);
    });
  });

  it("is accepted or revoked, never both, each once, and keeps its terms", async () => {
    await rolledBack(sql, async (tx) => {
      const { mer, brn, usr, phone } = await shop(tx);
      const other = await shop(tx);
      const inv = await invite(tx, mer, brn, { phone });
      // An acceptance names who accepted (the account of the invited number), at a time from its
      // making to before its end.
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.staff_invitation SET accepted_at = ${LATER} WHERE id = ${inv}`),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.staff_invitation SET accepted_at = ${END}, accepted_by = ${usr} WHERE id = ${inv}`,
        ),
      ).toBe(CHECK);
      // Its terms never change: each changed to a value it doesn't hold (the number is drawn at
      // random, so a fixed one could be its own, and a write of the same value changes nothing).
      const otherPhone = phone === "+22670000002" ? "+22670000003" : "+22670000002";
      const otherSuffix = phone.endsWith("99") ? "98" : "99";
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.staff_invitation SET role = 'manager' WHERE id = ${inv}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_invitation SET phone_e164 = ${otherPhone} WHERE id = ${inv}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_invitation SET ends_at = NULL WHERE id = ${inv}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_invitation SET invited_by = 'usr_other' WHERE id = ${inv}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_invitation SET phone_suffix = ${otherSuffix} WHERE id = ${inv}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_invitation SET merchant_id = ${other.mer} WHERE id = ${inv}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_invitation SET branch_id = ${other.brn} WHERE id = ${inv}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_invitation SET created_at = ${LATER} WHERE id = ${inv}`,
        (sp: TransactionSql) => sp`UPDATE app.staff_invitation SET id = ${id("grt")} WHERE id = ${inv}`,
      ]) {
        expect(await sqlState(tx, change)).toBe(REFUSED);
      }
      // Revoked once: never accepted after, nor revoked again at another time.
      const revoked = await invite(tx, mer, brn, { phone });
      await tx`UPDATE app.staff_invitation SET revoked_at = ${LATER} WHERE id = ${revoked}`;
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.staff_invitation SET accepted_at = ${LATER}, accepted_by = ${usr} WHERE id = ${revoked}`,
        ),
      ).toBe(CHECK);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.staff_invitation SET revoked_at = ${END} WHERE id = ${revoked}`),
      ).toBe(REFUSED);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.staff_invitation SET revoked_at = NULL WHERE id = ${revoked}`),
      ).toBe(REFUSED);
      // Accepted once: never revoked here (the grant holds that), nor accepted again by another.
      await accept(tx, inv, mer, brn, usr);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.staff_invitation SET revoked_at = ${END} WHERE id = ${inv}`),
      ).toBe(CHECK);
      const someone = (await shop(tx)).usr;
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.staff_invitation SET accepted_by = ${someone} WHERE id = ${inv}`),
      ).toBe(REFUSED);
    });
  });

  it("makes its grant by the commit when it's accepted: the same id, account, merchant, branch, role and end", async () => {
    await rolledBack(sql, async (tx) => {
      const { mer, brn, usr, phone } = await shop(tx);
      const committed = (body: (sp: TransactionSql) => Promise<unknown>) =>
        sqlState(tx, async (sp) => {
          await body(sp);
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
      const acceptOnly = (sp: TransactionSql, inv: string, who = usr) =>
        sp`UPDATE app.staff_invitation SET accepted_at = ${LATER}, accepted_by = ${who} WHERE id = ${inv}`;
      const grant = (
        sp: TransactionSql,
        inv: string,
        terms: { role?: string; ends?: string | null; at?: string; user?: string } = {},
      ) =>
        sp`INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, ends_at, created_at,
                                        updated_at)
           VALUES (${inv}, ${mer}, ${brn}, ${terms.user ?? usr}, ${terms.role ?? "cashier"}, ${terms.at ?? LATER},
                   ${terms.ends === undefined ? END : terms.ends}, ${LATER}, ${LATER})`;
      expect(await committed(async (sp) => acceptOnly(sp, await invite(sp, mer, brn, { phone })))).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      for (const terms of [{ role: "manager" }, { ends: null }, { at: "2026-12-02T09:00:00Z" }]) {
        expect(
          await committed(async (sp) => {
            const inv = await invite(sp, mer, brn, { phone });
            await grant(sp, inv, terms);
            await acceptOnly(sp, inv);
          }),
          JSON.stringify(terms),
        ).toBe(REFUSED);
        await tx`SET CONSTRAINTS ALL DEFERRED`;
      }
      // Another account, even with its grant made to match: only the invited number's account accepts.
      const someone = (await shop(tx)).usr;
      expect(
        await committed(async (sp) => {
          const inv = await invite(sp, mer, brn, { phone });
          await grant(sp, inv, { user: someone });
          await acceptOnly(sp, inv, someone);
        }),
      ).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(
        await committed(async (sp) => {
          const inv = await invite(sp, mer, brn, { phone });
          await grant(sp, inv);
          await acceptOnly(sp, inv);
        }),
      ).toBe("none");
    });
  });

  it("clears its number only once it's closed, and only to nothing (spec §32)", async () => {
    await rolledBack(sql, async (tx) => {
      const { mer, brn, usr, phone } = await shop(tx);
      const clear = (inv: string) => (sp: TransactionSql) =>
        sp`UPDATE app.staff_invitation SET phone_e164 = NULL WHERE id = ${inv}`;
      // Open, until an end still to come: the number stays.
      const open = await invite(tx, mer, brn);
      expect(await sqlState(tx, clear(open))).toBe(REFUSED);
      const lasting = await invite(tx, mer, brn, { ends: null });
      expect(await sqlState(tx, clear(lasting))).toBe(REFUSED);
      // Revoked, or past its end by the database's clock: cleared once, never put back nor changed.
      const revoked = await invite(tx, mer, brn);
      await tx`UPDATE app.staff_invitation SET revoked_at = ${LATER} WHERE id = ${revoked}`;
      expect(await sqlState(tx, clear(revoked))).toBe("none");
      await tx`UPDATE app.staff_invitation SET phone_e164 = NULL WHERE id = ${revoked}`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.staff_invitation SET phone_e164 = '+22670000001' WHERE id = ${revoked}`,
        ),
      ).toBe(REFUSED);
      const ended = await invite(tx, mer, brn, { ends: "2026-12-03T08:40:00Z" });
      expect(await sqlState(tx, clear(ended))).toBe("none");
      // Accepted, in the same write as the acceptance (as the API does) or after.
      const accepted = await invite(tx, mer, brn, { phone });
      await tx`
        INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, ends_at, created_at,
                                     updated_at)
        VALUES (${accepted}, ${mer}, ${brn}, ${usr}, 'cashier', ${LATER}, ${END}, ${LATER}, ${LATER})`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.staff_invitation SET accepted_at = ${LATER}, accepted_by = ${usr}, phone_e164 = NULL
                     WHERE id = ${accepted}`,
        ),
      ).toBe("none");
    });
  });

  it("is kept for audit: never deleted nor truncated", async () => {
    await rolledBack(sql, async (tx) => {
      const { mer, brn } = await shop(tx);
      const inv = await invite(tx, mer, brn);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.staff_invitation WHERE id = ${inv}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.staff_invitation`)).toBe(REFUSED);
    });
  });
});
