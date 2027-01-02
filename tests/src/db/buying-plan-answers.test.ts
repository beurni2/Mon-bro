// An answer to a Plan d'achat holds what db/migrations/0122_answers_to_buying_plans.sql says, whatever the API sends (spec
// §7, §8; ADR-111, ADR-112; T10, T12, T24, T59): an offer that runs answers a plan that's open, an address gives one at a
// time, and an answer is kept as it was given; the plan's answers are those open then, of shops whose page is public; and
// who still wants the product are its members but those who have a confirmed place in one. And a quote that relies on what
// its buyer said in a plan names one that its offer answers (0123). Each test writes its own rows,
// with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { confirmPlace, payPlace, plantEnd, plantPlace } from "../pro/campaign-rows.ts";
import { SIMULATED } from "../pro/planning.ts";
import { randomId as id } from "../random.ts";
import { clock, close, day, ends, planned, wholly, type Plan as Offer } from "./campaign-stand.ts";
import { AT } from "./pack-rows.ts";

const sql = appSql(2);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const [UNIQUE, REFUSED, FOREIGN_KEY, CHECK] = ["23505", "23000", "23503", "23514"];

async function user(tx: TransactionSql): Promise<string> {
  const made = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${made}, 1, ${AT}, ${AT})`;
  return made;
}
/** An offer planted from `AT` for five days, but for `change`, of a shop Studio has approved; its address's zone. */
async function offer(
  tx: TransactionSql,
  change: Readonly<Record<string, unknown>> = {},
): Promise<Offer & { readonly zone: string }> {
  const made = await planned(tx, change);
  await tx`
    INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, submitted_at,
                                  decided_at, version, created_at, updated_at)
    SELECT ${id("ver")}, merchant_id, 'approved', '{offer_plans}', '[]'::jsonb, ${AT}, ${AT}, 1, ${AT}, ${AT}
    FROM app.branch WHERE id = ${made.brn}`;
  const [its] = await tx<{ zone: string }[]>`SELECT zone_id AS zone FROM app.branch WHERE id = ${made.brn}`;
  return { ...made, zone: its?.zone ?? "" };
}
/** A Plan d'achat of the offer's product, started at `AT` in the offer's zone and another, its creator in both. */
async function wanted(
  tx: TransactionSql,
  of: { readonly vrt: string; readonly zone: string },
): Promise<{ plan: string; ben: string; zones: [string, string] }> {
  const [plan, ben, other] = [id("pa"), await user(tx), id("zon")];
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           SELECT ${other}, locality_id, 'Pissy', true, ${AT}, ${AT} FROM app.zone WHERE id = ${of.zone}`;
  await tx`
    INSERT INTO app.buying_plan (id, creator_id, creator_name, locality_id, entry_id, entry_version, details, condition,
                                 desired_xof, started_at, ends_at, state)
    SELECT ${plan}, ${ben}, 'Ben', locality_id, ${of.vrt}, 1, '[]'::jsonb, 'new', 110000, ${AT},
           ${AT}::timestamptz + interval '30 days', 'open'
    FROM app.zone WHERE id = ${of.zone}`;
  for (const [position, zone] of [of.zone, other].entries())
    await tx`INSERT INTO app.buying_plan_zone (buying_plan_id, zone_id, locality_id, position)
             SELECT ${plan}, id, locality_id, ${position} FROM app.zone WHERE id = ${zone}`;
  await joins(tx, plan, ben, [of.zone, other]);
  return { plan, ben, zones: [of.zone, other] };
}
async function joins(tx: TransactionSql, plan: string, who: string, zones: readonly string[]): Promise<void> {
  await tx`INSERT INTO app.buying_plan_member (buying_plan_id, user_id, joined_at, version, changed_at)
           VALUES (${plan}, ${who}, ${AT}, 2, ${AT})`;
  for (const zone of zones)
    await tx`INSERT INTO app.buying_plan_member_zone (buying_plan_id, user_id, zone_id) VALUES (${plan}, ${who}, ${zone})`;
  // What a commit would say of the plan; the offer's pieces are left out of these tests.
  await tx`SET CONSTRAINTS app.buying_plan_whole, app.buying_plan_member_whole, app.buying_plan_member_zone_whole IMMEDIATE`;
  await tx`SET CONSTRAINTS app.buying_plan_whole, app.buying_plan_member_whole, app.buying_plan_member_zone_whole DEFERRED`;
}
/** Given by anyone at all: who may answer is the API's to say. */
const given = (tx: TransactionSql, plan: string, { planId }: Pick<Offer, "planId">, at: string) => tx`
  INSERT INTO app.buying_plan_proposal (buying_plan_id, campaign_id, answered_by, answered_at)
  SELECT ${plan}, ${planId}, id, ${at} FROM app.app_user ORDER BY created_at, id LIMIT 1`;
