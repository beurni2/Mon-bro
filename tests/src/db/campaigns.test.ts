// A Plan d'offre holds the shape db/migrations/0080_campaign.sql gives it, whatever the API sends (spec §10, §12, §13;
// T22, T31, T32, T44, T59, T65, T71, T72): a price for each number of buyers, lower as more come; one way to pay; dates
// in their order, nothing collected before the last payments are checked; what its branch sells, with an approved
// photo; one unit set aside for each place, by the commit that publishes it; and nothing changes it afterwards. It ends
// once, as 0081_campaign_end.sql has it: decided from its close on, or cancelled, and only then are its units given back.
// Each test writes its own rows, with random ids, in a transaction that is rolled back.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { approvedImage, plantCampaign, plantEnd } from "../pro/campaign-rows.ts";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const FOREIGN = "23503";
const REFUSED = "23000";
const TAKEN = "none";
const PLACES = 4;
const DAY = 86_400_000;
const day = (ahead: number, ms = 0) => new Date(Date.parse(AT) + ahead * DAY + ms).toISOString();

/** A shop's branch and a published product it has six units of, with an approved photo. */
interface Stand {
  readonly brn: string;
  readonly vrt: string;
  readonly imageId: string;
}

async function stand(tx: TransactionSql): Promise<Stand> {
  const [{ id: brn }, vrt] = [await branch(tx), await variant(tx)];
  const admin = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${admin}, 1, ${AT}, ${AT})`;
  const imageId = await approvedImage(tx, admin, AT);
  await tx`INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version)
           VALUES (${brn}, ${vrt}, 'new', 0, 0, 0, 0, 0)`;
  await moved(tx, { brn, vrt }, { reason: "received", delta: [6, 6, 0], after: [6, 6, 0], version: 1 });
  return { brn, vrt, imageId };
}

/** One movement of the line (on hand, free, pooled), and the line after it: the shop's, or `campaign`'s, by `by`. */
async function moved(
  tx: TransactionSql,
  { brn, vrt }: Pick<Stand, "brn" | "vrt">,
  move: {
    readonly reason: string;
    readonly delta: readonly [number, number, number];
    readonly after: readonly [number, number, number];
    readonly version: number;
    readonly campaign?: string;
    readonly by?: string;
  },
): Promise<void> {
  const [[dh, df, dp], [ah, af, ap]] = [move.delta, move.after];
  const { campaign = null, by = "usr_awa" } = move;
  const note = move.reason === "discrepancy" ? "Pales cassées" : null;
  await tx`
    INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta, reserved_delta,
                                pooled_delta, on_hand_after, free_after, reserved_after, pooled_after, version_after,
                                source, recorder_id, grant_id, campaign_id, note, idempotency_key, request_id,
                                recorded_at)
    VALUES (${id("smv")}, ${brn}, ${vrt}, 'new', ${move.reason}, ${dh}, ${df}, 0, ${dp}, ${ah}, ${af}, 0, ${ap},
            ${move.version}, ${campaign === null ? "branch" : "campaign"}, ${by}, ${campaign === null ? "grt_x" : null},
            ${campaign}, ${note}, ${randomUUID()}, ${`req_${"c".repeat(22)}`}, ${AT})`;
  await tx`UPDATE app.branch_stock SET on_hand = ${ah}, free = ${af}, pooled = ${ap}, version = ${move.version},
                                       updated_at = ${AT}
           WHERE branch_id = ${brn} AND variant_id = ${vrt}`;
}

/** `units` set aside for the plan `campaign`, by `by`. */
const setAside = (tx: TransactionSql, at: Stand, campaign: string, units = PLACES, by = "usr_awa") =>
  moved(tx, at, {
    reason: "pool",
    delta: [0, -units, units],
    after: [6, 6 - units, units],
    version: 2,
    campaign,
    by,
  });

/** The plan's row as planted, but for `change`. */
const published = (tx: TransactionSql, at: Stand, change: Readonly<Record<string, unknown>> = {}, plan = id("pl")) =>
  plantCampaign(tx, {
    ...{ id: plan, branchId: at.brn, variantId: at.vrt, imageId: at.imageId, personId: "usr_awa" },
    ...{ places: PLACES, at: AT, change },
  });

/** What the database answers to a plan with each change, on one stand. */
async function answers(
  rows: readonly (readonly [string, (at: Stand) => Readonly<Record<string, unknown>>])[],
): Promise<Record<string, string>> {
  return rolledBack(sql, async (tx) => {
    const at = await stand(tx);
    await published(tx, at);
    const said: Record<string, string> = {};
    for (const [name, change] of rows) said[name] = await sqlState(tx, (sp) => published(sp, at, change(at)));
    return said;
  });
}
const every = (rows: readonly (readonly [string, unknown])[], code: string) =>
  Object.fromEntries(rows.map(([name]) => [name, code]));

const tiers = (...rows: readonly (readonly [number, number])[]) =>
  sql.json(rows.map(([threshold, price]) => ({ threshold, price })));

describe("a plan's prices (T31)", () => {
  it("start from one buyer, then each asks for more of them and is lower, none past the places", async () => {
    const wrong = [
      ["one price alone", tiers([1, 15_000])],
      ["a first price from two buyers", tiers([2, 15_000], [3, 12_000])],
      ["two prices from as many buyers", tiers([1, 15_000], [3, 13_000], [3, 12_000])],
      ["a price from fewer buyers than the one before", tiers([1, 15_000], [3, 13_000], [2, 12_000])],
      ["the same price twice", tiers([1, 15_000], [2, 15_000])],
      ["a price that goes up", tiers([1, 15_000], [2, 16_000])],
      ["a price past the places", tiers([1, 15_000], [PLACES + 1, 12_000])],
      ["a price of nothing", tiers([1, 15_000], [2, 0])],
      ["eleven prices", tiers(...Array.from({ length: 11 }, (_, n) => [n + 1, 15_000 - n] as const))],
      [
        "a price in quotes",
        sql.json([
          { threshold: 1, price: "15000" },
          { threshold: 2, price: 12_000 },
        ]),
      ],
      [
        "buyers in quotes",
        sql.json([
          { threshold: "1", price: 15_000 },
          { threshold: 2, price: 12_000 },
        ]),
      ],
      ["a price without its buyers", sql.json([{ threshold: 1, price: 15_000 }, { price: 12_000 }])],
      [
        "a word more in a price",
        sql.json([
          { threshold: 1, price: 15_000 },
          { threshold: 2, price: 12_000, off: 5 },
        ]),
      ],
      ["no price", sql.json([])],
      ["prices that aren't a list", sql.json({ threshold: 1, price: 15_000 })],
    ] as const;
    // The places leave room for eleven, so only their number is wrong.
    const said = await answers(
      wrong.map(([name, value]) => [
        name,
        () => ({ tiers: value, ...(name === "eleven prices" ? { places: 11 } : {}) }),
      ]),
    );
    expect(said).toEqual(every(wrong, CHECK));
  });

  it("are paid one way: a deposit no greater than the lowest, or the whole of the highest (T32)", async () => {
    const wrong = [
      ["a deposit past the lowest price", { upfront_xof: 12_001 }],
      ["no deposit", { upfront_xof: 0 }],
      ["the full price, but the lowest", { upfront: "full", upfront_xof: 12_000 }],
      ["another way to pay", { upfront: "credit" }],
    ] as const;
    expect(await answers(wrong.map(([name, change]) => [name, () => change]))).toEqual(every(wrong, CHECK));
    const right = [
      ["the lowest price as the deposit", { upfront_xof: 12_000 }],
      ["the full price", { upfront: "full", upfront_xof: 15_000 }],
    ] as const;
    expect(await answers(right.map(([name, change]) => [name, () => change]))).toEqual(every(right, TAKEN));
  });
});

describe("a plan's numbers and dates", () => {
  it("has two places or more, a minimum among them, a guarantee of at most five years", async () => {
    const wrong = [
      ["one place", { places: 1, minimum: 1 }],
      ["a minimum of none", { minimum: 0 }],
      ["a minimum past the places", { minimum: PLACES + 1 }],
      ["a guarantee of less than nothing", { warranty_months: -1 }],
      ["a guarantee of 61 months", { warranty_months: 61 }],
      ["a condition of its own", { condition: "refurbished" }],
      ["no address", { pickup_address: " " }],
      ["a hash that isn't one", { terms_hash: "D".repeat(64) }],
    ] as const;
    const said = await answers(wrong.map(([name, change]) => [name, () => change]));
    // What it sells is looked at first, so a condition nobody sells is refused as a product that isn't sold.
    expect(said).toEqual({ ...every(wrong, CHECK), "a condition of its own": REFUSED });
  });

  it("opens once published, closes, and is collected after its last payments are checked (T1; spec §12)", async () => {
    const wrong = [
      ["opened before it was published", { opens_at: day(0, -1) }],
      ["closed as it opens", { closes_at: AT, cancel_before: AT }],
      ["changed minds past its close", { cancel_before: day(5, 1) }],
      ["changed minds before it opens", { opens_at: day(1), cancel_before: day(1, -1) }],
      ["collected before the ten minutes after its close", { pickup_from: day(5, 599_999) }],
      ["collected for no time at all", { pickup_from: day(7), pickup_until: day(7) }],
    ] as const;
    expect(await answers(wrong.map(([name, change]) => [name, () => change]))).toEqual(every(wrong, CHECK));
    const right = [
      ["collected from those ten minutes on", { pickup_from: day(5, 600_000) }],
      ["changed minds until it closes", { cancel_before: day(5) }],
      ["opened later", { opens_at: day(1) }],
    ] as const;
    expect(await answers(right.map(([name, change]) => [name, () => change]))).toEqual(every(right, TAKEN));
  });
});

describe("what a plan sells (T64, T65, T71)", () => {
  it("is what its branch sells, by a published version, with an approved photo", async () => {
    await rolledBack(sql, async (tx) => {
      const [at, rival] = [await stand(tx), await stand(tx)];
      await published(tx, at);
      await published(tx, rival);
      const [theirs] = await tx<{ id: string }[]>`SELECT id FROM app.branch_product WHERE branch_id = ${rival.brn}`;
      const refused = (change: Readonly<Record<string, unknown>>) => sqlState(tx, (sp) => published(sp, at, change));
      expect(await refused({ registration_id: theirs?.id })).toBe(REFUSED);
      expect(await refused({ variant_id: rival.vrt })).toBe(REFUSED);
      expect(await refused({ condition: "used" })).toBe(REFUSED);
      expect(await refused({ catalog_version: 2 })).toBe(REFUSED);
      expect(await refused({ image_id: id("img") })).toBe(REFUSED);
      const [{ merchant_id: other } = { merchant_id: "" }] = await tx<{ merchant_id: string }[]>`
        SELECT merchant_id FROM app.branch WHERE id = ${rival.brn}`;
      expect(await refused({ merchant_id: other })).toBe(FOREIGN);
      // A photo taken down, then a product the branch no longer sells.
      const again = async (change: (sp: TransactionSql) => Promise<unknown>) =>
        sqlState(tx, async (sp) => {
          await change(sp);
          await published(sp, at);
        });
      expect(
        await again(
          (sp) => sp`
            UPDATE app.catalog_image SET decision = 'revoked', reason = 'Droits retirés', version = version + 1
            WHERE id = ${at.imageId}`,
        ),
      ).toBe(REFUSED);
      expect(
        await again(
          (sp) => sp`
            UPDATE app.branch_product SET state = 'paused', version = version + 1 WHERE branch_id = ${at.brn}`,
        ),
      ).toBe(REFUSED);
      // The next version, still a draft; then published, for used pieces alone; then for new ones again.
      const version = (number: number, conditions: readonly string[]) => tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, generic, pack_count, attributes, required_attribute_keys, conditions,
                                         aliases, placeholder, saved_at, saved_by)
        SELECT entry_id, kind, category_id, ${number}, 'draft', ready_for_review, schema_version, title, generic,
               pack_count, attributes, required_attribute_keys, ${[...conditions]}::text[], aliases, placeholder, ${AT},
               'usr_admin'
        FROM app.catalog_version WHERE entry_id = ${at.vrt} AND number = 1`;
      const publishes = () => tx`
        UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
        WHERE entry_id = ${at.vrt} AND state = 'draft'`;
      await version(2, ["used"]);
      expect(await refused({ catalog_version: 2 })).toBe(REFUSED);
      await publishes();
      expect(await refused({ catalog_version: 2 })).toBe(REFUSED);
      await version(3, ["new", "used"]);
      await publishes();
      expect(await refused({ catalog_version: 3 })).toBe(TAKEN);
    });
  });
});

