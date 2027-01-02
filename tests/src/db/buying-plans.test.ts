// A Plan d'achat's rows hold what db/migrations/0120_buying_plans.sql says, whatever the API sends (spec §7, §8; T18, T24,
// T55, T59; ADR-111, ADR-112; FQ178): a plan starts open, for a published version, for thirty days, and only ends; its
// zones are its city's and its publication's; a member is one row for good, one version up at a time, who joins while
// the plan is open and has a zone at least; its creator is in it everywhere, and never leaves. Each test writes its own
// rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { AT, variant } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const [CHECK, UNIQUE, REFUSED, FOREIGN_KEY] = ["23514", "23505", "23000", "23503"];
const DAY = 86_400_000;
const at = (ms: number) => new Date(Date.parse(AT) + ms).toISOString();

interface World {
  loc: string;
  zones: [string, string];
  vrt: string;
  ben: string;
  awa: string;
}
async function user(tx: TransactionSql): Promise<string> {
  const made = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${made}, 1, ${AT}, ${AT})`;
  return made;
}
async function city(tx: TransactionSql): Promise<{ loc: string; zones: [string, string] }> {
  const [loc, one, other] = [id("loc"), id("zon"), id("zon")];
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  for (const zone of [one, other])
    await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
             VALUES (${zone}, ${loc}, ${`Zone ${zone}`}, true, ${AT}, ${AT})`;
  return { loc, zones: [one, other] };
}
const world = async (tx: TransactionSql): Promise<World> => ({
  ...(await city(tx)),
  vrt: await variant(tx),
  ben: await user(tx),
  awa: await user(tx),
});

const row = (w: World) => ({
  id: id("pa"),
  creator_id: w.ben,
  creator_name: "Ben",
  locality_id: w.loc,
  entry_id: w.vrt,
  entry_version: 1,
  condition: "new",
  desired_xof: 110_000,
  started_at: AT,
  ends_at: at(30 * DAY),
  state: "open",
  ended_at: null as string | null,
});
type Row = ReturnType<typeof row>;
const planted = async (tx: TransactionSql, w: World, fields: Partial<Row> = {}, details = "[]"): Promise<string> => {
  const made = { ...row(w), ...fields };
  await tx`INSERT INTO app.buying_plan ${tx({ ...made, details: tx`${details}::text::jsonb` as unknown as string })}`;
  return made.id;
};
const placed = (tx: TransactionSql, plan: string, w: World, zone: string, position: number, loc = w.loc) =>
  tx`INSERT INTO app.buying_plan_zone ${tx({ buying_plan_id: plan, zone_id: zone, locality_id: loc, position })}`;
const member = (user_id: string, ms = 0) => ({ user_id, joined_at: at(ms), version: 2, changed_at: at(ms) });
const joins = (tx: TransactionSql, plan: string, fields: Readonly<Record<string, unknown>>) =>
  tx`INSERT INTO app.buying_plan_member ${tx({ buying_plan_id: plan, ...fields })}`;
const chooses = (tx: TransactionSql, plan: string, who: string, zone: string) =>
  tx`INSERT INTO app.buying_plan_member_zone ${tx({ buying_plan_id: plan, user_id: who, zone_id: zone })}`;
/** What a commit would say of everything written so far. */
const settled = async (tx: TransactionSql) => {
  await tx`SET CONSTRAINTS ALL IMMEDIATE`;
  await tx`SET CONSTRAINTS ALL DEFERRED`;
};
/** A plan as the API starts one: both zones, its creator in each. */
async function started(tx: TransactionSql, w: World, fields: Partial<Row> = {}): Promise<string> {
  const plan = await planted(tx, w, fields);
  for (const [position, zone] of w.zones.entries()) await placed(tx, plan, w, zone, position);
  await joins(tx, plan, member(w.ben));
  for (const zone of w.zones) await chooses(tx, plan, w.ben, zone);
  await settled(tx);
  return plan;
}
const changes = (tx: TransactionSql, plan: string, fields: Partial<Row>) =>
  tx`UPDATE app.buying_plan SET ${tx(fields)} WHERE id = ${plan}`;

