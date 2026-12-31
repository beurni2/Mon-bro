// A branch's registrations and its stock lines by condition hold the shapes
// db/migrations/0018_branch_products.sql gives them, whatever the API sends (cat §5, §11; ADR-052,
// ADR-053; FQ53, FQ78; T22, T59, T65): a registration is made active at version 1, only of a published
// variant, not archived, in a condition its latest published version allows; one per branch, variant
// and condition that isn't removed; its branch and condition never change, its version rises by one,
// removed is final; a variant no longer active leaves only removal; only a merge moves it, to its
// target; nothing is deleted. Lines and movements name their condition (every Stage 1 row became new,
// and since 0019 a condition is always named), a branch holding a variant new and used, each its own
// line, a movement applied only to its own condition's line, a merge balanced per branch and condition. Each
// test writes its own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const LATEST = "2026-12-02T10:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";
const NOT_NULL = "23502";
const REQUEST = `req_${"d".repeat(22)}`;
const KEY = "00000000-0000-4000-8000-000000000000";

const id = (prefix: string) => randomId(prefix);

/** A category with a published schema, and a Stage 1 product in it; their ids. */
async function product(tx: TransactionSql): Promise<{ category: string; product: string }> {
  const [cat, prd] = [id("cat"), id("prd")];
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                            published_at, published_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin', NULL, NULL)`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat} AND number = 1`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Smart TV', ${`smart tv ${prd.slice(-6).toLowerCase()}`}, ${AT})`;
  return { category: cat, product: prd };
}

/**
 * A Stage 1 variant of `prd`, carried into the catalog as a published variant allowing new goods
 * (`app.adopt_catalog_variant`); with `used`, a second published version allows used goods too.
 */
async function variant(tx: TransactionSql, prd: string, options: { used?: boolean } = {}): Promise<string> {
  const vrt = id("var");
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Smart TV · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'smart tv', 'active', 1, ${AT},
            ${AT})`;
  await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
  if (options.used === true) {
    await tx`
      INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                       title, brand, grade, generic, pack_count, pack_container, size_value,
                                       size_unit, attributes, conditions, aliases, placeholder, saved_at, saved_by)
      SELECT entry_id, kind, category_id, 2, 'draft', false, schema_version, title, brand, grade, generic,
             pack_count, pack_container, size_value, size_unit, attributes, ARRAY['new', 'used'], aliases,
             placeholder, ${AT}, 'usr_admin'
      FROM app.catalog_version WHERE entry_id = ${vrt} AND number = 1`;
    await tx`UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
             WHERE entry_id = ${vrt} AND number = 2`;
  }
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

interface Registration {
  condition?: string;
  state?: string;
  availability?: string;
  version?: number;
  confirmed?: string;
  updated?: string;
}

/** A registration of `vrt` at `brn`, new, active and unknown at version 1 unless `fields` say otherwise. */
async function register(sp: TransactionSql, brn: string, vrt: string, fields: Registration = {}): Promise<string> {
  const bpr = id("bpr");
  await sp`
    INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                    registered_at, updated_at, version)
    VALUES (${bpr}, ${brn}, ${vrt}, ${fields.condition ?? "new"}, ${fields.state ?? "active"},
            ${fields.availability ?? "unknown"}, ${fields.confirmed ?? AT}, ${AT}, ${fields.updated ?? AT},
            ${fields.version ?? 1})`;
  return bpr;
}

/** Changes a registration as the API does: the next version, a later time, with `set`'s fields. */
function change(
  sp: TransactionSql,
  bpr: string,
  set: { state?: string; availability?: string; confirmed?: string; variant?: string; version?: number },
  at = LATER,
) {
  return sp`
    UPDATE app.branch_product
    SET state = COALESCE(${set.state ?? null}, state), availability = COALESCE(${set.availability ?? null}, availability),
        confirmed_at = COALESCE(${set.confirmed ?? null}::timestamptz, confirmed_at),
        variant_id = COALESCE(${set.variant ?? null}, variant_id),
        version = COALESCE(${set.version ?? null}, version + 1), updated_at = ${at}
    WHERE id = ${bpr}`;
}