/** What the database says to that answer; it's taken back. */
const said = (tx: TransactionSql, plan: string, offered: Pick<Offer, "planId">, at: string) =>
  sqlState(tx, (sp) => given(sp, plan, offered, at));
const answers = async (tx: TransactionSql, plan: string, at: string) =>
  (await tx<{ id: string }[]>`SELECT campaign_id AS id FROM app.buying_plan_answers(${plan}, ${at})`).map((a) => a.id);
/** Who wants the product at `at`, by zone in code-point order. */
const wanting = (tx: TransactionSql, plan: string, at: string) => tx<{ who: string; zone: string }[]>`
  SELECT user_id AS who, zone_id AS zone FROM app.buying_plan_wanting(${plan}, ${at})
  ORDER BY user_id COLLATE "C", zone_id COLLATE "C"`;

describe("an answer (app.buying_plan_proposal)", () => {
  it("is an offer that runs then, to a plan that's open then, and is read at once", async () => {
    await rolledBack(sql, async (tx) => {
      const own = await offer(tx);
      const { plan } = await wanted(tx, own);
      for (const when of [day(0, -1), close()]) expect(await said(tx, plan, own, when)).toBe(REFUSED);
      await given(tx, plan, own, day(1));
      expect(await answers(tx, plan, day(1, -1))).toEqual([]);
      expect(await answers(tx, plan, day(1))).toEqual([own.planId]);
      // Until the offer's last moment.
      expect(await answers(tx, plan, close(-1))).toEqual([own.planId]);
      expect(await answers(tx, plan, close())).toEqual([]);
    });
  });

  it("isn't given by an offer that ended early, nor to a plan that did", async () => {
    await rolledBack(sql, async (tx) => {
      const [ended, own] = [await offer(tx), await offer(tx)];
      const { plan } = await wanted(tx, own);
      await plantEnd(tx, { campaignId: ended.planId, at: day(1), by: "usr_awa" });
      expect(await said(tx, plan, ended, day(1))).toBe(REFUSED);
      await tx`UPDATE app.buying_plan SET state = 'closed', ended_at = ${day(1)} WHERE id = ${plan}`;
      expect(await said(tx, plan, own, day(1))).toBe(REFUSED);
      expect(await said(tx, "pa_personne", own, day(1))).toBe(FOREIGN_KEY);
    });
  });

  it("is refused at the plan's own last moment, which nothing has written yet", async () => {
    await rolledBack(sql, async (tx) => {
      const own = await offer(tx);
      const { plan } = await wanted(tx, { ...own });
      // The same plan, started long enough ago to end while the offer runs.
      const old = id("pa");
      await tx`
        INSERT INTO app.buying_plan (id, creator_id, creator_name, locality_id, entry_id, entry_version, details,
                                     condition, desired_xof, started_at, ends_at, state)
        SELECT ${old}, creator_id, 'Ben', locality_id, entry_id, 1, details, condition, desired_xof, ${day(-29)},
               ${day(1)}, 'open' FROM app.buying_plan WHERE id = ${plan}`;
      expect(await said(tx, old, own, day(1))).toBe(REFUSED);
      expect(await said(tx, old, own, day(1, -1))).toBe("none");
    });
  });

  it("is one at a time of an address, whose next comes once the first is over", async () => {
    await rolledBack(sql, async (tx) => {
      const own = await offer(tx);
      const { plan } = await wanted(tx, own);
      const next = id("pl");
      await tx`
        INSERT INTO app.campaign SELECT (jsonb_populate_record(NULL::app.campaign, to_jsonb(c) || jsonb_build_object(
          'id', ${next}::text))).* FROM app.campaign c WHERE id = ${own.planId}`;
      await given(tx, plan, own, day(1));
      expect(await said(tx, plan, own, day(2))).toBe(REFUSED);
      // Nor by a clock put back before the first.
      for (const when of [day(2), day(0, 1)])
        expect(await said(tx, plan, { ...own, planId: next }, when)).toBe(REFUSED);
      await plantEnd(tx, { campaignId: own.planId, at: day(2), by: "usr_awa" });
      expect(await answers(tx, plan, day(2))).toEqual([]);
      expect(await said(tx, plan, { ...own, planId: next }, day(2))).toBe("none");
      expect(await answers(tx, plan, day(2))).toEqual([next]);
      expect([REFUSED, UNIQUE]).toContain(await said(tx, plan, own, day(2)));
    });
  });

  it("is kept as it was given, and isn't among the plan's while its shop's page isn't public", async () => {
    await rolledBack(sql, async (tx) => {
      const own = await offer(tx);
      const { plan } = await wanted(tx, own);
      await given(tx, plan, own, day(1));
      for (const change of [
        (sp: TransactionSql) =>
          sp`UPDATE app.buying_plan_proposal SET answered_at = ${day(2)} WHERE buying_plan_id = ${plan}`,
        (sp: TransactionSql) => sp`DELETE FROM app.buying_plan_proposal WHERE buying_plan_id = ${plan}`,
      ])
        expect(await sqlState(tx, change)).toBe(REFUSED);
      await tx`
        UPDATE app.verification SET status = 'rejected', permitted_activities = '{}', reason = 'Dossier incomplet',
                                    version = version + 1
        WHERE merchant_id = (SELECT merchant_id FROM app.branch WHERE id = ${own.brn})`;
      expect(await answers(tx, plan, day(1))).toEqual([]);
    });
  });
});

