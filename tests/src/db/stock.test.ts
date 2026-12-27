// The stock ledger and merges hold the shapes db/migrations/0011_stock.sql and 0079_campaign_pool.sql give them,
// whatever the API sends (spec §9, §19, §26; T22, T59): a line is never negative and adds up; it starts empty and moves
// only through the movement written for its next version, by that movement's deltas; a movement is
// applied by the commit, and a line made in a transaction has moved by then; each reason has its
// shape; a plan's units are set aside once, and it gives back its own alone; the ledger and the merges are kept; a variant is merged only with its merge's record, into an
// active variant. Each test writes its own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { approvedImage, plantCampaign, plantEnd } from "../pro/campaign-rows.ts";
import { randomId } from "../random.ts";
import { variant as published } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const FOREIGN = "23503";
const REQUEST = `req_${"a".repeat(22)}`;
const KEY = "00000000-0000-4000-8000-000000000000";

const id = (prefix: string) => randomId(prefix);

async function variant(tx: TransactionSql, status = "active"): Promise<string> {
  const [cat, prd, vrt] = [id("cat"), id("prd"), id("var")];
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Riz parfumé', 'riz parfume', ${AT})`;
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Riz parfumé · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'riz parfume', ${status}, 1,
            ${AT}, ${AT})`;
  return vrt;
}

async function branch(tx: TransactionSql): Promise<string> {
  const [loc, zon, mer, brn] = [id("loc"), id("zon"), id("mer"), id("brn")];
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
  return brn;
}

interface Move {
  reason?: string;
  delta?: [number, number, number, number];
  after?: [number, number, number, number];
  version?: number;
  note?: string | null;
  source?: "branch" | "studio" | "campaign";
  merge?: string | null;
  campaign?: string | null;
  condition?: "new" | "used";
  recorder?: string;
  uncovered?: [number, number];
  key?: string | null;
  at?: string;
}

/** A movement of the line (`brn`, `vrt`), a receipt of 5 to version 1 unless `move` says otherwise. */
async function moveRow(tx: TransactionSql, brn: string, vrt: string, move: Move = {}): Promise<string> {
  const smv = id("smv");
  const [dh, df, dr, dp] = move.delta ?? [5, 5, 0, 0];
  const [ah, af, ar, ap] = move.after ?? [5, 5, 0, 0];
  const source = move.source ?? "branch";
  await tx`
    INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                reserved_delta, pooled_delta, uncovered_delta, on_hand_after, free_after,
                                reserved_after, pooled_after, uncovered_after, version_after, note, source,
                                recorder_id, grant_id, merge_id, campaign_id, idempotency_key, request_id, recorded_at)
    VALUES (${smv}, ${brn}, ${vrt}, ${move.condition ?? "new"}, ${move.reason ?? "received"}, ${dh}, ${df}, ${dr}, ${dp},
            ${move.uncovered?.[0] ?? 0}, ${ah}, ${af}, ${ar}, ${ap}, ${move.uncovered?.[1] ?? 0}, ${move.version ?? 1},
            ${move.note ?? null}, ${source}, ${move.recorder ?? "usr_x"}, ${source === "branch" ? "grt_x" : null},
            ${move.merge ?? null}, ${move.campaign ?? null}, ${move.key === undefined ? KEY : move.key}, ${REQUEST},
            ${move.at ?? AT})`;
  return smv;
}

/** Applies a movement's change to the line, as the ledger does after writing it. */
function apply(
  tx: TransactionSql,
  brn: string,
  vrt: string,
  counts: [number, number, number, number],
  version: number,
  at = AT,
) {
  const [h, f, r, p] = counts;
  return tx`UPDATE app.branch_stock SET on_hand = ${h}, free = ${f}, reserved = ${r}, pooled = ${p},
                                        version = ${version}, updated_at = ${at}
            WHERE branch_id = ${brn} AND variant_id = ${vrt} AND condition = 'new'`;
}

const newLine = (tx: TransactionSql, brn: string, vrt: string, condition = "new") =>
  tx`INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version)
     VALUES (${brn}, ${vrt}, ${condition}, 0, 0, 0, 0, 0)`;

describe("a branch's stock line", () => {
  it("starts empty at version 0, and moves only through the movement written for its next version", async () => {
    await rolledBack(sql, async (tx) => {
      const [brn, vrt] = [await branch(tx), await variant(tx)];
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled,
                                                   version)
                     VALUES (${brn}, ${vrt}, 'new', 5, 5, 0, 0, 0)`,
        ),
      ).toBe(REFUSED);
      await newLine(tx, brn, vrt);
      // No movement for version 1: refused; with one, the change it says, and no other.
      expect(await sqlState(tx, (sp) => apply(sp, brn, vrt, [5, 5, 0, 0], 1))).toBe(REFUSED);
      await moveRow(tx, brn, vrt);
      expect(await sqlState(tx, (sp) => apply(sp, brn, vrt, [6, 6, 0, 0], 1))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => apply(sp, brn, vrt, [5, 5, 0, 0], 2))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => apply(sp, brn, vrt, [5, 5, 0, 0], 1, LATER))).toBe(REFUSED);
      await apply(tx, brn, vrt, [5, 5, 0, 0], 1);
      // The same version can't be moved twice, nor a version skipped.
      expect(await sqlState(tx, (sp) => moveRow(sp, brn, vrt))).toBe(UNIQUE);
      await moveRow(tx, brn, vrt, { reason: "shelf_sale", delta: [-2, -2, 0, 0], after: [3, 3, 0, 0], version: 3 });
      expect(await sqlState(tx, (sp) => apply(sp, brn, vrt, [3, 3, 0, 0], 3))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.branch_stock WHERE branch_id = ${brn}`)).toBe(REFUSED);
    });
  });

  it("is never negative, and its on hand is always free + reserved + pooled", async () => {
    await rolledBack(sql, async (tx) => {
      const [brn, vrt] = [await branch(tx), await variant(tx)];
      await newLine(tx, brn, vrt);
      await moveRow(tx, brn, vrt);
      await apply(tx, brn, vrt, [5, 5, 0, 0], 1);
      expect(
        await sqlState(tx, (sp) =>
          moveRow(sp, brn, vrt, { reason: "shelf_sale", delta: [-6, -6, 0, 0], after: [-1, -1, 0, 0], version: 2 }),
        ),
      ).toBe(CHECK);
      // The line's own checks, under the ledger's trigger, which refuses first.
      await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      await tx`ALTER TABLE app.branch_stock DISABLE TRIGGER branch_stock_moves`;
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.branch_stock SET free = -1, on_hand = -1 WHERE branch_id = ${brn}`),
      ).toBe(CHECK);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.branch_stock SET free = 4 WHERE branch_id = ${brn}`)).toBe(CHECK);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.branch_stock SET updated_at = NULL WHERE branch_id = ${brn}`),
      ).toBe(CHECK);
      // At most 1 000 000 000 on hand, so two lines' sum never passes an integer.
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.branch_stock SET on_hand = 1000000001, free = 1000000001 WHERE branch_id = ${brn}`,
        ),
      ).toBe(CHECK);
    });
  });

  it("must have moved by the commit, and every movement must have been applied to it", async () => {
    await rolledBack(sql, async (tx) => {
      const [brn, vrt] = [await branch(tx), await variant(tx)];
      // The deferred checks, run where the commit would run them.
      const committed = (body: (sp: TransactionSql) => Promise<unknown>) =>
        sqlState(tx, async (sp) => {
          await body(sp);
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
      expect(await committed((sp) => newLine(sp, brn, vrt))).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(
        await committed(async (sp) => {
          await newLine(sp, brn, vrt);
          await moveRow(sp, brn, vrt);
        }),
      ).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(
        await committed(async (sp) => {
          await newLine(sp, brn, vrt);
          await moveRow(sp, brn, vrt);
          await apply(sp, brn, vrt, [5, 5, 0, 0], 1);
        }),
      ).toBe("none");
    });
  });
});

describe("a movement", () => {
  it("adds up, and has its reason's shape", async () => {
    await rolledBack(sql, async (tx) => {
      const [brn, vrt] = [await branch(tx), await variant(tx)];
      await newLine(tx, brn, vrt);
      const refused = async (move: Move) => sqlState(tx, (sp) => moveRow(sp, brn, vrt, move));
      expect(await refused({ delta: [5, 4, 0, 0] })).toBe(CHECK);
      expect(await refused({ after: [5, 4, 0, 0] })).toBe(CHECK);
      expect(await refused({ delta: [5, 4, 1, 0], after: [5, 4, 1, 0] })).toBe(CHECK);
      expect(await refused({ delta: [-1, -1, 0, 0] })).toBe(CHECK);
      expect(await refused({ reason: "shelf_sale" })).toBe(CHECK);
      expect(await refused({ reason: "discrepancy", delta: [-1, -1, 0, 0], after: [0, 0, 0, 0] })).toBe(CHECK);
      expect(
        await refused({ reason: "discrepancy", delta: [-1, -1, 0, 0], after: [0, 0, 0, 0], note: "Cassé", version: 9 }),
      ).toBe("none");
      expect(await refused({ reason: "count", delta: [0, 0, 0, 0], after: [0, 0, 0, 0], note: " " })).toBe(CHECK);
      expect(await refused({ reason: "count", delta: [0, 0, 0, 0], after: [0, 0, 0, 0], note: "x".repeat(301) })).toBe(
        CHECK,
      );
      // A merge's reasons are Studio's, with a merge; a branch's are a branch's, with a grant.
      expect(await refused({ reason: "merge_in" })).toBe(CHECK);
      expect(await refused({ source: "studio" })).toBe(CHECK);
      expect(await refused({ reason: "merge_in", source: "studio", merge: "vmg_nothing" })).toBe(FOREIGN);
      // A line that doesn't exist has no movement.
      expect(await sqlState(tx, async (sp) => moveRow(sp, await branch(sp), vrt))).toBe(FOREIGN);
    });
  });

  it("comes from a branch only for an active variant, but the handover of what was reserved before its archive (0075)", async () => {
    await rolledBack(sql, async (tx) => {
      const brn = await branch(tx);
      const archived = await variant(tx, "archived");
      await newLine(tx, brn, archived);
      for (const reason of ["received", "shelf_sale", "count", "discrepancy"])
        expect(await sqlState(tx, (sp) => moveRow(sp, brn, archived, { reason })), reason).toBe(REFUSED);
      // Past this rule, the ledger's own asks a handover for its reservation.
      expect(await sqlState(tx, (sp) => moveRow(sp, brn, archived, { reason: "handover" }))).toBe(CHECK);
    });
  });

  it("is kept: the ledger is append-only", async () => {
    await rolledBack(sql, async (tx) => {
      const [brn, vrt] = [await branch(tx), await variant(tx)];
      await newLine(tx, brn, vrt);
      const smv = await moveRow(tx, brn, vrt);
      await apply(tx, brn, vrt, [5, 5, 0, 0], 1);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.stock_move SET note = 'x' WHERE id = ${smv}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.stock_move WHERE id = ${smv}`)).toBe(REFUSED);
    });
    // Truncating, in a transaction of its own (one with movements waiting for the commit's checks can't);
    // with CASCADE, since 0028's exceptions name movements, as movements name their lines. The ledger's own
    // trigger refuses first, before those of the tables the cascade reaches.
    await rolledBack(sql, async (tx) => {
      const truncated = await tx
        .savepoint((sp) => sp`TRUNCATE app.stock_move CASCADE`)
        .then(
          () => "none",
          (error: unknown) => `${String((error as { code?: unknown }).code)} ${(error as Error).message}`,
        );
      expect(truncated).toBe(`${REFUSED} app.stock_move: truncate refused: the stock ledger is append-only`);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.branch_stock CASCADE`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.variant_merge CASCADE`)).toBe(REFUSED);
    });
  });
});