const stateOf = async (tx: TransactionSql, bpr: string) => {
  const [row] = await tx<{ state: string; availability: string; variant_id: string; version: number }[]>`
    SELECT state, availability, variant_id, version FROM app.branch_product WHERE id = ${bpr}`;
  return row;
};

describe("a branch's registration (app.branch_product)", () => {
  it("says when it was first there, since when it's out, and when it was back after six hours (0111; ADR-099)", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const [brn, vrt] = [await branch(tx), await variant(tx, prd, { used: true })];
      const minutes = (after: number) => new Date(Date.parse(AT) + after * 60_000).toISOString();
      const times = async (bpr: string) => {
        const [row] = await tx<{ there: Date | null; out: Date | null; back: Date | null }[]>`
          SELECT available_at AS there, out_since AS out, back_at AS back FROM app.branch_product WHERE id = ${bpr}`;
        return [row?.there, row?.out, row?.back].map((time) => time?.toISOString() ?? null);
      };
      // Never said to be there, « à confirmer » then out, it was never out: its first « disponible » is no return.
      const bpr = await register(tx, brn, vrt);
      await change(tx, bpr, { availability: "unavailable" }, minutes(10));
      expect(await times(bpr)).toEqual([null, null, null]);
      await change(tx, bpr, { availability: "available" }, minutes(400));
      const first = minutes(400);
      expect(await times(bpr)).toEqual([first, null, null]);
      // Out for a minute less than six hours: no return either.
      await change(tx, bpr, { availability: "unavailable" }, minutes(500));
      expect(await times(bpr)).toEqual([first, minutes(500), null]);
      await change(tx, bpr, { availability: "available" }, minutes(859));
      expect(await times(bpr)).toEqual([first, null, null]);
      // Six hours, with « à confirmer » and another « indisponible » in between: out all along, then back.
      await change(tx, bpr, { availability: "unavailable" }, minutes(1000));
      await change(tx, bpr, { availability: "unknown" }, minutes(1100));
      await change(tx, bpr, { state: "paused" }, minutes(1150));
      await change(tx, bpr, { availability: "unavailable", state: "active" }, minutes(1200));
      expect(await times(bpr)).toEqual([first, minutes(1000), null]);
      await change(tx, bpr, { availability: "available" }, minutes(1360));
      expect(await times(bpr)).toEqual([first, null, minutes(1360)]);
      // Nobody writes them, and a confirmation leaves them as they are.
      await tx`UPDATE app.branch_product SET back_at = ${AT}, out_since = ${AT}, available_at = ${AT}, version = version + 1,
                      updated_at = ${minutes(1400)} WHERE id = ${bpr}`;
      expect(await times(bpr)).toEqual([first, null, minutes(1360)]);
      // One listed as there says it from then; the used one is its own.
      const used = await register(tx, brn, vrt, { condition: "used", availability: "available" });
      expect(await times(used)).toEqual([new Date(AT).toISOString(), null, null]);
    });
  });

  it("is made active at version 1, its times one instant, and one per branch, variant and condition not removed", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const [brn, vrt] = [await branch(tx), await variant(tx, prd, { used: true })];
      for (const fields of [
        { state: "paused" },
        { state: "removed" },
        { version: 2 },
        { confirmed: LATER, updated: LATER },
        { updated: LATER },
      ]) {
        expect(await sqlState(tx, (sp) => register(sp, brn, vrt, fields))).toBe(REFUSED);
      }
      expect(await sqlState(tx, (sp) => register(sp, brn, vrt, { availability: "maybe" }))).toBe(CHECK);
      // A condition the version doesn't allow is refused before the column's own check.
      expect(await sqlState(tx, (sp) => register(sp, brn, vrt, { condition: "refurbished" }))).toBe(REFUSED);
      const first = await register(tx, brn, vrt, { availability: "available" });
      // The same branch, variant and condition again: refused; the other condition, or another branch: a row of its own.
      expect(await sqlState(tx, (sp) => register(sp, brn, vrt))).toBe(UNIQUE);
      await register(tx, brn, vrt, { condition: "used" });
      await register(tx, await branch(tx), vrt);
      // Once removed, registering again makes a new row, and the removed one stays.
      await change(tx, first, { state: "removed" });
      const again = await register(tx, brn, vrt);
      expect((await stateOf(tx, first))?.state).toBe("removed");
      expect((await stateOf(tx, again))?.state).toBe("active");
      expect(await sqlState(tx, (sp) => register(sp, id("brn"), vrt))).toBe(FOREIGN_KEY);
    });
  });

  it("registers only a published variant, not archived, in a condition its latest published version allows", async () => {
    await rolledBack(sql, async (tx) => {
      const { category: cat, product: prd } = await product(tx);
      const brn = await branch(tx);
      const onlyNew = await variant(tx, prd);
      expect(await sqlState(tx, (sp) => register(sp, brn, onlyNew, { condition: "used" }))).toBe(REFUSED);
      await register(tx, brn, onlyNew);
      // A family (its Stage 1 product's id names no variant), a Stage 1 variant never carried over, and a
      // variant entry with only a draft.
      expect(await sqlState(tx, (sp) => register(sp, brn, prd))).toBe(REFUSED);
      const bare = id("var");
      await tx`INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status,
                                        version, created_at, updated_at)
               VALUES (${bare}, ${prd}, 'Smart TV nu', 1, '[]'::jsonb, ${id("key")}, 'smart tv', 'active', 1, ${AT},
                       ${AT})`;
      expect(await sqlState(tx, (sp) => register(sp, brn, bare))).toBe(REFUSED);
      await tx`INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
               VALUES (${bare}, 'variant', ${cat}, ${prd}, 1, ${AT}, ${AT})`;
      await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, generic, pack_count, attributes, conditions, aliases, placeholder,
                                         saved_at, saved_by)
        VALUES (${bare}, 'variant', ${cat}, 1, 'draft', false, 1, 'Smart TV nu', true, 1, '[]'::jsonb, ARRAY['new'],
                '{}', false, ${AT}, 'usr_admin')`;
      expect(await sqlState(tx, (sp) => register(sp, brn, bare))).toBe(REFUSED);
      // An archived entry, and a Stage 1 variant archived (FQ78).
      const archived = await variant(tx, prd);
      await tx`UPDATE app.catalog_entry SET archived_at = ${LATER}, updated_at = ${LATER}, version = version + 1
               WHERE id = ${archived}`;
      expect(await sqlState(tx, (sp) => register(sp, brn, archived))).toBe(REFUSED);
      const stageOneArchived = await variant(tx, prd);
      await tx`UPDATE app.variant SET status = 'archived', version = version + 1, updated_at = ${LATER}
               WHERE id = ${stageOneArchived}`;
      expect(await sqlState(tx, (sp) => register(sp, brn, stageOneArchived))).toBe(REFUSED);
    });
  });

  it("keeps its branch and condition, moves one version at a time, and never goes back in time", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const [brn, vrt] = [await branch(tx), await variant(tx, prd, { used: true })];
      const bpr = await register(tx, brn, vrt);
      const other = await branch(tx);
      for (const run of [
        (sp: TransactionSql) =>
          sp`UPDATE app.branch_product SET branch_id = ${other}, version = 2, updated_at = ${LATER} WHERE id = ${bpr}`,
        (sp: TransactionSql) =>
          sp`UPDATE app.branch_product SET condition = 'used', version = 2, updated_at = ${LATER} WHERE id = ${bpr}`,
        (sp: TransactionSql) =>
          sp`UPDATE app.branch_product SET registered_at = ${LATER}, version = 2, updated_at = ${LATER} WHERE id = ${bpr}`,
        (sp: TransactionSql) => change(sp, bpr, { state: "paused", version: 3 }),
        (sp: TransactionSql) => change(sp, bpr, { state: "paused", version: 1 }),
      ]) {
        expect(await sqlState(tx, run)).toBe(REFUSED);
      }
      await change(tx, bpr, { state: "paused", confirmed: LATER }, LATER);
      expect(await sqlState(tx, (sp) => change(sp, bpr, { state: "active" }, AT))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, bpr, { confirmed: AT }, LATEST))).toBe(REFUSED);
      await change(tx, bpr, { state: "active", availability: "unavailable" }, LATEST);
      expect(await stateOf(tx, bpr)).toEqual({
        state: "active",
        availability: "unavailable",
        variant_id: vrt,
        version: 3,
      });
    });
  });

  it("is final once removed, and once its variant isn't active can only be removed", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const brn = await branch(tx);
      const [kept, archivedEntry, archivedStageOne] = [
        await variant(tx, prd),
        await variant(tx, prd),
        await variant(tx, prd),
      ];
      const removed = await register(tx, brn, kept);
      await change(tx, removed, { state: "removed" });
      for (const set of [{ state: "active" }, { availability: "available" }, { confirmed: LATEST }]) {
        expect(await sqlState(tx, (sp) => change(sp, removed, set, LATEST))).toBe(REFUSED);
      }
      // An archived entry, or an archived Stage 1 row: no resume, pause or availability; removal only.
      const onEntry = await register(tx, brn, archivedEntry);
      await tx`UPDATE app.catalog_entry SET archived_at = ${LATER}, updated_at = ${LATER}, version = version + 1
               WHERE id = ${archivedEntry}`;
      const onStageOne = await register(tx, brn, archivedStageOne);
      await tx`UPDATE app.variant SET status = 'archived', version = version + 1, updated_at = ${LATER}
               WHERE id = ${archivedStageOne}`;
      for (const bpr of [onEntry, onStageOne]) {
        expect(await sqlState(tx, (sp) => change(sp, bpr, { state: "paused" }))).toBe(REFUSED);
        expect(await sqlState(tx, (sp) => change(sp, bpr, { availability: "available" }))).toBe(REFUSED);
        expect(await sqlState(tx, (sp) => change(sp, bpr, { confirmed: LATER }))).toBe(REFUSED);
        await change(tx, bpr, { state: "removed" });
        expect((await stateOf(tx, bpr))?.state).toBe("removed");
      }
    });
  });

  it("moves to another variant only with a merge of its variant into that one, as it was", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const brn = await branch(tx);
      const [duplicate, target, unrelated] = [await variant(tx, prd), await variant(tx, prd), await variant(tx, prd)];
      const bpr = await register(tx, brn, duplicate, { availability: "available" });
      // No merge yet: refused.
      expect(await sqlState(tx, (sp) => change(sp, bpr, { variant: target }))).toBe(REFUSED);
      const [preview, merge] = [id("vmp"), id("vmg")];
      await tx`
        INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                               target_version, branches, stock_lines, units, lines, created_at,
                                               expires_at)
        VALUES (${preview}, 'usr_admin', ${duplicate}, ${target}, 1, 1, 0, 0, 0, '[]'::jsonb, ${AT}, ${LATER})`;
      await tx`
        INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                       movements, merged_at, registrations)
        VALUES (${merge}, ${preview}, ${duplicate}, ${target}, 'Doublon', 'usr_admin', 0, ${AT}, 1)`;
      // To another variant than the merge's target, or changing anything else on the way: refused.
      expect(await sqlState(tx, (sp) => change(sp, bpr, { variant: unrelated }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, bpr, { variant: target, availability: "unknown" }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, bpr, { variant: target, state: "paused" }))).toBe(REFUSED);
      await change(tx, bpr, { variant: target });
      expect(await stateOf(tx, bpr)).toEqual({
        state: "active",
        availability: "available",
        variant_id: target,
        version: 2,
      });
      // The target already registered at the branch in that condition: a second active row is refused.
      const other = await register(tx, brn, unrelated);
      const [preview2, merge2] = [id("vmp"), id("vmg")];
      await tx`
        INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                               target_version, branches, stock_lines, units, lines, created_at,
                                               expires_at)
        VALUES (${preview2}, 'usr_admin', ${unrelated}, ${target}, 1, 1, 0, 0, 0, '[]'::jsonb, ${AT}, ${LATER})`;
      await tx`
        INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                       movements, merged_at, registrations)
        VALUES (${merge2}, ${preview2}, ${unrelated}, ${target}, 'Doublon', 'usr_admin', 0, ${AT}, 1)`;
      expect(await sqlState(tx, (sp) => change(sp, other, { variant: target }))).toBe(UNIQUE);
    });
  });

  it("moves with a merge only where the target would take it as a new registration", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const brn = await branch(tx);
      const duplicate = await variant(tx, prd, { used: true });
      const [newOnly, archived] = [await variant(tx, prd), await variant(tx, prd, { used: true })];
      const used = await register(tx, brn, duplicate, { condition: "used" });
      /** A merge of the duplicate into `target`, and the registration moved there, rolled back after. */
      const moving = (target: string) =>
        sqlState(tx, async (sp) => {
          const [preview, merge] = [id("vmp"), id("vmg")];
          await sp`
            INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id,
                                                   source_version, target_version, branches, stock_lines, units, lines,
                                                   created_at, expires_at)
            VALUES (${preview}, 'usr_admin', ${duplicate}, ${target}, 1, 1, 0, 0, 0, '[]'::jsonb, ${AT}, ${LATER})`;
          await sp`
            INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                           movements, merged_at, registrations)
            VALUES (${merge}, ${preview}, ${duplicate}, ${target}, 'Doublon', 'usr_admin', 0, ${AT}, 1)`;
          await change(sp, used, { variant: target });
        });
      // A used registration onto a target whose latest published version allows new goods alone: refused.
      expect(await moving(newOnly)).toBe(REFUSED);
      // Onto an archived target: refused; onto one allowing used goods: moved.
      await tx`UPDATE app.catalog_entry SET archived_at = ${AT}, version = version + 1 WHERE id = ${archived}`;
      expect(await moving(archived)).toBe(REFUSED);
      expect(await stateOf(tx, used)).toMatchObject({ variant_id: duplicate, version: 1 });
      const takes = await variant(tx, prd, { used: true });
      expect(await moving(takes)).toBe("none");
      expect(await stateOf(tx, used)).toMatchObject({ state: "active", variant_id: takes, version: 2 });
    });
  });

  it("refuses at the commit a merge that leaves a registration of its duplicate standing", async () => {
    await rolledBack(sql, async (tx) => {
      /** A merge of a duplicate registered at a branch, its registration `left` as it was or removed; the commit's checks. */
      const merging = (left: "standing" | "removed") =>
        sqlState(tx, async (sp) => {
          const { product: prd } = await product(sp);
          const [duplicate, target] = [await variant(sp, prd), await variant(sp, prd)];
          const bpr = await register(sp, await branch(sp), duplicate);
          const [preview, merge] = [id("vmp"), id("vmg")];
          await sp`
            INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id,
                                                   source_version, target_version, branches, stock_lines, units, lines,
                                                   created_at, expires_at)
            VALUES (${preview}, 'usr_admin', ${duplicate}, ${target}, 1, 1, 0, 0, 0, '[]'::jsonb, ${AT}, ${LATER})`;
          await sp`
            INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                           movements, merged_at, registrations)
            VALUES (${merge}, ${preview}, ${duplicate}, ${target}, 'Doublon', 'usr_admin', 0, ${AT}, 1)`;
          if (left === "removed") await change(sp, bpr, { state: "removed" });
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
      expect(await merging("standing")).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(await merging("removed")).toBe("none");
    });
  });

  it("is never deleted or truncated", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const bpr = await register(tx, await branch(tx), await variant(tx, prd));
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.branch_product WHERE id = ${bpr}`)).toBe(REFUSED);
      // A decided proposal names the registration its approval made (0020), so a plain TRUNCATE stops at
      // that reference; with CASCADE it reaches this table's own guard first, as catalog_entry's test does.
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.branch_product CASCADE`)).toBe(REFUSED);
    });
  });
});

interface Move {
  condition?: string;
  reason?: string;
  delta?: [number, number];
  after?: [number, number];
  version?: number;
  merge?: string | null;
}

/** A movement of the line (`brn`, `vrt`, condition), a receipt of 5 to version 1 unless `move` says otherwise. */
async function moveRow(tx: TransactionSql, brn: string, vrt: string, move: Move = {}): Promise<void> {
  const [dh, df] = move.delta ?? [5, 5];
  const [ah, af] = move.after ?? [5, 5];
  const studio = move.merge != null;
  await tx`
    INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta, reserved_delta,
                                pooled_delta, on_hand_after, free_after, reserved_after, pooled_after, version_after,
                                source, recorder_id, grant_id, merge_id, idempotency_key, request_id, recorded_at)
    VALUES (${id("smv")}, ${brn}, ${vrt}, ${move.condition ?? "new"}, ${move.reason ?? "received"}, ${dh}, ${df}, 0, 0,
            ${ah}, ${af}, 0, 0, ${move.version ?? 1}, ${studio ? "studio" : "branch"}, 'usr_x',
            ${studio ? null : "grt_x"}, ${move.merge ?? null}, ${KEY}, ${REQUEST}, ${AT})`;
}

function apply(
  tx: TransactionSql,
  brn: string,
  vrt: string,
  condition: string,
  counts: [number, number],
  version: number,
) {
  return tx`UPDATE app.branch_stock SET on_hand = ${counts[0]}, free = ${counts[1]}, version = ${version}, updated_at = ${AT}
            WHERE branch_id = ${brn} AND variant_id = ${vrt} AND condition = ${condition}`;
}

const newLine = (tx: TransactionSql, brn: string, vrt: string, condition?: string) =>
  condition === undefined
    ? tx`INSERT INTO app.branch_stock (branch_id, variant_id, on_hand, free, reserved, pooled, version)
         VALUES (${brn}, ${vrt}, 0, 0, 0, 0, 0)`
    : tx`INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version)
         VALUES (${brn}, ${vrt}, ${condition}, 0, 0, 0, 0, 0)`;

describe("stock lines by condition (ADR-052)", () => {
  it("refuses a line or a movement naming no condition, and holds a variant new and used, each its own line", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const [brn, vrt] = [await branch(tx), await variant(tx, prd, { used: true })];
      // 0019 dropped the default that read Stage 1's rows as new: a condition is always named.
      expect(await sqlState(tx, (sp) => newLine(sp, brn, vrt))).toBe(NOT_NULL);
      await newLine(tx, brn, vrt, "new");
      await newLine(tx, brn, vrt, "used");
      expect(
        await sqlState(
          tx,
          (sp) => sp`
            INSERT INTO app.stock_move (id, branch_id, variant_id, reason, on_hand_delta, free_delta, reserved_delta,
                                        pooled_delta, on_hand_after, free_after, reserved_after, pooled_after,
                                        version_after, source, recorder_id, grant_id, idempotency_key, request_id,
                                        recorded_at)
            VALUES (${id("smv")}, ${brn}, ${vrt}, 'received', 5, 5, 0, 0, 5, 5, 0, 0, 1, 'branch', 'usr_x', 'grt_x',
                    ${KEY}, ${REQUEST}, ${AT})`,
        ),
      ).toBe(NOT_NULL);
      // Both lines move to version 1: Stage 1's (branch, variant, version) key, which 0019 dropped, would
      // have refused the second movement.
      await moveRow(tx, brn, vrt, { condition: "new" });
      await apply(tx, brn, vrt, "new", [5, 5], 1);
      await moveRow(tx, brn, vrt, { condition: "used", delta: [2, 2], after: [2, 2] });
      await apply(tx, brn, vrt, "used", [2, 2], 1);
      const held = await tx<{ condition: string; on_hand: number; version: number }[]>`
        SELECT condition, on_hand, version FROM app.branch_stock
        WHERE branch_id = ${brn} AND variant_id = ${vrt} ORDER BY condition`;
      expect(held).toEqual([
        { condition: "new", on_hand: 5, version: 1 },
        { condition: "used", on_hand: 2, version: 1 },
      ]);
      // One line per branch, variant and condition; and only new or used.
      expect(await sqlState(tx, (sp) => newLine(sp, brn, vrt, "new"))).toBe(UNIQUE);
      const other = await branch(tx);
      expect(await sqlState(tx, (sp) => newLine(sp, other, vrt, "refurbished"))).toBe(CHECK);
    });
  });

  it("applies a movement only to its own condition's line, and keeps a line's condition", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const [brn, vrt] = [await branch(tx), await variant(tx, prd, { used: true })];
      await newLine(tx, brn, vrt, "used");
      // A used movement, applied to the used line; nothing new exists.
      await moveRow(tx, brn, vrt, { condition: "used" });
      await apply(tx, brn, vrt, "used", [5, 5], 1);
      // A new movement names a line that isn't there: the line's foreign key refuses it.
      expect(await sqlState(tx, (sp) => moveRow(sp, brn, vrt, { condition: "new", version: 2 }))).toBe(FOREIGN_KEY);
      // A movement of the used line's next version can't be applied with another condition's counts.
      await moveRow(tx, brn, vrt, {
        condition: "used",
        reason: "shelf_sale",
        delta: [-2, -2],
        after: [3, 3],
        version: 2,
      });
      expect(await sqlState(tx, (sp) => apply(sp, brn, vrt, "used", [4, 4], 2))).toBe(REFUSED);
      await apply(tx, brn, vrt, "used", [3, 3], 2);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.branch_stock SET condition = 'new' WHERE branch_id = ${brn} AND variant_id = ${vrt}`,
        ),
      ).toBe(REFUSED);
    });
  });

  it("refuses at the commit a line that never moved, or a movement left unapplied, in either condition", async () => {
    await rolledBack(sql, async (tx) => {
      const { product: prd } = await product(tx);
      const [brn, vrt] = [await branch(tx), await variant(tx, prd, { used: true })];
      // The deferred checks, run where the commit would run them.
      const committed = (body: (sp: TransactionSql) => Promise<unknown>) =>
        sqlState(tx, async (sp) => {
          await body(sp);
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
      expect(await committed((sp) => newLine(sp, brn, vrt, "used"))).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(
        await committed(async (sp) => {
          await newLine(sp, brn, vrt, "used");
          await moveRow(sp, brn, vrt, { condition: "used" });
        }),
      ).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(
        await committed(async (sp) => {
          await newLine(sp, brn, vrt, "used");
          await moveRow(sp, brn, vrt, { condition: "used" });
          await apply(sp, brn, vrt, "used", [5, 5], 1);
        }),
      ).toBe("none");
    });
  });

  it("balances a merge per branch and condition: one merge_out and one merge_in each, cancelling out", async () => {
    await rolledBack(sql, async (tx) => {
      /** A merge of a duplicate holding 5 used units at a branch into a target's line in `into`, then the commit's checks. */
      const merging = (into: string) =>
        sqlState(tx, async (sp) => {
          const { product: prd } = await product(sp);
          const brn = await branch(sp);
          const [duplicate, target] = [await variant(sp, prd, { used: true }), await variant(sp, prd, { used: true })];
          await newLine(sp, brn, duplicate, "used");
          await moveRow(sp, brn, duplicate, { condition: "used" });
          await apply(sp, brn, duplicate, "used", [5, 5], 1);
          const [preview, merge] = [id("vmp"), id("vmg")];
          await sp`
            INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id,
                                                   source_version, target_version, branches, stock_lines, units, lines,
                                                   created_at, expires_at)
            VALUES (${preview}, 'usr_admin', ${duplicate}, ${target}, 1, 1, 1, 1, 5, '[]'::jsonb, ${AT}, ${LATER})`;
          await sp`
            INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                           movements, merged_at)
            VALUES (${merge}, ${preview}, ${duplicate}, ${target}, 'Doublon', 'usr_admin', 2, ${AT})`;
          await moveRow(sp, brn, duplicate, {
            condition: "used",
            reason: "merge_out",
            delta: [-5, -5],
            after: [0, 0],
            version: 2,
            merge,
          });
          await apply(sp, brn, duplicate, "used", [0, 0], 2);
          await newLine(sp, brn, target, into);
          await moveRow(sp, brn, target, { condition: into, reason: "merge_in", merge });
          await apply(sp, brn, target, into, [5, 5], 1);
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
      // Used units landing on the target's new line: refused; on its used line: balanced.
      expect(await merging("new")).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(await merging("used")).toBe("none");
    });
  });
});
