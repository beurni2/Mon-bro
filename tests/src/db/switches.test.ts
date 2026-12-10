// Feature switches hold the shapes db/migrations/0013_switches.sql gives them, whatever the API sends
// (spec §2, §19, §26; S14; A14; T44, T59): one feature at one scope's row, named by a foreign key in
// the one column its scope names; made at version 1, then flipped with its version raised by one,
// each state with its history row by the commit; kept, with an append-only history. And the rules
// later stages ask: a feature is available at a branch only when its locality's switch is on and no
// switch on its zone, merchant or branch is off; a branch is suspended once every feature is off at
// it or at its merchant. Each test writes its own rows, with random ids, in a transaction that is
// rolled back.
import { fold } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const CHECK = "23514";
const REFUSED = "23000";
const FOREIGN = "23503";
const KEYS = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
type Key = (typeof KEYS)[number];
type Scope = "locality" | "zone" | "merchant" | "branch";

const id = (prefix: string) => randomId(prefix);

interface Shop {
  loc: string;
  zon: string;
  mer: string;
  brn: string;
}

/** A locality and a zone with a merchant's branch in it; `place` puts it in an existing one. */
async function shop(tx: TransactionSql, place?: { loc: string; zon: string }): Promise<Shop> {
  const [loc, zon, mer, brn] = [place?.loc ?? id("loc"), place?.zon ?? id("zon"), id("mer"), id("brn")];
  if (place === undefined) {
    await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
             VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
    await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
             VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  }
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                            created_at, updated_at)
    VALUES (${brn}, ${mer}, ${id("bq")}, 'Maison Awa', ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
  return { loc, zon, mer, brn };
}

/** The scope's id in `shop`. */
function idOf(where: Shop, scope: Scope): string {
  return { locality: where.loc, zone: where.zon, merchant: where.mer, branch: where.brn }[scope];
}

/**
 * The preview a change applies: usr_admin's, of that switch in that state, counted at the version
 * before `version`, made at AT and holding until 2099 (unless `until` says otherwise).
 */
async function previewOf(
  tx: TransactionSql,
  row: { key: Key; scope: Scope; scopeId: string; enabled: boolean; version: number; until?: string },
): Promise<string> {
  const previewId = id("fsp");
  await tx`
    INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                            impact_branches, impact_buyers, impact_open_requests, created_at,
                                            expires_at)
    VALUES (${previewId}, 'usr_admin', ${row.key}, ${row.scope}, ${row.scopeId}, ${row.enabled}, ${row.version - 1},
            1, 0, 0, ${AT}, ${row.until ?? "2099-01-01T00:00:00Z"})`;
  return previewId;
}

/** A history row, as the API writes it with each state, from its own preview. */
async function history(
  tx: TransactionSql,
  row: { switchId: string; key: Key; scope: Scope; scopeId: string; enabled: boolean; version: number; at: string },
): Promise<void> {
  const branch = row.scope === "branch";
  const previewId = await previewOf(tx, row);
  await tx`
    INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name, scope_zone_id,
                                           scope_zone_name, enabled, reason, operator_id, impact_branches,
                                           impact_buyers, impact_open_requests, version, effective_at)
    VALUES (${id("fsc")}, ${previewId}, ${row.switchId}, ${row.key}, ${row.scope}, ${row.scopeId}, 'Gounghin',
            ${branch ? id("zon") : null}, ${branch ? "Gounghin" : null}, ${row.enabled}, 'Ouverture du pilote',
            'usr_admin', 1, 0, 0, ${row.version}, ${row.at})`;
}

/** A switch made at a scope of `where`, with its history row; answers its id. */
async function put(tx: TransactionSql, where: Shop, key: Key, scope: Scope, enabled: boolean): Promise<string> {
  const switchId = id("fsw");
  const scopeId = idOf(where, scope);
  await history(tx, { switchId, key, scope, scopeId, enabled, version: 1, at: AT });
  await tx`
    INSERT INTO app.feature_switch (id, key, scope, scope_id, locality_id, zone_id, merchant_id, branch_id, enabled,
                                    version, created_at, changed_at)
    VALUES (${switchId}, ${key}, ${scope}, ${scopeId}, ${scope === "locality" ? scopeId : null},
            ${scope === "zone" ? scopeId : null}, ${scope === "merchant" ? scopeId : null},
            ${scope === "branch" ? scopeId : null}, ${enabled}, 1, ${AT}, ${AT})`;
  return switchId;
}