it("are never emptied all at once, with what names them or without", async () => {
  await rolledBack(sql, async (tx) => {
    expect(await sqlState(tx, (sp) => sp`TRUNCATE app.buying_plan_proposal CASCADE`)).toBe(REFUSED);
  });
});

describe("a quote that relies on what somebody said there (app.campaign_quote.buying_plan_id; 0123; T18)", () => {
  it("names a plan its own offer answers, and asks nothing else about zones", async () => {
    await rolledBack(sql, async (tx) => {
      const [own, other] = [await offer(tx), await offer(tx)];
      const { plan } = await wanted(tx, own);
      await given(tx, plan, own, day(1));
      const awa = await user(tx);
      /** What the database says to a quote that Awa is given in the offer, from the plan `from`. */
      const quoted = (from: string | null, { planId } = own, outside = false) =>
        sqlState(
          tx,
          (sp) => sp`
            INSERT INTO app.campaign_quote (id, campaign_id, user_id, terms_hash, maximum_xof, due_now_xof,
                                            buyer_fees_xof, provisional_xof, networks, outside_zones, buying_plan_id,
                                            made_at, expires_at)
            SELECT ${id("cqt")}, id, ${awa}, terms_hash, (tiers -> 0 ->> 'price')::bigint, upfront_xof, 0,
                   (tiers -> 0 ->> 'price')::bigint, '{reseau_a}', ${outside}, ${from}, ${day(1)}, ${day(1, 60_000)}
            FROM app.campaign WHERE id = ${planId}`,
        );
      expect([await quoted(null), await quoted(null, own, true), await quoted(plan)]).toEqual(["none", "none", "none"]);
      expect(await quoted(plan, other)).toBe(FOREIGN_KEY);
      expect(await quoted("pa_personne")).toBe(FOREIGN_KEY);
      expect(await quoted(plan, own, true)).toBe(CHECK);
    });
  });
});