describe("a plan's units (0079)", () => {
  const POOL = { reason: "pool", source: "campaign", delta: [0, -3, 0, 3], after: [5, 2, 0, 3], version: 2 } as const;
  const BACK = { reason: "unpool", source: "campaign", delta: [0, 3, 0, -3], after: [5, 5, 0, 0], version: 3 } as const;

  /** A line of 5 units, 3 of them set aside for a plan its shop has cancelled since: they may go back (0081). */
  async function pooled(tx: TransactionSql): Promise<{ brn: string; vrt: string; campaign: string }> {
    const [brn, vrt, campaign, admin] = [await branch(tx), await published(tx), id("cam"), id("usr")];
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${admin}, 1, ${AT}, ${AT})`;
    const plan = { id: campaign, branchId: brn, variantId: vrt, imageId: await approvedImage(tx, admin, AT) };
    await plantCampaign(tx, { ...plan, personId: "usr_x", places: 3, at: AT });
    await plantEnd(tx, { campaignId: campaign, at: AT, by: "usr_x" });
    await newLine(tx, brn, vrt);
    await moveRow(tx, brn, vrt);
    await apply(tx, brn, vrt, [5, 5, 0, 0], 1);
    await moveRow(tx, brn, vrt, { ...mutable(POOL), campaign });
    await apply(tx, brn, vrt, [5, 2, 0, 3], 2);
    return { brn, vrt, campaign };
  }
  const mutable = (move: typeof POOL | typeof BACK): Move => ({
    ...move,
    delta: [...move.delta],
    after: [...move.after],
  });

  it("move from free stock to pooled and back, nothing on hand, recorded for their plan alone", async () => {
    await rolledBack(sql, async (tx) => {
      const [brn, vrt, campaign] = [await branch(tx), await variant(tx), id("cam")];
      await newLine(tx, brn, vrt);
      await moveRow(tx, brn, vrt);
      await apply(tx, brn, vrt, [5, 5, 0, 0], 1);
      const pool = (move: Move) => sqlState(tx, (sp) => moveRow(sp, brn, vrt, { ...mutable(POOL), campaign, ...move }));
      // From on hand, in the wrong direction, more than is free, by none.
      expect(await pool({ delta: [3, 0, 0, 3], after: [8, 5, 0, 3] })).toBe(CHECK);
      expect(await pool({ delta: [0, 3, 0, -3], after: [5, 8, 0, -3] })).toBe(CHECK);
      expect(await pool({ delta: [0, -6, 0, 6], after: [5, -1, 0, 6] })).toBe(CHECK);
      expect(await pool({ delta: [0, 0, 0, 0], after: [5, 5, 0, 0] })).toBe(CHECK);
      // Units the branch doesn't have promised with the rest, or lost on the way.
      expect(await pool({ delta: [0, -5, 0, 6], after: [5, 0, 0, 6], uncovered: [1, 1] })).toBe(CHECK);
      expect(await pool({ delta: [-2, -5, 0, 5], after: [3, 0, 0, 5], uncovered: [2, 2] })).toBe(CHECK);
      // From what's reserved, or into it.
      expect(await pool({ delta: [0, -3, 3, 0], after: [5, 2, 3, 0] })).toBe(CHECK);
      expect(await pool({ delta: [0, -5, 2, 3], after: [5, 0, 2, 3] })).toBe(CHECK);
      // Of no plan, by a branch's own hand, without the command's key.
      expect(await pool({ campaign: null })).toBe(CHECK);
      expect(await pool({ source: "branch" })).toBe(CHECK);
      expect(await pool({ key: null })).toBe(CHECK);
      // Another reason moving pooled units, or naming a plan.
      expect(await pool({ reason: "shelf_sale", source: "branch", campaign: null })).toBe(CHECK);
      expect(await pool({ reason: "count", source: "branch", campaign: null })).toBe(CHECK);
      expect(await pool({ reason: "received", source: "branch", delta: [1, 1, 0, 0], after: [6, 6, 0, 0] })).toBe(
        CHECK,
      );
      expect(await pool({})).toBe("none");
    });
  });

  it("are set aside once, of an active product", async () => {
    await rolledBack(sql, async (tx) => {
      const { brn, vrt, campaign } = await pooled(tx);
      const again: Move = { ...mutable(POOL), delta: [0, -1, 0, 1], after: [5, 1, 0, 4], version: 3 };
      expect(await sqlState(tx, (sp) => moveRow(sp, brn, vrt, { ...again, campaign }))).toBe(UNIQUE);
      // Nor does setting units aside give any back.
      const backwards: Move = { ...again, delta: [0, 1, 0, -1], after: [5, 3, 0, 2], campaign: id("cam") };
      expect(await sqlState(tx, (sp) => moveRow(sp, brn, vrt, backwards))).toBe(CHECK);
      await tx`UPDATE app.variant SET status = 'archived', version = 2 WHERE id = ${vrt}`;
      expect(await sqlState(tx, (sp) => moveRow(sp, brn, vrt, { ...again, campaign: id("cam") }))).toBe(REFUSED);
      // Those already set aside go back whatever became of the product.
      expect(await sqlState(tx, (sp) => moveRow(sp, brn, vrt, { ...mutable(BACK), campaign, key: null }))).toBe("none");
    });
  });

  it("go back from their own plan, on their own line, all it holds at once", async () => {
    await rolledBack(sql, async (tx) => {
      const { brn, vrt, campaign } = await pooled(tx);
      const back = (move: Move, to = brn, of = vrt) =>
        sqlState(tx, (sp) => moveRow(sp, to, of, { ...mutable(BACK), campaign, key: null, ...move }));
      expect(await back({ campaign: id("cam") })).toBe(REFUSED);
      expect(await back({ recorder: "usr_y" })).toBe(REFUSED);
      // On another branch's line of the product, another product's here, or its line of used ones.
      const [elsewhere, other] = [await branch(tx), await variant(tx)];
      await newLine(tx, elsewhere, vrt);
      await newLine(tx, brn, other);
      await newLine(tx, brn, vrt, "used");
      expect(await back({}, elsewhere)).toBe(REFUSED);
      expect(await back({}, brn, other)).toBe(REFUSED);
      expect(await back({ condition: "used" })).toBe(REFUSED);
      // To reserved units instead of free ones: `allot` will do that, for a buyer.
      expect(await back({ delta: [0, 0, 3, -3], after: [5, 2, 3, 0] })).toBe(CHECK);
      // More than it holds, a part of it, or one more set aside.
      expect(await back({ delta: [0, 4, 0, -4], after: [5, 6, 0, -1] })).toBe(REFUSED);
      expect(await back({ delta: [0, 2, 0, -2], after: [5, 4, 0, 1] })).toBe(REFUSED);
      expect(await back({ delta: [0, -1, 0, 1], after: [5, 1, 0, 4] })).toBe(REFUSED);
      expect(await back({ delta: [-3, 0, 0, -3], after: [2, 2, 0, 0] })).toBe(CHECK);
      // Uncovering a unit, or freeing units while one is uncovered.
      expect(await back({ delta: [0, 4, 0, -3], after: [5, 6, 0, 0], uncovered: [1, 1] })).toBe(CHECK);
      expect(await back({ delta: [0, 2, 0, -3], after: [1, 2, 0, 0], uncovered: [-1, 1] })).toBe(CHECK);
      // All three, once.
      await moveRow(tx, brn, vrt, { ...mutable(BACK), campaign, key: null });
      await apply(tx, brn, vrt, [5, 5, 0, 0], 3);
      expect(await back({ version: 4 })).toBe(REFUSED);
    });
  });
});

describe("a merge", () => {
  async function preview(tx: TransactionSql, source: string, target: string): Promise<string> {
    const vmp = id("vmp");
    await tx`
      INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                             target_version, branches, stock_lines, units, lines, created_at,
                                             expires_at)
      VALUES (${vmp}, 'usr_x', ${source}, ${target}, 1, 1, 0, 0, 0, '[]'::jsonb, ${AT}, ${LATER})`;
    return vmp;
  }

  async function merge(tx: TransactionSql, source: string, target: string, movements = 0): Promise<string> {
    const vmg = id("vmg");
    await tx`
      INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                     movements, merged_at)
      VALUES (${vmg}, ${await preview(tx, source, target)}, ${source}, ${target}, 'Doublon', 'usr_x', ${movements},
              ${AT})`;
    return vmg;
  }

  const merged = (tx: TransactionSql, source: string, target: string) =>
    tx`UPDATE app.variant SET status = 'merged', merged_into = ${target}, version = 2 WHERE id = ${source}`;

  it("marks a variant merged only with its record, into an active variant", async () => {
    await rolledBack(sql, async (tx) => {
      const [source, target] = [await variant(tx), await variant(tx)];
      expect(await sqlState(tx, (sp) => merged(sp, source, target))).toBe(REFUSED);
      const archived = await variant(tx, "archived");
      await merge(tx, source, archived);
      expect(await sqlState(tx, (sp) => merged(sp, source, archived))).toBe(REFUSED);
      const other = await variant(tx);
      await merge(tx, other, target);
      expect(await sqlState(tx, (sp) => merged(sp, other, target))).toBe("none");
      // No branch moves its units any more, a handover included: a merge leaves none reserved on it (T22; 0075).
      const brn = await branch(tx);
      await newLine(tx, brn, other);
      for (const reason of ["received", "handover"])
        expect(await sqlState(tx, (sp) => moveRow(sp, brn, other, { reason })), reason).toBe(REFUSED);
      // Once merged, a variant can't be merged again, nor its merge changed.
      expect(await sqlState(tx, (sp) => merge(sp, other, source))).toBe(UNIQUE);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.variant_merge SET reason = 'x' WHERE source_variant_id = ${other}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.variant_merge WHERE source_variant_id = ${other}`)).toBe(
        REFUSED,
      );
      // A preview never changes: a merge reads it before its locks.
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.variant_merge_preview SET units = 9 WHERE source_variant_id = ${other}`,
        ),
      ).toBe(REFUSED);
    });
  });

  it("must have moved each branch's units from its duplicate to its target, once, by the commit", async () => {
    await rolledBack(sql, async (tx) => {
      interface Ids {
        brn: string;
        source: string;
        target: string;
        other: string;
        vmg: string;
      }
      /** A merge of a duplicate holding 5 units at a branch, its movements written by `moves`, then the commit's checks. */
      const merging = (stated: number, moves: (sp: TransactionSql, ids: Ids) => Promise<void>) =>
        sqlState(tx, async (sp) => {
          const [brn, source, target, other] = [
            await branch(sp),
            await variant(sp),
            await variant(sp),
            await variant(sp),
          ];
          await newLine(sp, brn, source);
          await moveRow(sp, brn, source);
          await apply(sp, brn, source, [5, 5, 0, 0], 1);
          await moves(sp, { brn, source, target, other, vmg: await merge(sp, source, target, stated) });
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
      const out = async (sp: TransactionSql, ids: Ids) => {
        const studio = { source: "studio" as const, merge: ids.vmg, version: 2 };
        await moveRow(sp, ids.brn, ids.source, {
          ...studio,
          reason: "merge_out",
          delta: [-5, -5, 0, 0],
          after: [0, 0, 0, 0],
        });
        await apply(sp, ids.brn, ids.source, [0, 0, 0, 0], 2);
      };
      const into = async (sp: TransactionSql, ids: Ids, variantId: string, units: number) => {
        await newLine(sp, ids.brn, variantId);
        const counts: [number, number, number, number] = [units, units, 0, 0];
        await moveRow(sp, ids.brn, variantId, {
          source: "studio",
          merge: ids.vmg,
          version: 1,
          reason: "merge_in",
          delta: counts,
          after: counts,
        });
        await apply(sp, ids.brn, variantId, counts, 1);
      };
      const reset = () => tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(
        await merging(2, async (sp, ids) => {
          await out(sp, ids);
          await into(sp, ids, ids.target, 5);
        }),
      ).toBe("none");
      await reset();
      // Into a variant that isn't the merge's target.
      expect(
        await merging(2, async (sp, ids) => {
          await out(sp, ids);
          await into(sp, ids, ids.other, 5);
        }),
      ).toBe(REFUSED);
      await reset();
      // Fewer units in than out: a unit lost.
      expect(
        await merging(2, async (sp, ids) => {
          await out(sp, ids);
          await into(sp, ids, ids.target, 4);
        }),
      ).toBe(REFUSED);
      await reset();
      // A merge_in alone: units from nothing.
      expect(await merging(2, (sp, ids) => into(sp, ids, ids.target, 5))).toBe(REFUSED);
      await reset();
      // Not as many movements as the merge says.
      expect(
        await merging(4, async (sp, ids) => {
          await out(sp, ids);
          await into(sp, ids, ids.target, 5);
        }),
      ).toBe(REFUSED);
    });
  });

  it("empties the duplicate's line with merge_out and adds to the target's with merge_in", async () => {
    await rolledBack(sql, async (tx) => {
      const [brn, source, target] = [await branch(tx), await variant(tx), await variant(tx)];
      await newLine(tx, brn, source);
      await moveRow(tx, brn, source);
      await apply(tx, brn, source, [5, 5, 0, 0], 1);
      const vmg = await merge(tx, source, target, 2);
      const studio = { source: "studio" as const, merge: vmg, version: 2 };
      expect(
        await sqlState(tx, (sp) =>
          moveRow(sp, brn, source, { ...studio, reason: "merge_out", delta: [-4, -4, 0, 0], after: [1, 1, 0, 0] }),
        ),
      ).toBe(CHECK);
      await moveRow(tx, brn, source, { ...studio, reason: "merge_out", delta: [-5, -5, 0, 0], after: [0, 0, 0, 0] });
      await apply(tx, brn, source, [0, 0, 0, 0], 2);
      await newLine(tx, brn, target);
      expect(
        await sqlState(tx, (sp) =>
          moveRow(sp, brn, target, {
            ...studio,
            version: 1,
            reason: "merge_in",
            delta: [-5, -5, 0, 0],
            after: [0, 0, 0, 0],
          }),
        ),
      ).toBe(CHECK);
      await moveRow(tx, brn, target, { ...studio, version: 1, reason: "merge_in" });
      await apply(tx, brn, target, [5, 5, 0, 0], 1);
      await merged(tx, source, target);
      // And the commit's checks pass: every line moved, every movement applied, the merge balanced.
      await tx`SET CONSTRAINTS ALL IMMEDIATE`;
    });
  });
});