describe("a plan (app.buying_plan)", () => {
  it("starts open, for a published version and thirty days to the instant, at a whole price", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const refused = (fields: Partial<Row>, details?: string) => sqlState(tx, (sp) => planted(sp, w, fields, details));
      for (const ends of [30 * DAY - 1, 30 * DAY + 1]) expect(await refused({ ends_at: at(ends) })).toBe(CHECK);
      for (const price of [0, 1_000_000_001]) expect(await refused({ desired_xof: price })).toBe(CHECK);
      expect(await refused({ state: "closed", ended_at: AT })).toBe(REFUSED);
      expect(await refused({ ended_at: AT })).toBe(CHECK);
      expect(await refused({ entry_version: 2 })).toBe(REFUSED);
      expect(await refused({ condition: "any" })).toBe(CHECK);
      expect(await refused({ creator_name: " " })).toBe(CHECK);
      expect(await refused({}, "{}")).toBe(CHECK);
      expect(await refused({ locality_id: id("loc") })).toBe(FOREIGN_KEY);
      await tx`INSERT INTO app.catalog_version
               SELECT (jsonb_populate_record(v, ${'{"number": 2, "state": "draft", "published_at": null, "published_by": null}'}::text::jsonb)).*
               FROM app.catalog_version v WHERE v.entry_id = ${w.vrt}`;
      expect(await refused({ entry_version: 2 })).toBe(REFUSED);
      expect(await refused({})).toBe("none");
    });
  });

  it("only ends, once, before its last moment or when Mon Bro removes it", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const plan = await started(tx, w);
      const refused = (fields: Partial<Row>) => sqlState(tx, (sp) => changes(sp, plan, fields));
      for (const fields of [
        { desired_xof: 1 },
        { creator_name: "Awa" },
        { creator_id: w.awa },
        { condition: "used" },
        { state: "open" },
      ])
        expect(await refused(fields)).toBe(REFUSED);
      expect(await refused({ state: "closed" })).toBe(CHECK);
      for (const ended of [-1, 30 * DAY]) expect(await refused({ state: "closed", ended_at: at(ended) })).toBe(CHECK);
      await changes(tx, plan, { state: "closed", ended_at: at(DAY) });
      expect(await refused({ state: "open", ended_at: null })).toBe(REFUSED);
      expect(await refused({ state: "closed", ended_at: at(2 * DAY) })).toBe(REFUSED);
      expect(await refused({ state: "removed", ended_at: at(2 * DAY) })).toBe(REFUSED);
      await changes(tx, plan, { state: "removed" });
      expect(await refused({ state: "closed" })).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.buying_plan WHERE id = ${plan}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.buying_plan CASCADE`)).not.toBe("none");
      const other = await started(tx, w);
      await changes(tx, other, { state: "removed", ended_at: at(30 * DAY) });
    });
  });

  it("reads closed from its last moment on, written or not", async () => {
    const [read] = await sql`
      SELECT app.buying_plan_state('open', ${AT}, ${AT}::timestamptz - interval '1 microsecond') AS before,
             app.buying_plan_state('open', ${AT}, ${AT}) AS at,
             app.buying_plan_state('closed', ${AT}, ${at(-1)}) AS closed,
             app.buying_plan_state('removed', ${AT}, ${at(1)}) AS removed`;
    expect(read).toEqual({ before: "open", at: "closed", closed: "closed", removed: "removed" });
  });

  it("has zones of its own city, for good, and isn't there without one", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const elsewhere = await city(tx);
      const plan = await started(tx, w);
      const [one] = w.zones;
      const refused = (run: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, run);
      // None more once it's published: its creator couldn't go there (ADR-112).
      const third = id("zon");
      await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
               VALUES (${third}, ${w.loc}, ${`Zone ${third}`}, true, ${AT}, ${AT})`;
      expect(await refused((sp) => placed(sp, plan, w, third, 2))).toBe(REFUSED);
      const draft = await planted(tx, w);
      await placed(tx, draft, w, one, 0);
      expect(await refused((sp) => placed(sp, draft, w, one, 1))).toBe(UNIQUE);
      expect(await refused((sp) => placed(sp, draft, w, third, 0))).toBe(UNIQUE);
      expect(await refused((sp) => placed(sp, draft, w, elsewhere.zones[0], 1))).toBe(FOREIGN_KEY);
      expect(await refused((sp) => placed(sp, draft, w, elsewhere.zones[0], 1, elsewhere.loc))).toBe(FOREIGN_KEY);
      expect(await refused((sp) => sp`UPDATE app.buying_plan_zone SET position = 5 WHERE zone_id = ${one}`)).toBe(
        REFUSED,
      );
      expect(await refused((sp) => sp`DELETE FROM app.buying_plan_zone WHERE zone_id = ${one}`)).toBe(REFUSED);
      const bare = async (sp: TransactionSql) => {
        await planted(sp, w);
        await settled(sp);
      };
      expect(await refused(bare)).toBe(REFUSED);
    });
  });
});