describe("a plan and its units (A09, T22)", () => {
  /** What the commit would answer: the deferred checks, run now. */
  const commits = (tx: TransactionSql, write: (sp: TransactionSql) => Promise<unknown>) =>
    sqlState(tx, async (sp) => {
      await write(sp);
      await sp`SET CONSTRAINTS ALL IMMEDIATE`;
      await sp`SET CONSTRAINTS ALL DEFERRED`;
    });

  it("come together: one set aside for each place, on its line, by who published it", async () => {
    await rolledBack(sql, async (tx) => {
      const at = await stand(tx);
      const both = (units: number, by?: string) =>
        commits(tx, async (sp) => {
          const plan = id("pl");
          await published(sp, at, {}, plan);
          await setAside(sp, at, plan, units, by);
        });
      expect(await commits(tx, (sp) => published(sp, at))).toBe(REFUSED);
      expect(await both(PLACES - 1)).toBe(REFUSED);
      expect(await both(PLACES, "usr_moussa")).toBe(REFUSED);
      // Units of a plan that isn't there.
      expect(await commits(tx, (sp) => setAside(sp, at, id("pl")))).toBe(FOREIGN);
      expect(await both(PLACES)).toBe(TAKEN);
    });
  });
});

describe("the units of a product archived meanwhile (0011, FQ78)", () => {
  it("are counted and said lost while a plan holds some, and never moved otherwise", async () => {
    await rolledBack(sql, async (tx) => {
      const [at, bare, plan] = [await stand(tx), await stand(tx), id("pl")];
      await published(tx, at, {}, plan);
      await setAside(tx, at, plan);
      await tx`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id IN (${at.vrt}, ${bare.vrt})`;
      const [lost, gained] = [
        { reason: "discrepancy", delta: [-1, -1, 0] as const },
        { reason: "received", delta: [1, 1, 0] as const },
      ];
      const beside = { after: [5, 1, 4] as const, version: 3 };
      expect(await sqlState(tx, (sp) => moved(sp, at, { ...gained, after: [7, 3, 4], version: 3 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => moved(sp, bare, { ...lost, after: [5, 5, 0], version: 2 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => moved(sp, at, { ...lost, ...beside }))).toBe(TAKEN);
    });
  });
});

describe("a published plan (T72)", () => {
  it("is never changed nor removed, and has one row alone", async () => {
    await rolledBack(sql, async (tx) => {
      const [at, plan] = [await stand(tx), id("pl")];
      await published(tx, at, {}, plan);
      await setAside(tx, at, plan);
      await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      expect(await sqlState(tx, (sp) => sp`UPDATE app.campaign SET minimum = 2 WHERE id = ${plan}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.campaign SET closes_at = closes_at WHERE id = ${plan}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.campaign WHERE id = ${plan}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.campaign CASCADE`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => published(sp, at, {}, plan))).toBe("23505");
    });
  });

  it("takes made-up money only beside the simulated partner (T44)", async () => {
    await rolledBack(sql, async (tx) => {
      const at = await stand(tx);
      const madeUp = () => sqlState(tx, (sp) => published(sp, at, { simulated: true }));
      await dropBooks(tx);
      expect(await madeUp()).toBe(REFUSED);
      await newBooks(tx);
      expect(await madeUp()).toBe(TAKEN);
    });
  });
});

describe("a plan's end (0081; T22, T36)", () => {
  it("is decided from its close on, by too few buyers, or cancelled by someone of its shop", async () => {
    await rolledBack(sql, async (tx) => {
      const [at, campaignId] = [await stand(tx), id("pl")];
      await published(tx, at, { minimum: 2 }, campaignId);
      const ends = (end: Partial<Parameters<typeof plantEnd>[1]>) =>
        sqlState(tx, (sp) => plantEnd(sp, { campaignId, at: day(5), ...end }));
      const by = "usr_awa";
      expect(await ends({ at: day(5, -1) })).toBe(REFUSED);
      expect(await ends({ at: day(0, -1), by })).toBe(REFUSED);
      expect(await ends({ campaignId: id("pl") })).toBe(REFUSED);
      // Enough of them; and none is counted yet, since nobody could take a place.
      expect(await ends({ change: { confirmed: 2 } })).toBe(REFUSED);
      expect(await ends({ change: { confirmed: 1 } })).toBe(CHECK);
      expect(await ends({ change: { outcome: "successful" } })).toBe(CHECK);
      expect(await ends({ change: { cancelled_by: by } })).toBe(CHECK);
      expect(await ends({ by, change: { cancelled_by: null } })).toBe(CHECK);
      expect(await ends({ change: { rules: 0 } })).toBe(CHECK);
      expect(await ends({})).toBe(TAKEN);
      const other = id("pl");
      await published(tx, at, {}, other);
      expect(await ends({ campaignId: other, at: day(0), by })).toBe(TAKEN);
    });
  });

  it("is written once, and never changed nor removed", async () => {
    await rolledBack(sql, async (tx) => {
      const [at, campaignId] = [await stand(tx), id("pl")];
      await published(tx, at, {}, campaignId);
      await plantEnd(tx, { campaignId, at: day(5) });
      expect(await sqlState(tx, (sp) => plantEnd(sp, { campaignId, at: day(6), by: "usr_awa" }))).toBe("23505");
      expect(await sqlState(tx, (sp) => sp`UPDATE app.campaign_end SET ended_at = ${day(6)}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.campaign_end`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.campaign_end`)).toBe(REFUSED);
    });
  });

  it("comes before its units go back", async () => {
    await rolledBack(sql, async (tx) => {
      const [at, campaign] = [await stand(tx), id("pl")];
      await published(tx, at, {}, campaign);
      await setAside(tx, at, campaign);
      const back = { reason: "unpool", delta: [0, 4, -4], after: [6, 6, 0], version: 3, campaign } as const;
      expect(await sqlState(tx, (sp) => moved(sp, at, back))).toBe(REFUSED);
      await plantEnd(tx, { campaignId: campaign, at: AT, by: "usr_awa" });
      expect(await sqlState(tx, (sp) => moved(sp, at, back))).toBe(TAKEN);
    });
  });
});
