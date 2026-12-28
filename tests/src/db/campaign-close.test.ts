// What decides a Plan d'offre is held by db/migrations/0088_plan_decided.sql, whatever the API sends (spec §12; F07, F08,
// F10, F15; T1, T3, T34, T36, T37; docs/plans/stage-6-close.md): who's on its list at the close and who counts, the ten
// minutes the partner has for the last payments, the decision and its one price, what's said of each place, how each then
// ends, and the units the plan keeps. Each test writes its own rows, in a transaction that is rolled back.
import type { ServerNow } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { confirmPlace, plantEnd, plantPlace } from "../pro/campaign-rows.ts";
import { SIMULATED } from "../pro/planning.ts";
import { randomId as id } from "../random.ts";
import { day, moved, published, setAside, stand, type Stand } from "./campaign-stand.ts";
import { AT } from "./pack-rows.ts";

const sql = appSql(3);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const TWICE = "23505";
const REFUSED = "23000";
const TAKEN = "none";
const MINUTE = 60_000;

/** `ms` milliseconds from the close of a planted plan. */
const close = (ms = 0) => day(5, ms);
const clock = (at: string) => ({ epochMicroseconds: BigInt(Date.parse(at)) * 1000n }) as ServerNow;

interface Plan extends Stand {
  readonly planId: string;
}
/** A plan of four places, from 15 000, 12 000 at two. */
async function planned(tx: TransactionSql, change: Readonly<Record<string, unknown>> = {}): Promise<Plan> {
  const [at, planId] = [await stand(tx), id("pl")];
  await published(tx, at, { simulated: true, ...change }, planId);
  return { ...at, planId };
}
/** Someone's place, taken at `from` with its five minutes; paid and confirmed at `paid` if given. Its id. */
async function placed(tx: TransactionSql, { planId }: Plan, from: string, paid?: string): Promise<string> {
  const userId = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${userId}, 1, ${AT}, ${AT})`;
  // A quote lasts ten minutes, all before the close.
  const read = clock(from < close(-10 * MINUTE) ? from : close(-10 * MINUTE));
  const place = await plantPlace(tx, { campaignId: planId, userId, partner: SIMULATED, read }, clock(from));
  if (paid !== undefined) await confirmPlace(tx, place.id, clock(paid));
  return place.id;
}
/** The place ends `at`; its order isn't looked at (./participations.test.ts holds them to each other). */
const ends = (tx: TransactionSql, placeId: string, at: string, because: string) => tx`
  UPDATE app.participation SET ended_at = ${at}, ended_because = ${because}, updated_at = ${at}, version = version + 1
  WHERE id = ${placeId}`;
/** The partner took the money of this place back `at`, by its own time. */
const reversed = (tx: TransactionSql, placeId: string, at: string) => tx`
  UPDATE app.payment SET state = 'reversed', reversed_at = ${at}, updated_at = greatest(updated_at, ${at}),
                         version = version + 1
  WHERE order_id = (SELECT order_id FROM app.participation WHERE id = ${placeId})`;

/** What the plan's list says of each place, by its id: listed, counted, still open, and why it doesn't count. */
async function listOf(tx: TransactionSql, { planId }: Plan): Promise<Record<string, unknown[]>> {
  const rows = await tx<{ id: string; row: unknown[] }[]>`
    SELECT participation_id AS id, jsonb_build_array(listed, counted, still_open, because) AS row
    FROM app.places_at_close(${planId})`;
  return Object.fromEntries(rows.map(({ id: placeId, row }) => [placeId, row]));
}
const checking = (tx: TransactionSql, { planId }: Plan, from: string, until = 10 * MINUTE) => tx`
  INSERT INTO app.campaign_check (campaign_id, started_at, ends_at)
  VALUES (${planId}, ${from}, ${new Date(Date.parse(from) + until).toISOString()})`;
/** The plan decided `at`: `confirmed` counted, at `price`, or too few. */
const decided = (tx: TransactionSql, { planId }: Plan, at: string, confirmed: number, price: number | null) =>
  plantEnd(tx, {
    ...{ campaignId: planId, at },
    change: { confirmed, final_xof: price, outcome: price === null ? "unsuccessful" : "successful" },
  });
/** What's said of each place, as its list does. */
const rolled = (tx: TransactionSql, { planId }: Plan) => tx`
  INSERT INTO app.campaign_roll (campaign_id, participation_id, listed, counted, because)
  SELECT ${planId}, participation_id, listed, counted, because FROM app.places_at_close(${planId})`;
/** Decided whole, as at a commit. */
async function wholly(
  tx: TransactionSql,
  ...its: Parameters<typeof decided> extends [unknown, ...infer R] ? R : never
) {
  await decided(tx, ...its);
  await rolled(tx, its[0]);
  await tx`SET CONSTRAINTS app.campaign_end_has_its_roll IMMEDIATE`;
  await tx`SET CONSTRAINTS app.campaign_end_has_its_roll DEFERRED`;
}

describe("the list at the close (app.places_at_close; F15, T3)", () => {
  it("has those who paid by then and those whose five minutes still ran, and says why any other doesn't count", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      const [early, last, late, silent] = [
        await placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE)),
        // Its money was taken before the close, and heard after it.
        await placed(tx, plan, close(-2 * MINUTE), close(30_000)),
        // Its five minutes were over at the close itself; the next one's had a millisecond left.
        await placed(tx, plan, close(-5 * MINUTE)),
        await placed(tx, plan, close(-5 * MINUTE + 1)),
      ];
      expect(await listOf(tx, plan)).toEqual({
        [early]: [true, true, true, null],
        [last]: [true, true, true, null],
        [late]: [false, false, true, "not_confirmed"],
        [silent]: [true, false, true, "not_confirmed"],
      });
    });
  });

  it("doesn't have those who left before it, and keeps those whose money went back since (F10)", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx, { places: 5 });
      const [left, back, late, judged, both] = [
        await placed(tx, plan, close(-30 * MINUTE), close(-28 * MINUTE)),
        await placed(tx, plan, close(-30 * MINUTE), close(-28 * MINUTE)),
        await placed(tx, plan, close(-30 * MINUTE), close(-28 * MINUTE)),
        await placed(tx, plan, close(-30 * MINUTE), close(-28 * MINUTE)),
        await placed(tx, plan, close(-30 * MINUTE), close(-28 * MINUTE)),
      ];
      await ends(tx, left, close(-1), "payment_taken_back");
      // The partner's own time says when it took it back, not when we heard of it.
      await reversed(tx, back, close(-1));
      await ends(tx, back, close(MINUTE), "payment_taken_back");
      await reversed(tx, late, close());
      await ends(tx, late, close(MINUTE), "payment_taken_back");
      await ends(tx, judged, close(2 * MINUTE), "dispute");
      // A case ended it, then the partner's word came of a payment it had taken back before the close.
      await ends(tx, both, close(2 * MINUTE), "dispute");
      await reversed(tx, both, close(-1));
      expect(await listOf(tx, plan)).toEqual({
        [back]: [true, false, false, "payment_taken_back"],
        [late]: [true, true, false, null],
        [judged]: [true, true, false, null],
        [both]: [true, false, false, "dispute"],
      });
    });
  });
});

describe("the last payments' check (app.campaign_check; FQ25, FQ142)", () => {
  it("lasts ten minutes from the close or later, once, while the plan hasn't ended", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      const checks = (from: string, until?: number, at = plan) => sqlState(tx, (sp) => checking(sp, at, from, until));
      expect(await checks(close(-1))).toBe(REFUSED);
      for (const until of [10 * MINUTE - 1, 10 * MINUTE + 1]) expect(await checks(close(), until)).toBe("23514");
      expect(await checks(close(), undefined, { ...plan, planId: id("pl") })).toBe(REFUSED);
      await checking(tx, plan, close(7 * MINUTE));
      expect(await checks(close(8 * MINUTE))).toBe(TWICE);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.campaign_check SET ends_at = ends_at`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.campaign_check`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.campaign_check`)).toBe(REFUSED);
      const other = await planned(tx);
      await wholly(tx, other, close(), 0, null);
      expect(await checks(close(MINUTE), undefined, other)).toBe(REFUSED);
    });
  });
});