/** Flips a switch, with its history row. */
async function flip(tx: TransactionSql, switchId: string): Promise<void> {
  const [row] = await tx<{ key: Key; scope: Scope; scope_id: string; enabled: boolean; version: number }[]>`
    SELECT key, scope, scope_id, enabled, version FROM app.feature_switch WHERE id = ${switchId}`;
  if (!row) throw new Error("switches: no such switch");
  const next = { enabled: !row.enabled, version: row.version + 1 };
  await history(tx, { switchId, key: row.key, scope: row.scope, scopeId: row.scope_id, ...next, at: LATER });
  await tx`UPDATE app.feature_switch SET enabled = ${next.enabled}, version = ${next.version}, changed_at = ${LATER}
           WHERE id = ${switchId}`;
}

const available = async (tx: TransactionSql, key: Key, branch: string) =>
  (await tx<{ open: boolean }[]>`SELECT app.feature_available(${key}, ${branch}) AS open`)[0]?.open;
const suspended = async (tx: TransactionSql, branch: string) =>
  (await tx<{ yes: boolean }[]>`SELECT app.branch_suspended(${branch}) AS yes`)[0]?.yes;

describe("a feature switch", () => {
  it("names one feature at one scope's row, in the column its scope names and again as scope_id", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await shop(tx);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      const raw = (
        sp: TransactionSql,
        terms: { key?: string; scope?: string; scopeId?: string; loc?: string | null; brn?: string | null },
      ) =>
        sp`INSERT INTO app.feature_switch (id, key, scope, scope_id, locality_id, branch_id, enabled, version,
                                           created_at, changed_at)
           VALUES (${id("fsw")}, ${terms.key ?? "requests"}, ${terms.scope ?? "locality"},
                   ${terms.scopeId ?? where.loc}, ${terms.loc === undefined ? where.loc : terms.loc},
                   ${terms.brn ?? null}, true, 1, ${AT}, ${AT})`;
      expect(await sqlState(tx, (sp) => raw(sp, { key: "daily_deals" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => raw(sp, { scope: "network" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => raw(sp, { scope: "zone" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => raw(sp, { scopeId: where.zon }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => raw(sp, { loc: null }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => raw(sp, { brn: where.brn }))).toBe(CHECK);
      const nowhere = id("loc");
      expect(await sqlState(tx, (sp) => raw(sp, { scopeId: nowhere, loc: nowhere }))).toBe(FOREIGN);
      expect(await sqlState(tx, (sp) => raw(sp, {}))).toBe("none");
      // One per feature and scope.
      expect(await sqlState(tx, (sp) => raw(sp, {}))).toBe("23505");
    });
  });

  it("is made at version 1, then flipped with its version raised by one, keeping everything else", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await shop(tx);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`INSERT INTO app.feature_switch (id, key, scope, scope_id, zone_id, enabled, version, created_at, changed_at)
               VALUES (${id("fsw")}, 'requests', 'zone', ${where.zon}, ${where.zon}, false, 2, ${AT}, ${AT})`,
        ),
      ).toBe(REFUSED);
      const switchId = await put(tx, where, "requests", "zone", false);
      const refused: ((sp: TransactionSql) => Promise<unknown>)[] = [
        (sp) => sp`UPDATE app.feature_switch SET version = 2, changed_at = ${LATER} WHERE id = ${switchId}`,
        (sp) =>
          sp`UPDATE app.feature_switch SET enabled = true, version = 3, changed_at = ${LATER} WHERE id = ${switchId}`,
        (sp) =>
          sp`UPDATE app.feature_switch SET enabled = true, version = 2, key = 'daily_prices' WHERE id = ${switchId}`,
        (sp) => sp`UPDATE app.feature_switch SET enabled = true, version = 2, created_at = ${LATER},
                          changed_at = ${LATER} WHERE id = ${switchId}`,
        (sp) => sp`UPDATE app.feature_switch SET enabled = true, version = 2, id = ${id("fsw")} WHERE id = ${switchId}`,
      ];
      for (const [at, change] of refused.entries()) {
        expect(await sqlState(tx, change), String(at)).toBe(REFUSED);
      }
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.feature_switch SET changed_at = ${"2026-12-01T00:00:00Z"}
                                      , enabled = true, version = 2 WHERE id = ${switchId}`,
        ),
      ).toBe(CHECK);
      expect(await sqlState(tx, (sp) => flip(sp, switchId))).toBe("none");
    });
  });

  it("has its history row by the commit: the same switch, version, state and time", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await shop(tx);
      const committed = (body: (sp: TransactionSql) => Promise<unknown>) =>
        sqlState(tx, async (sp) => {
          await body(sp);
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
      const bare = (sp: TransactionSql, switchId: string, enabled = true) =>
        sp`INSERT INTO app.feature_switch (id, key, scope, scope_id, merchant_id, enabled, version, created_at,
                                           changed_at)
           VALUES (${switchId}, 'offer_plans', 'merchant', ${where.mer}, ${where.mer}, ${enabled}, 1, ${AT}, ${AT})`;
      const base = { key: "offer_plans", scope: "merchant", scopeId: where.mer, enabled: true, version: 1, at: AT };
      expect(await committed((sp) => bare(sp, id("fsw")))).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      for (const off of [{ enabled: false }, { version: 2 }, { at: LATER }, { key: "requests" }]) {
        expect(
          await committed(async (sp) => {
            const switchId = id("fsw");
            await history(sp, { ...base, ...off, switchId } as Parameters<typeof history>[1]);
            await bare(sp, switchId);
          }),
          JSON.stringify(off),
        ).toBe(REFUSED);
        await tx`SET CONSTRAINTS ALL DEFERRED`;
      }
      const switchId = id("fsw");
      expect(
        await committed(async (sp) => {
          await history(sp, { ...base, switchId } as Parameters<typeof history>[1]);
          await bare(sp, switchId);
        }),
      ).toBe("none");
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      // A flip with no history row of its own.
      expect(
        await committed(
          (sp) =>
            sp`UPDATE app.feature_switch SET enabled = false, version = 2, changed_at = ${LATER} WHERE id = ${switchId}`,
        ),
      ).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      expect(await committed((sp) => flip(sp, switchId))).toBe("none");
    });
  });

  it("is kept, and its history is append-only, with a branch's zone and no one else's", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await shop(tx);
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      const switchId = await put(tx, where, "buying_plans", "branch", false);
      // Its history checked now, so no trigger event waits on the table while it's truncated.
      await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.feature_switch WHERE id = ${switchId}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.feature_switch`)).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.feature_switch_change SET reason = 'Autre' WHERE switch_id = ${switchId}`,
        ),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.feature_switch_change WHERE switch_id = ${switchId}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.feature_switch_change`)).toBe(REFUSED);
      const change = async (sp: TransactionSql, scope: Scope, zone: string | null, zoneName: string | null) => {
        const scopeId = idOf(where, scope);
        const previewId = await previewOf(sp, { key: "requests", scope, scopeId, enabled: true, version: 1 });
        await sp`INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name,
                                                  scope_zone_id, scope_zone_name, enabled, reason, operator_id,
                                                  impact_branches, impact_buyers, impact_open_requests, version,
                                                  effective_at)
           VALUES (${id("fsc")}, ${previewId}, ${id("fsw")}, 'requests', ${scope}, ${scopeId}, 'Pissy',
                   ${zone}, ${zoneName}, true, 'Ouverture', 'usr_admin', 0, 0, 0, 1, ${AT})`;
      };
      expect(await sqlState(tx, (sp) => change(sp, "branch", null, null))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => change(sp, "zone", where.zon, "Gounghin"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => change(sp, "branch", where.zon, null))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => change(sp, "branch", where.zon, "Gounghin"))).toBe("none");
      expect(await sqlState(tx, (sp) => change(sp, "zone", null, null))).toBe("none");
    });
  });

  it("is its own operator's preview applied while it held, and a preview never changes", async () => {
    await rolledBack(sql, async (tx) => {
      const where = await shop(tx);
      const scopeId = where.zon;
      const asked = { key: "offer_plans" as const, scope: "zone" as const, scopeId, enabled: false, version: 1 };
      const change = async (
        sp: TransactionSql,
        previewId: string,
        differ: { operator?: string; key?: Key; enabled?: boolean; version?: number; at?: string } = {},
      ) => {
        await sp`INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name,
                                                  enabled, reason, operator_id, impact_branches, impact_buyers,
                                                  impact_open_requests, version, effective_at)
           VALUES (${id("fsc")}, ${previewId}, ${id("fsw")}, ${differ.key ?? asked.key}, 'zone', ${scopeId}, 'Pissy',
                   ${differ.enabled ?? asked.enabled}, 'Fermeture', ${differ.operator ?? "usr_admin"}, 1, 0, 0,
                   ${differ.version ?? 1}, ${differ.at ?? LATER})`;
      };
      const previewId = await previewOf(tx, asked);
      expect(await sqlState(tx, (sp) => change(sp, id("fsp")))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, previewId, { operator: "usr_other" }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, previewId, { key: "requests" }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, previewId, { enabled: true }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, previewId, { version: 2 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, previewId, { at: "2026-12-01T00:00:00Z" }))).toBe(REFUSED);
      const lapsed = await previewOf(tx, { ...asked, until: LATER });
      expect(await sqlState(tx, (sp) => change(sp, lapsed))).toBe(REFUSED);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.feature_switch_preview SET enabled = true WHERE id = ${previewId}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, previewId))).toBe("none");
    });
  });
});

