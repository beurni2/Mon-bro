// Where a Plan d'offre's new buyers collect once its shop has moved (db/migrations/0117_plan_address.sql, whatever the API
// sends; spec §10.2, §11; FQ176; T1, T3, T31, T59, T72): the branch's address as it is then, one after another until the
// close or the end, and none of it changes afterwards. Each test writes its own rows, with random ids, in a transaction
// that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { plantEnd } from "../pro/campaign-rows.ts";
import { close, day, planned, type Plan } from "./campaign-stand.ts";

const sql = appSql(2);
// A made-up plan's row needs the simulated partner beside it.
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const REFUSED = "23000";
/** The plan opens at its publication, and closes five days later. */
const [FIRST, SECOND, THIRD] = [day(1), day(2), day(3)];
const NEW = "Avenue de la Liberté";
const NEWER = "Rue de la Chance";

const moves = (tx: TransactionSql, { brn }: Plan, address: string, landmark: string | null = null) =>
  tx`UPDATE app.branch SET address = ${address}, landmark = ${landmark}, version = version + 1 WHERE id = ${brn}`;
const says =
  ({ planId }: Plan, number: number, address: string, at: string, landmark: string | null = null) =>
  (tx: TransactionSql) => tx`
  INSERT INTO app.campaign_address ${tx({
    ...{ campaign_id: planId, number, address, landmark },
    ...{ confirmed_by: "usr_awa", confirmed_at: at },
  })}`;
const collectsAt = async (tx: TransactionSql, { planId }: Plan, toldBefore = "infinity") =>
  (await tx<{ its: string }[]>`SELECT address AS its FROM app.campaign_collects_at(${planId}, ${toldBefore})`)[0]?.its;
const published = async (tx: TransactionSql, { planId }: Plan) =>
  (await tx<{ its: string }[]>`SELECT pickup_address AS its FROM app.campaign WHERE id = ${planId}`)[0]?.its ?? "";

describe("where a plan's new buyers collect (0117)", () => {
  it("is its published address, then each one its shop says, and never moves the plan's own", () =>
    rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      const first = await published(tx, plan);
      expect(await collectsAt(tx, plan)).toBe(first);
      await moves(tx, plan, NEW, "Près du rond-point");
      // The branch has moved, and its buyers are told nothing new until its shop says so.
      expect(await collectsAt(tx, plan)).toBe(first);
      await says(plan, 1, NEW, FIRST, "Près du rond-point")(tx);
      expect(await collectsAt(tx, plan)).toBe(NEW);
      await moves(tx, plan, NEWER);
      await says(plan, 2, NEWER, SECOND)(tx);
      // Back where it was published: that's said too.
      await moves(tx, plan, first);
      await says(plan, 3, first, THIRD)(tx);
      expect([await collectsAt(tx, plan), await published(tx, plan)]).toEqual([first, first]);
      // Whoever had joined by then was told what was said before, never at that same moment (T3).
      const told = [FIRST, SECOND, THIRD].map(async (by) => collectsAt(tx, plan, by));
      expect(await Promise.all(told)).toEqual([first, NEW, NEWER]);
    }));

  it("is the branch's address then, when it's another one, each at its rank and its time", () =>
    rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      const first = await published(tx, plan);
      // Nothing to say while the branch hasn't moved.
      expect(await sqlState(tx, says(plan, 1, first, FIRST))).toBe(REFUSED);
      await moves(tx, plan, NEW, "Près du rond-point");
      for (const wrong of [
        says(plan, 1, NEWER, FIRST, "Près du rond-point"),
        says(plan, 1, NEW, FIRST),
        says(plan, 2, NEW, FIRST, "Près du rond-point"),
        // Before the plan was published, and from its close (T3).
        says(plan, 1, NEW, day(-1), "Près du rond-point"),
        says(plan, 1, NEW, close(), "Près du rond-point"),
      ])
        expect(await sqlState(tx, wrong)).toBe(REFUSED);
      await says(plan, 1, NEW, SECOND, "Près du rond-point")(tx);
      // Said once; the next one isn't before it.
      expect(await sqlState(tx, says(plan, 2, NEW, SECOND, "Près du rond-point"))).toBe(REFUSED);
      await moves(tx, plan, NEWER);
      expect(await sqlState(tx, says(plan, 2, NEWER, FIRST))).toBe(REFUSED);
    }));

  it("is said of no plan that ended", () =>
    rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      await moves(tx, plan, NEW);
      await plantEnd(tx, { campaignId: plan.planId, at: FIRST, by: "usr_awa" });
      expect(await sqlState(tx, says(plan, 1, NEW, SECOND))).toBe(REFUSED);
    }));

  it("is kept as it was", () =>
    rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      await moves(tx, plan, NEW);
      await says(plan, 1, NEW, FIRST)(tx);
      const { planId } = plan;
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.campaign_address SET address = ${NEWER} WHERE campaign_id = ${planId}`,
        (sp: TransactionSql) => sp`DELETE FROM app.campaign_address WHERE campaign_id = ${planId}`,
        (sp: TransactionSql) => sp`TRUNCATE app.campaign_address`,
      ])
        expect(await sqlState(tx, change)).not.toBe("none");
    }));
});