describe("who is in it (app.buying_plan_member)", () => {
  it("is its creator first, in every zone of it, whose row never moves", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const withOneOfTwo = async (sp: TransactionSql) => {
        const plan = await planted(sp, w);
        for (const [position, zone] of w.zones.entries()) await placed(sp, plan, w, zone, position);
        await joins(sp, plan, member(w.ben));
        await chooses(sp, plan, w.ben, w.zones[0]);
        await settled(sp);
      };
      expect(await sqlState(tx, withOneOfTwo)).toBe(REFUSED);
      const plan = await started(tx, w);
      const left = { left_at: at(DAY), version: 3, changed_at: at(DAY) };
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.buying_plan_member SET ${sp(left)} WHERE user_id = ${w.ben}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.buying_plan_member_zone WHERE user_id = ${w.ben}`)).toBe(
        REFUSED,
      );
      expect(plan).toMatch(/^pa_/u);
    });
  });

  it("joins while the plan is open, from its start to just before its last moment", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const plan = await started(tx, w);
      const joined = (fields: Readonly<Record<string, unknown>>) =>
        sqlState(tx, async (sp) => {
          await joins(sp, plan, fields);
          await chooses(sp, plan, w.awa, w.zones[0]);
          await settled(sp);
        });
      for (const ms of [-1, 30 * DAY]) expect(await joined(member(w.awa, ms))).toBe(REFUSED);
      expect(await joined({ ...member(w.awa), version: 1 })).not.toBe("none");
      expect(await joined({ ...member(w.awa), version: 3 })).toBe(REFUSED);
      expect(await joined({ ...member(w.awa), left_at: AT })).toBe(REFUSED);
      expect(await joined({ ...member(w.awa), changed_at: at(-1) })).toBe(CHECK);
      expect(await joined(member(w.ben))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => joins(sp, id("pa"), member(w.awa)))).toBe(REFUSED);
      const last = { user_id: w.awa, version: 2, changed_at: at(30 * DAY) };
      const until = tx`${at(30 * DAY)}::timestamptz - interval '1 microsecond'`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.buying_plan_member (buying_plan_id, user_id, joined_at, version, changed_at)
                     VALUES (${plan}, ${last.user_id}, ${until}, 2, ${last.changed_at})`,
        ),
      ).toBe("none");
      await changes(tx, plan, { state: "closed", ended_at: at(DAY) });
      expect(await joined(member(w.awa, 1_000))).toBe(REFUSED);
    });
  });

  it("is one row for good, one version up at a time, in or out, never back in time", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const plan = await started(tx, w);
      await joins(tx, plan, member(w.awa));
      await chooses(tx, plan, w.awa, w.zones[0]);
      await settled(tx);
      const set = (fields: Readonly<Record<string, unknown>>) => (sp: TransactionSql) =>
        sp`UPDATE app.buying_plan_member SET ${sp(fields)} WHERE buying_plan_id = ${plan} AND user_id = ${w.awa}`;
      const refused = (fields: Readonly<Record<string, unknown>>) => sqlState(tx, set(fields));
      const changed_at = at(DAY);
      expect(await refused({ version: 2, changed_at })).toBe(REFUSED);
      expect(await refused({ version: 4, changed_at })).toBe(REFUSED);
      expect(await refused({ version: 3, changed_at: at(-1) })).toBe(REFUSED);
      expect(await refused({ version: 3, changed_at, joined_at: at(1) })).toBe(REFUSED);
      expect(await refused({ version: 3, changed_at, left_at: at(-1) })).toBe(CHECK);
      expect(await refused({ version: 3, changed_at, user_id: await user(tx) })).toBe(REFUSED);
      expect(await refused({ version: 3, changed_at, joined_at: null })).not.toBe("none");
      await set({ version: 3, changed_at, left_at: changed_at })(tx);
      await tx`DELETE FROM app.buying_plan_member_zone WHERE user_id = ${w.awa}`;
      await settled(tx);
      // Out, they only come back, later, while the plan is open.
      const back = { version: 4, changed_at: at(2 * DAY), left_at: null };
      expect(await refused({ version: 4, changed_at: at(2 * DAY) })).toBe(REFUSED);
      expect(await refused({ ...back, joined_at: at(DAY - 1) })).toBe(REFUSED);
      expect(await refused({ ...back, joined_at: at(30 * DAY), changed_at: at(30 * DAY) })).toBe(REFUSED);
      await set({ ...back, joined_at: at(2 * DAY) })(tx);
      await chooses(tx, plan, w.awa, w.zones[1]);
      await settled(tx);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.buying_plan_member WHERE user_id = ${w.awa}`)).toBe(REFUSED);
      // Whoever is in an ended plan may still change their zones, and leave.
      await changes(tx, plan, { state: "closed", ended_at: at(3 * DAY) });
      await set({ version: 5, changed_at: at(4 * DAY) })(tx);
      await set({ version: 6, changed_at: at(5 * DAY), left_at: at(5 * DAY) })(tx);
      expect(await refused({ version: 7, changed_at: at(6 * DAY), left_at: null, joined_at: at(6 * DAY) })).toBe(
        REFUSED,
      );
    });
  });

  it("has a zone of the plan at least while in it, and none once out, whichever row moved", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const plan = await started(tx, w);
      const commits = (run: (sp: TransactionSql) => Promise<unknown>) =>
        sqlState(tx, async (sp) => {
          await run(sp);
          await settled(sp);
        });
      expect(await commits((sp) => joins(sp, plan, member(w.awa)))).toBe(REFUSED);
      await joins(tx, plan, member(w.awa));
      await chooses(tx, plan, w.awa, w.zones[0]);
      await settled(tx);
      const elsewhere = await city(tx);
      expect(await commits((sp) => chooses(sp, plan, w.awa, elsewhere.zones[0]))).toBe(FOREIGN_KEY);
      expect(await commits((sp) => chooses(sp, plan, w.awa, w.zones[0]))).toBe(UNIQUE);
      const other = w.zones[1];
      const turned = (sp: TransactionSql) =>
        sp`UPDATE app.buying_plan_member_zone SET zone_id = ${other} WHERE user_id = ${w.awa}`;
      expect(await commits(turned)).toBe(REFUSED);
      const gone = (sp: TransactionSql) => sp`DELETE FROM app.buying_plan_member_zone WHERE user_id = ${w.awa}`;
      expect(await commits(gone)).toBe(REFUSED);
      const leaves = (sp: TransactionSql) =>
        sp`UPDATE app.buying_plan_member SET version = 3, changed_at = ${at(DAY)}, left_at = ${at(DAY)}
           WHERE user_id = ${w.awa}`;
      expect(await commits(leaves)).toBe(REFUSED);
      await leaves(tx);
      await gone(tx);
      await settled(tx);
      expect(await commits((sp) => chooses(sp, plan, w.awa, other))).toBe(REFUSED);
    });
  });
});