describe("a feature at a branch (the contract's FeatureScope)", () => {
  it("is available only when its locality's switch is on and none on its zone, merchant or branch is off", async () => {
    await rolledBack(sql, async (tx) => {
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      const where = await shop(tx);
      const neighbour = await shop(tx, where);
      // A locality with no switch is closed; a narrower scope switched on can't open it.
      expect(await available(tx, "requests", where.brn)).toBe(false);
      await put(tx, where, "requests", "branch", true);
      await put(tx, where, "requests", "zone", true);
      expect(await available(tx, "requests", where.brn)).toBe(false);
      const locality = await put(tx, where, "requests", "locality", true);
      expect(await available(tx, "requests", where.brn)).toBe(true);
      expect(await available(tx, "requests", neighbour.brn)).toBe(true);
      // Another feature stays closed; a branch that isn't there has nothing.
      expect(await available(tx, "daily_prices", where.brn)).toBe(false);
      expect(await available(tx, "requests", id("brn"))).toBe(false);
      for (const scope of ["merchant", "branch"] as const) {
        const other = await shop(tx, where);
        await put(tx, other, "requests", scope, false);
        expect(await available(tx, "requests", other.brn), scope).toBe(false);
        expect(await available(tx, "requests", where.brn), scope).toBe(true);
      }
      const zoneOff = await shop(tx);
      await put(tx, zoneOff, "requests", "locality", true);
      const zoneSwitch = await put(tx, zoneOff, "requests", "zone", false);
      expect(await available(tx, "requests", zoneOff.brn)).toBe(false);
      await flip(tx, zoneSwitch);
      expect(await available(tx, "requests", zoneOff.brn)).toBe(true);
      await flip(tx, locality);
      expect(await available(tx, "requests", where.brn)).toBe(false);
      expect(await available(tx, "requests", neighbour.brn)).toBe(false);
    });
  });

  it("is suspended at a branch once all five features are off at it or at its merchant (Stage 1's suspension)", async () => {
    await rolledBack(sql, async (tx) => {
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      const where = await shop(tx);
      const sibling = await shop(tx, where);
      expect(await suspended(tx, where.brn)).toBe(false);
      const switches: string[] = [];
      for (const key of KEYS.slice(0, 4)) switches.push(await put(tx, where, key, "branch", false));
      expect(await suspended(tx, where.brn)).toBe(false);
      // Off at the zone or the locality closes a feature but isn't the branch's suspension.
      await put(tx, where, "paid_joins", "zone", false);
      expect(await suspended(tx, where.brn)).toBe(false);
      const last = await put(tx, where, "paid_joins", "merchant", false);
      expect(await suspended(tx, where.brn)).toBe(true);
      expect(await suspended(tx, sibling.brn)).toBe(false);
      await flip(tx, last);
      expect(await suspended(tx, where.brn)).toBe(false);
      await flip(tx, last);
      expect(await suspended(tx, where.brn)).toBe(true);
      const [first] = switches;
      if (first === undefined) throw new Error("switches: none made");
      await flip(tx, first);
      expect(await suspended(tx, where.brn)).toBe(false);
      // A whole merchant suspended: every branch of it.
      for (const key of KEYS) await put(tx, sibling, key, "merchant", false);
      expect(await suspended(tx, sibling.brn)).toBe(true);
      expect(await suspended(tx, id("brn"))).toBe(false);
    });
  });
});

describe("app.fold", () => {
  it("folds text as the API does, for finding a business name by its words", async () => {
    const texts = [
      "Maison Awa",
      "Wend Électronique",
      "Patte d’Oie",
      "  Boutique   Issa  ",
      "Œuvres & Cœur",
      "ÆGIS",
      "Straße",
      "Øre",
      "Đức",
      "Łódź",
      "ﬁlet",
      "Ｒｉｚ ２５ kg",
      "Ça coûte 15 000 F",
      "Comptoir-Issa_2000",
      "",
      "!!!",
    ];
    const rows = await sql<{ text: string; folded: string }[]>`
      SELECT t AS text, app.fold(t) AS folded FROM unnest(${texts}::text[]) AS t`;
    expect(rows.map((row) => row.folded)).toEqual(texts.map((text) => fold(text)));
  });
});
