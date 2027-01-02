// A Plan d'achat somebody reported, and what Mon Bro decided, hold what db/migrations/0124_reported_buying_plans.sql says,
// whatever the API sends (spec §19; FQ186; T6, T13, T59): a report is of somebody else's plan that's still there, one at a
// time for a person, and is kept as it came; a decision settles the reports it counts, agrees with its plan and never
// changes; a plan is removed once, and nothing waits after. Each test writes its own rows, with random ids, in a
// transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { AT, variant } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const [UNIQUE, REFUSED, FOREIGN_KEY, CHECK, NOT_NULL] = ["23505", "23000", "23503", "23514", "23502"];
const LATER = "2026-12-25T08:00:00Z";

async function user(tx: TransactionSql): Promise<string> {
  const made = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${made}, 1, ${AT}, ${AT})`;
  return made;
}
/** A plan that's open, started at `AT` by somebody, without its zones: what a commit says of those is left out. */
async function plan(tx: TransactionSql): Promise<{ id: string; ben: string }> {
  const [made, ben, city] = [id("pa"), await user(tx), id("loc")];
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${city}, ${city}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.buying_plan (id, creator_id, creator_name, locality_id, entry_id, entry_version, details, condition,
                                 desired_xof, started_at, ends_at, state)
    VALUES (${made}, ${ben}, 'Ben', ${city}, ${await variant(tx)}, 1, '[]'::jsonb, 'new', 110000, ${AT},
            ${AT}::timestamptz + interval '30 days', 'open')`;
  return { id: made, ben };
}
const reports = (tx: TransactionSql, planId: string, who: string, change: Readonly<Record<string, unknown>> = {}) => tx`
  INSERT INTO app.buying_plan_report
  ${tx({ id: id("pap"), buying_plan_id: planId, user_id: who, reason: "spam", note: null, created_at: AT, decision_id: null, ...change })}`;
/** Somebody's report that waits: its id. */
async function report(tx: TransactionSql, planId: string, who?: string): Promise<string> {
  const made = id("pap");
  await reports(tx, planId, who ?? (await user(tx)), { id: made });
  return made;
}
const decides = async (tx: TransactionSql, planId: string, change: Readonly<Record<string, unknown>> = {}) => tx`
  INSERT INTO app.buying_plan_decision
  ${tx({ id: id("pad"), buying_plan_id: planId, outcome: "kept", reason: "Lu avec l’équipe", decided_by: await user(tx), decided_at: LATER, reports_decided: 1, ...change })}`;
const removed = (tx: TransactionSql, planId: string) =>
  tx`UPDATE app.buying_plan SET state = 'removed', ended_at = ${LATER} WHERE id = ${planId}`;
const settles = (tx: TransactionSql, one: string, decision: string) =>
  tx`UPDATE app.buying_plan_report SET decision_id = ${decision} WHERE id = ${one}`;
/** What a commit would say of the decisions. */
const whole = (tx: TransactionSql) =>
  sqlState(tx, (sp) => sp`SET CONSTRAINTS app.buying_plan_decision_whole IMMEDIATE`);

describe("a report (app.buying_plan_report)", () => {
  it("is of somebody else's plan that's still there, for one of the five reasons, with words or none", async () => {
    await rolledBack(sql, async (tx) => {
      const [{ id: its, ben }, awa] = [await plan(tx), await user(tx)];
      const said = (who: string, change?: Readonly<Record<string, unknown>>, of = its) =>
        sqlState(tx, (sp) => reports(sp, of, who, change));
      expect(await said(ben)).toBe(REFUSED);
      expect(await said(awa, {}, "pa_personne")).toBe(REFUSED);
      expect(await said(awa, { reason: "ugly" })).toBe(CHECK);
      for (const note of ["", "  ", "x".repeat(2_001)]) expect(await said(awa, { note })).toBe(CHECK);
      for (const reason of ["prohibited", "contact_details", "abusive", "spam", "other"])
        expect(await said(await user(tx), { reason, note: "Un numéro dans le nom" })).toBe("none");
      // One its creator closed is still there; one Mon Bro removed isn't.
      await tx`UPDATE app.buying_plan SET state = 'closed', ended_at = ${LATER} WHERE id = ${its}`;
      expect(await said(awa)).toBe("none");
      const other = (await plan(tx)).id;
      await removed(tx, other);
      expect(await said(awa, {}, other)).toBe(REFUSED);
    });
  });

  it("is one that waits for a person and a plan, the next once it's settled", async () => {
    await rolledBack(sql, async (tx) => {
      const [{ id: its }, awa] = [await plan(tx), await user(tx)];
      const first = await report(tx, its, awa);
      expect(await sqlState(tx, (sp) => reports(sp, its, awa))).toBe(UNIQUE);
      await reports(tx, its, await user(tx));
      await reports(tx, (await plan(tx)).id, awa);
      const decision = id("pad");
      // Born decided, it would never have waited.
      await decides(tx, its, { id: decision });
      expect(await sqlState(tx, async (sp) => reports(sp, its, await user(sp), { decision_id: decision }))).toBe(
        REFUSED,
      );
      await settles(tx, first, decision);
      await reports(tx, its, awa);
      expect(await whole(tx)).toBe("none");
    });
  });

  it("is kept as it came, and meets its own plan's decision once", async () => {
    await rolledBack(sql, async (tx) => {
      const [its, other] = [(await plan(tx)).id, (await plan(tx)).id];
      const [one, two] = [await report(tx, its), await report(tx, other)];
      const [decision, theirs] = [id("pad"), id("pad")];
      await decides(tx, its, { id: decision });
      await decides(tx, other, { id: theirs });
      const changed = (set: Readonly<Record<string, unknown>>) =>
        sqlState(tx, (sp) => sp`UPDATE app.buying_plan_report SET ${sp(set)} WHERE id = ${one}`);
      for (const set of [
        { reason: "other" },
        { note: "Autre chose" },
        { created_at: LATER },
        { user_id: await user(tx) },
        { decision_id: decision, reason: "other" },
      ])
        expect(await changed(set), JSON.stringify(set)).toBe(REFUSED);
      expect(await changed({ decision_id: theirs })).toBe(FOREIGN_KEY);
      await settles(tx, one, decision);
      await settles(tx, two, theirs);
      for (const set of [{ decision_id: null }, { decision_id: decision }]) expect(await changed(set)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.buying_plan_report WHERE id = ${one}`)).toBe(REFUSED);
      expect(await whole(tx)).toBe("none");
    });
    await rolledBack(sql, async (tx) => {
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.buying_plan_report`)).not.toBe("none");
    });
  });
});