describe("who still wants the product (app.buying_plan_wanting; ADR-112)", () => {
  it("is every member in each zone, but who has a confirmed place in an answer, until it's over", async () => {
    await rolledBack(sql, async (tx) => {
      const own = await offer(tx);
      const { plan, ben, zones } = await wanted(tx, own);
      const awa = await user(tx);
      await joins(tx, plan, awa, zones.slice(0, 1));
      const everyone = [
        ...zones.map((zone) => ({ who: ben, zone })),
        ...zones.slice(0, 1).map((zone) => ({ who: awa, zone })),
      ].sort((a, b) => (a.who + a.zone < b.who + b.zone ? -1 : 1));
      const creator = everyone.filter((row) => row.who === ben);
      const place = (userId: string) =>
        plantPlace(tx, { campaignId: own.planId, userId, partner: SIMULATED }, clock(day(1)));
      const awas = await place(awa);
      const bens = await place(ben);
      await confirmPlace(tx, awas.id, clock(day(1, 60_000)));
      await confirmPlace(tx, bens.id, clock(day(1, 60_000)));
      // The offer answers nothing yet: a place in it is Awa's own business.
      expect(await wanting(tx, plan, day(2))).toEqual(everyone);
      await given(tx, plan, own, day(2));
      // The creator always counts; Awa doesn't, from the instant the partner confirmed the place.
      expect(await wanting(tx, plan, day(2))).toEqual(creator);
      expect(await wanting(tx, plan, day(1))).toEqual(everyone);
      await ends(tx, awas.id, day(3), "buyer_cancelled");
      expect(await wanting(tx, plan, day(3))).toEqual(everyone);
    });
  });

  it("counts somebody whose payment the partner hasn't confirmed, and somebody whose offer its shop cancelled", async () => {
    await rolledBack(sql, async (tx) => {
      const own = await offer(tx);
      const { plan, zones } = await wanted(tx, own);
      const awa = await user(tx);
      await joins(tx, plan, awa, zones.slice(0, 1));
      await given(tx, plan, own, day(1));
      const count = async (at: string) => (await wanting(tx, plan, at)).filter((row) => row.who === awa).length;
      const place = await plantPlace(tx, { campaignId: own.planId, userId: awa, partner: SIMULATED }, clock(day(1)));
      expect(await count(day(1))).toBe(1);
      await payPlace(tx, place.id, clock(day(1, 60_000)));
      expect(await count(day(1, 120_000))).toBe(1);
      await tx`UPDATE app.participation SET confirmed_at = ${day(1, 120_000)}, updated_at = ${day(1, 120_000)},
                                            version = version + 1 WHERE id = ${place.id}`;
      expect(await count(day(2))).toBe(0);
      await plantEnd(tx, { campaignId: own.planId, at: day(2), by: "usr_awa", change: { confirmed: 1 } });
      expect(await count(day(2))).toBe(1);
    });
  });

  it("leaves out for good who bought at an offer that succeeded, and counts again who did at one that didn't", async () => {
    for (const [minimum, price, counted] of [
      [1, 15_000, 0],
      [2, null, 1],
    ] as const)
      await rolledBack(sql, async (tx) => {
        const own = await offer(tx, { minimum });
        const { plan, zones } = await wanted(tx, own);
        const awa = await user(tx);
        await joins(tx, plan, awa, zones.slice(0, 1));
        await given(tx, plan, own, day(1));
        const count = async (at: string) => (await wanting(tx, plan, at)).filter((row) => row.who === awa).length;
        const place = await plantPlace(tx, { campaignId: own.planId, userId: awa, partner: SIMULATED }, clock(day(1)));
        await confirmPlace(tx, place.id, clock(day(1, 60_000)));
        // Closed, and not decided yet: the offer is no answer any more, and Awa still has the place.
        expect([await answers(tx, plan, close()), await count(close())]).toEqual([[], 0]);
        await wholly(tx, own, close(), 1, price);
        for (const at of [close(), day(20)]) expect(await count(at)).toBe(counted);
      });
  });

  it("leaves out a zone that closed, for everyone", async () => {
    await rolledBack(sql, async (tx) => {
      const own = await offer(tx);
      const { plan, ben, zones } = await wanted(tx, own);
      await tx`UPDATE app.zone SET active = false WHERE id = ${zones[0]}`;
      expect(await wanting(tx, plan, day(1))).toEqual([{ who: ben, zone: zones[1] }]);
    });
  });
});
