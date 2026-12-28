// What Mon Bro decides of a Plan d'offre holds the shape db/migrations/0096_plan_decisions.sql gives it, whatever the API
// sends (spec §12, §19; FQ143; T1, T3, T36, T59): a stop, then a resume, in turn until the close; a cancellation that is
// the plan's end, by that very decision; nothing after its end; and none of it changes afterwards. Each test writes its
// own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { plantEnd } from "../pro/campaign-rows.ts";
import { randomId as id } from "../random.ts";
import { close, day, planned, type Plan } from "./campaign-stand.ts";

const sql = appSql(2);
// A made-up plan's row needs the simulated partner beside it.
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const CHECK = "23514";
const REFUSED = "23000";
const TAKEN = "none";
const ADMIN = "usr_studio_awa";
/** The plan opens at its publication, and closes five days later. */
const [FIRST, SECOND, THIRD] = [day(1), day(2), day(3)];

interface Row {
  readonly id: string;
  readonly act: string;
  readonly number: number;
  readonly at: string;
  readonly reason?: string;
}
const decide =
  ({ planId }: Plan, { at, ...row }: Row) =>
  (tx: TransactionSql) => tx`
  INSERT INTO app.campaign_decision ${tx({
    ...{ campaign_id: planId, reason: "La garantie annoncée est fausse.", decided_by: ADMIN, decided_at: at },
    ...row,
  })}`;
const decision = (act: string, number: number, at: string, reason?: string): Row => ({
  ...{ id: id("cdn"), act, number, at },
  ...(reason === undefined ? {} : { reason }),
});
const stopped = async (tx: TransactionSql, { planId }: Plan) =>
  (await tx<{ its: boolean }[]>`SELECT app.campaign_stopped(${planId}) AS its`)[0]?.its;
/** The end a cancellation makes, by the decision `row`. */
const endedBy =
  ({ planId }: Plan, row: Row, change: { by?: string; at?: string } = {}) =>
  (tx: TransactionSql) =>
    plantEnd(tx, {
      ...{ campaignId: planId, at: change.at ?? row.at, by: change.by ?? ADMIN, change: { decision_id: row.id } },
    });
const kept = (tx: TransactionSql) => tx`SET CONSTRAINTS app.campaign_decision_ends_it IMMEDIATE`;

describe("a plan stopped, then resumed (0097; FQ143)", () => {
  it("in turn, each after the other, from its publication until its close", () =>
    rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      const refused = async (row: Row) => sqlState(tx, decide(plan, row));
      expect(await stopped(tx, plan)).toBe(false);
      expect(await refused(decision("resume", 1, FIRST))).toBe(REFUSED);
      expect(await refused(decision("stop", 2, FIRST))).toBe(REFUSED);
      expect(await refused(decision("stop", 1, day(0, -1)))).toBe(REFUSED);
      expect(await refused(decision("stop", 1, close()))).toBe(REFUSED);
      expect(await refused(decision("stop", 1, FIRST, " "))).toBe(CHECK);
      expect(await refused(decision("stop", 1, FIRST, "a".repeat(301)))).toBe(CHECK);
      expect(await refused(decision("stop", 1, SECOND))).toBe(TAKEN);
      expect(await stopped(tx, plan)).toBe(true);
      expect(await refused(decision("stop", 2, THIRD))).toBe(REFUSED);
      expect(await refused(decision("pause", 2, THIRD))).toBe(CHECK);
      expect(await refused(decision("resume", 2, FIRST))).toBe(REFUSED);
      expect(await refused(decision("resume", 2, close(-1)))).toBe(TAKEN);
      expect(await stopped(tx, plan)).toBe(false);
      expect(await refused(decision("stop", 3, close()))).toBe(REFUSED);
    }));

  it("is kept as it was", () =>
    rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      await decide(plan, decision("stop", 1, FIRST))(tx);
      const changes = [
        (sp: TransactionSql) =>
          sp`UPDATE app.campaign_decision SET reason = 'Autre' WHERE campaign_id = ${plan.planId}`,
        (sp: TransactionSql) => sp`DELETE FROM app.campaign_decision WHERE campaign_id = ${plan.planId}`,
        (sp: TransactionSql) => sp`TRUNCATE app.campaign_decision CASCADE`,
      ];
      for (const change of changes) expect(await sqlState(tx, change)).not.toBe(TAKEN);
    }));
});

describe("a plan Mon Bro cancels (0097; T36)", () => {
  it("ends by that very decision, before its close or after, and nothing is decided of it afterwards", () =>
    rolledBack(sql, async (tx) => {
      for (const at of [SECOND, close(60_000)]) {
        const plan = await planned(tx);
        await decide(plan, decision("stop", 1, FIRST))(tx);
        const cancels = decision("cancel", 2, at);
        await decide(plan, cancels)(tx);
        // Nothing follows it, before its end is written either.
        expect(await sqlState(tx, decide(plan, decision("stop", 3, at)))).toBe(REFUSED);
        expect(await sqlState(tx, decide(plan, decision("resume", 3, at)))).toBe(REFUSED);
        // Alone, it isn't an end.
        expect(await sqlState(tx, kept)).toBe(REFUSED);
        expect(await sqlState(tx, endedBy(plan, cancels, { by: "usr_someone" }))).toBe(REFUSED);
        expect(await sqlState(tx, endedBy(plan, cancels, { at: THIRD }))).toBe(REFUSED);
        await endedBy(plan, cancels)(tx);
        await kept(tx);
        await tx`SET CONSTRAINTS app.campaign_decision_ends_it DEFERRED`;
        for (const act of ["stop", "resume", "cancel"])
          expect(await sqlState(tx, decide(plan, decision(act, 3, close(120_000)))), act).toBe(REFUSED);
      }
    }));

  it("names no other decision, and an end that isn't a cancellation names none", () =>
    rolledBack(sql, async (tx) => {
      const [plan, other] = [await planned(tx), await planned(tx)];
      const stop = decision("stop", 1, SECOND);
      await decide(plan, stop)(tx);
      expect(await sqlState(tx, endedBy(plan, stop))).toBe(REFUSED);
      const cancels = decision("cancel", 1, SECOND);
      await decide(other, cancels)(tx);
      expect(await sqlState(tx, endedBy(plan, cancels))).toBe(REFUSED);
      const closed = (sp: TransactionSql) =>
        plantEnd(sp, { campaignId: other.planId, at: close(), change: { decision_id: cancels.id } });
      expect(await sqlState(tx, closed)).not.toBe(TAKEN);
      // Its shop's own cancellation names nobody's decision.
      const byShop = (sp: TransactionSql) => plantEnd(sp, { campaignId: plan.planId, at: SECOND, by: "usr_awa" });
      expect(await sqlState(tx, byShop)).toBe(TAKEN);
    }));
});