describe("a decision (app.buying_plan_decision)", () => {
  it("has a reason, somebody who took it and a report at least, and is kept as made", async () => {
    await rolledBack(sql, async (tx) => {
      const its = (await plan(tx)).id;
      const one = await report(tx, its);
      const said = (change: Readonly<Record<string, unknown>>) => sqlState(tx, (sp) => decides(sp, its, change));
      expect(await said({ reports_decided: 0 })).toBe(CHECK);
      expect(await said({ reason: " " })).toBe(CHECK);
      expect(await said({ decided_by: null })).toBe(NOT_NULL);
      expect(await said({ decided_by: "usr_personne" })).toBe(FOREIGN_KEY);
      const decision = id("pad");
      await decides(tx, its, { id: decision });
      await settles(tx, one, decision);
      for (const set of [{ reason: "Une autre" }, { reports_decided: 2 }])
        expect(
          await sqlState(tx, (sp) => sp`UPDATE app.buying_plan_decision SET ${sp(set)} WHERE id = ${decision}`),
        ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.buying_plan_decision WHERE id = ${decision}`)).toBe(REFUSED);
      expect(await whole(tx)).toBe("none");
    });
  });

  it("agrees with its plan: none removes one that's still there, none keeps one that's gone, and it's removed once", async () => {
    await rolledBack(sql, async (tx) => {
      const its = (await plan(tx)).id;
      const one = await report(tx, its);
      const said = (outcome: string) => sqlState(tx, (sp) => decides(sp, its, { outcome }));
      expect(await said("removed")).toBe(REFUSED);
      await removed(tx, its);
      expect(await said("kept")).toBe(REFUSED);
      const decision = id("pad");
      await decides(tx, its, { id: decision, outcome: "removed" });
      await settles(tx, one, decision);
      expect(await said("removed")).toBe(UNIQUE);
      expect(await whole(tx)).toBe("none");
    });
  });

  it("settled the reports it counts by the commit, and a removal every one", async () => {
    await rolledBack(sql, async (tx) => {
      const its = (await plan(tx)).id;
      const [one, two] = [await report(tx, its), await report(tx, its)];
      const taken = async (outcome: "kept" | "removed", counts: number, settled: readonly string[]) => {
        let says = "";
        await tx
          .savepoint(async (sp) => {
            if (outcome === "removed") await removed(sp, its);
            const decision = id("pad");
            await decides(sp, its, { id: decision, outcome, reports_decided: counts });
            says = await sqlState(
              sp,
              (told) =>
                told`UPDATE app.buying_plan_report SET decision_id = ${decision} WHERE id = ANY(${[...settled]})`,
            );
            if (says === "none") says = await whole(sp);
            throw new Error("taken back");
          })
          .catch((error: unknown) => {
            if (!(error instanceof Error) || error.message !== "taken back") throw error;
          });
        return says;
      };
      expect(await taken("kept", 1, [])).toBe(REFUSED);
      expect(await taken("kept", 1, [one, two])).toBe(REFUSED);
      expect(await taken("kept", 2, [one])).toBe(REFUSED);
      expect(await taken("kept", 1, [one])).toBe("none");
      expect(await taken("removed", 1, [one])).toBe(REFUSED);
      expect(await taken("removed", 2, [one, two])).toBe("none");
    });
  });

  it("never settles another report after", async () => {
    await rolledBack(sql, async (tx) => {
      const its = (await plan(tx)).id;
      const one = await report(tx, its);
      const decision = id("pad");
      await decides(tx, its, { id: decision });
      await settles(tx, one, decision);
      expect(await whole(tx)).toBe("none");
      const late = await report(tx, its);
      expect(await sqlState(tx, (sp) => settles(sp, late, decision))).toBe(REFUSED);
    });
  });
});