describe("the decision (app.campaign_end, app.campaign_roll; F07, F08, T36)", () => {
  it("waits ten minutes for a payment on the list, and never for one whose minutes were over", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      await placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE));
      await placed(tx, plan, close(-MINUTE));
      const decides = (at: string, its = plan) => sqlState(tx, (sp) => decided(sp, its, at, 1, 15_000));
      expect(await decides(close(MINUTE))).toBe(REFUSED);
      await checking(tx, plan, close(MINUTE));
      expect(await decides(close(11 * MINUTE - 1))).toBe(REFUSED);
      expect(await decides(close(11 * MINUTE))).toBe(TAKEN);
      const other = await planned(tx);
      await placed(tx, other, close(-9 * MINUTE), close(-8 * MINUTE));
      await placed(tx, other, close(-5 * MINUTE));
      expect(await decides(close(-1), other)).toBe(REFUSED);
      expect(await decides(close(), other)).toBe(TAKEN);
    });
  });

  it("is by how many count, at the price its terms give for as many", async () => {
    await rolledBack(sql, async (tx) => {
      for (const [minimum, buyers, price] of [
        [1, 1, 15_000],
        [1, 2, 12_000],
        [1, 3, 12_000],
        [3, 2, null],
        [1, 0, null],
      ] as const) {
        const plan = await planned(tx, { minimum });
        for (let each = 0; each < buyers; each += 1) await placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE));
        const where = `${String(buyers)} of ${String(minimum)}`;
        for (const [wrong, asked] of [
          [buyers + 1, price],
          [buyers - 1, price],
          [buyers, price === null ? 15_000 : null],
          [buyers, (price ?? 0) + 1],
          [buyers, price === 15_000 ? 12_000 : 15_000],
        ] as const)
          expect(await sqlState(tx, (sp) => decided(sp, plan, close(), wrong, asked)), where).toBe(REFUSED);
        await wholly(tx, plan, close(), buyers, price);
        // Never again, whatever it would say (T36).
        expect(await sqlState(tx, (sp) => decided(sp, plan, close(MINUTE), buyers, price)), where).toBe(TWICE);
        const cancels = (sp: TransactionSql) =>
          plantEnd(sp, { campaignId: plan.planId, at: close(MINUTE), by: "usr_awa", change: { confirmed: buyers } });
        expect(await sqlState(tx, cancels), where).toBe(TWICE);
      }
      expect(await sqlState(tx, (sp) => sp`UPDATE app.campaign_end SET final_xof = 1`)).toBe(REFUSED);
    });
  });

  it("may be its shop's cancellation after the close too, which counts those it gives back and waits for none (F11)", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      const back = await placed(tx, plan, close(-30 * MINUTE), close(-28 * MINUTE));
      await placed(tx, plan, close(-30 * MINUTE), close(-28 * MINUTE));
      await placed(tx, plan, close(-MINUTE));
      await reversed(tx, back, close());
      await ends(tx, back, close(MINUTE), "payment_taken_back");
      const cancels = (confirmed: number) =>
        sqlState(tx, (sp) =>
          plantEnd(sp, { campaignId: plan.planId, at: close(MINUTE), by: "usr_awa", change: { confirmed } }),
        );
      expect([await cancels(2), await cancels(0), await cancels(1)]).toEqual([REFUSED, REFUSED, TAKEN]);
    });
  });

  it("says of each place what its list said, whole and once, and nothing changes it", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      const [one, two, late] = [
        await placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE)),
        await placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE)),
        await placed(tx, plan, close(-6 * MINUTE)),
      ];
      const row = (placeId: string, counted: boolean, because: string | null = null, listed = true) => ({
        ...{ campaign_id: plan.planId, participation_id: placeId, listed, counted, because },
      });
      const [first, second, third] = [row(one, true), row(two, true), row(late, false, "not_confirmed", false)];
      const says = (...rows: ReturnType<typeof row>[]) =>
        sqlState(tx, async (sp) => {
          await decided(sp, plan, close(), 2, 12_000);
          if (rows.length > 0) await sp`INSERT INTO app.campaign_roll ${sp(rows)}`;
          await sp`SET CONSTRAINTS app.campaign_end_has_its_roll IMMEDIATE`;
        });
      expect(await says()).toBe(REFUSED);
      for (const [name, rows] of Object.entries({
        "someone is missing": [first, second],
        "one who counted is missing": [first, third],
        "another reason": [first, second, row(late, false, "no_place", false)],
        "it's on the list": [first, second, row(late, false, "not_confirmed")],
        "someone else counted": [first, row(two, false, "not_confirmed"), row(late, true)],
      }))
        expect(await says(...rows), name).toBe(REFUSED);
      expect(await says(first, second, row(late, false))).toBe("23514");
      expect(await says(first, second, row(late, true, null, false))).not.toBe(TAKEN);
      // Written in two goes, though each says true.
      const twice = sqlState(tx, async (sp) => {
        await decided(sp, plan, close(), 2, 12_000);
        await sp`INSERT INTO app.campaign_roll ${sp([first, second])}`;
        await sp`INSERT INTO app.campaign_roll ${sp([third])}`;
      });
      expect(await twice).toBe(REFUSED);
      // Nor before the decision, that it's part of.
      expect(await sqlState(tx, (sp) => rolled(sp, plan))).toBe("23503");
      await wholly(tx, plan, close(), 2, 12_000);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.campaign_roll SET counted = counted`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.campaign_roll`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.campaign_roll`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.campaign_end CASCADE`)).toBe(REFUSED);
    });
  });

  it("has no such list when its shop cancels: each place ends with the plan", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      await placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE));
      await plantEnd(tx, { campaignId: plan.planId, at: close(), by: "usr_awa", change: { confirmed: 1 } });
      expect(await sqlState(tx, (sp) => rolled(sp, plan))).toBe(REFUSED);
    });
  });
});

describe("what comes after it", () => {
  it("each place ends as the decision says, and one who counted only by what comes of them (T36, T39)", async () => {
    await rolledBack(sql, async (tx) => {
      for (const [minimum, its] of [
        [1, null],
        [3, "minimum_not_met"],
      ] as const) {
        const plan = await planned(tx, { minimum });
        const [counted, late] = [
          await placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE)),
          await placed(tx, plan, close(-6 * MINUTE)),
        ];
        const endsBy = (placeId: string, because: string) =>
          sqlState(tx, async (sp) => {
            await ends(sp, placeId, close(MINUTE), because);
            throw Object.assign(new Error("undone"), { code: TAKEN });
          });
        for (const because of ["minimum_not_met", "not_confirmed", "plan_cancelled"])
          expect(await endsBy(counted, because), `before it, ${because}`).toBe(REFUSED);
        await wholly(tx, plan, close(), 1, its === null ? 15_000 : null);
        const say = async (placeId: string) => {
          const [row] = await tx<{ said: string | null }[]>`SELECT app.campaign_says(${placeId}) AS said`;
          return row?.said;
        };
        expect([await say(counted), await say(late)]).toEqual([its, "not_confirmed"]);
        const said: Record<string, string[]> = { counted: [], late: [] };
        for (const because of [
          ...["payment_failed", "not_confirmed", "no_place", "amount_mismatch", "buyer_cancelled"],
          ...["payment_taken_back", "minimum_not_met", "plan_cancelled", "dispute"],
        ]) {
          if ((await endsBy(counted, because)) === TAKEN) said["counted"]?.push(because);
          if ((await endsBy(late, because)) === TAKEN) said["late"]?.push(because);
        }
        expect(said).toEqual({
          counted: its === null ? ["payment_taken_back", "dispute"] : ["minimum_not_met"],
          late: ["not_confirmed"],
        });
      }
    });
  });

  it("the plan keeps a unit for each buyer who counted, and gives the others back, once (T22)", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      await setAside(tx, plan, plan.planId);
      await placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE));
      const back = (units: number, from = 0) =>
        sqlState(tx, (sp) =>
          moved(sp, plan, {
            ...{ reason: "unpool", delta: [0, units, -units], version: from === 0 ? 3 : 4, campaign: plan.planId },
            after: [6, 2 + from + units, 4 - from - units],
          }),
        );
      expect(await back(3)).toBe(REFUSED);
      await wholly(tx, plan, close(), 1, 15_000);
      for (const units of [4, 2]) expect(await back(units), String(units)).toBe(REFUSED);
      expect(await back(3)).toBe(TAKEN);
      expect(await back(1, 3)).toBe(REFUSED);
    });
  });
});
