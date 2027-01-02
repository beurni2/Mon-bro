// The eligibility predicate (app.eligible, asked only through services/api/src/authz/eligibility.ts; cat
// §8.1 to §8.3; CAT-01 to CAT-03; ADR-045; T6, T7, T65; docs/plans/stage-2-registrations.md sections 6
// and 8): cat §8.2's six rows; categories granting nothing; only compatible, active, available
// registrations in accepted zones; a required attribute unknown or wrong, a wrong condition; a family, an
// exact variant and a merged one; each branch-side term turned off one at a time; the requirements' rule
// on its own; and the counts countCatalogRegistrations answers, which agree with the predicate. Since
// slice 2d (docs/plans/stage-2-submissions.md): seller.registration_pending, a branch whose only basis
// is a consented proposal waiting for Studio, refused until Studio's decision registers it. Since slice 3
// part 2 (docs/plans/stage-2-leads.md): every answer agrees with the registrations a lead names. And a request
// its buyer sent to a category's shops (ADR-094): one more way for a registration to answer, every other term the same.
import { randomUUID } from "node:crypto";
import {
  eligibleBranches,
  admittedBuyingPlans,
  buyingPlanMatches,
  isEligible,
  matchingRegistrations,
  priceDemand,
  requestMatches,
  type Demand,
  type DemandRequirement,
} from "@monbro/api";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { addLater, checkApproved, shop, verify, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";
import { randomId } from "../random.ts";

const kit = makeKit();
const places = new Places(kit);
const ALL_ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
let tag: string;
let admin: { access: string; id: string };
let catalog: Catalog;
let city: { id: string; name: string };
let gounghin: { id: string; name: string };
let pissy: { id: string; name: string };
let screens: string;
let family: Json;
let hisense: Json;
let tcl: Json;
let small: Json;
let big: Json;

const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });
const idOf = (entry: Json) => entry["id"] as string;
/** Ends a transaction whose rows were only to be read. */
class Rollback extends Error {}

/** The founder's own example (cat §8.2): a new Smart TV 43″ with Wi-Fi, in Gounghin. */
const tv = (overrides: Partial<Demand> = {}): Demand => ({
  entryId: idOf(family),
  requirements: [
    { type: "number", key: "ecran_pouces", value: 43, comparison: "at_least", importance: "required" },
    { type: "boolean", key: "wifi", value: true, importance: "required" },
  ],
  condition: "new",
  zoneIds: [gounghin.id],
  open: true,
  ...overrides,
});

/**
 * Whether the predicate admits `branchId` to `demand`. Every answer is also checked against the registrations
 * a lead names (app.matching_registrations, 0024), some exactly when the predicate admits the branch; and against the
 * list of everyone it admits (eligibleBranches), which asks it only of the shops that have something it could take.
 */
const eligible = (branchId: string, demand: Demand = tv()) =>
  kit.sql.begin(async (tx) => {
    const admitted = await isEligible(tx, branchId, demand);
    expect((await matchingRegistrations(tx, branchId, demand)).length > 0).toBe(admitted);
    expect((await eligibleBranches(tx, demand)).includes(branchId)).toBe(admitted);
    return admitted;
  });

/** Previews and applies a feature switch as the admin (S14). */
async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`eligibility: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`eligibility: the switch answered ${applied.body}`);
}

function results(answer: LightMyRequestResponse): Json[] {
  if (answer.statusCode !== 201) throw new Error(`eligibility: the batch answered ${answer.body}`);
  return answer.json<Json>()["results"] as Json[];
}

/** Registers `[variant, condition]` pairs at the shop's branch, as its owner; the registrations made. */
async function register(at: Shop, rows: readonly (readonly [Json, "new" | "used"])[]): Promise<Json[]> {
  if (rows.length === 0) return [];
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
    payload: {
      selections: rows.map(([variant, condition]) => ({ variant_id: idOf(variant), condition })),
      confirmed: true,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  return results(answer).map((row) => {
    if (row["outcome"] !== "registered") throw new Error(`eligibility: a row answered ${JSON.stringify(row)}`);
    return row["registration"] as Json;
  });
}

/** One change of a registration at the shop's branch, at its current version; the registration after. */
async function change(at: Shop, registrationId: string, action: string, extra: Json = {}): Promise<void> {
  const [row] = await kit.sql<
    { version: number }[]
  >`SELECT version FROM app.branch_product WHERE id = ${registrationId}`;
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/product-changes`, at.owner.access, {
    payload: {
      changes: [{ action, registration_id: registrationId, expected_version: row?.version, ...extra }],
      confirmed: true,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  const [result] = results(answer);
  if (result?.["outcome"] !== "changed") throw new Error(`eligibility: the change answered ${JSON.stringify(result)}`);
}

/** A verified shop in `zoneId` selling screens, with these registrations. */
async function seller(
  zoneId: string,
  rows: readonly (readonly [Json, "new" | "used"])[],
): Promise<{ shop: Shop; registrations: Json[] }> {
  const made = await shop(kit, zoneId, [screens], { business_name: `Boutique ${word("b")}` });
  await verify(kit, made.merchantId, "approved", ALL_ACTIVITIES);
  return { shop: made, registrations: await register(made, rows) };
}

/**
 * Publishes the entry's next version directly, as a later publication would, with `change` (the API
 * refuses some of these as material, MATERIAL_CHANGE; the predicate reads the latest version whatever it
 * holds).
 */
async function republish(entryId: string, change: { conditions?: string[]; attributes?: Json[] }): Promise<void> {
  await kit.sql.begin(async (tx) => {
    await tx`
      INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                       title, brand, model, grade, gtin, generic, pack_count, pack_container,
                                       size_value, size_unit, attributes, required_attribute_keys, conditions,
                                       aliases, image_id, image_kind, placeholder, saved_at, saved_by)
      SELECT entry_id, kind, category_id, number + 1, 'draft', ready_for_review, schema_version, title, brand, model,
             grade, gtin, generic, pack_count, pack_container, size_value, size_unit,
             COALESCE(${change.attributes === undefined ? null : tx.json(change.attributes)}::jsonb, attributes),
             required_attribute_keys, COALESCE(${change.conditions ?? null}::text[], conditions), aliases, image_id,
             image_kind, placeholder, now(), ${admin.id}
      FROM app.catalog_version
      WHERE entry_id = ${entryId} AND state = 'published'
      ORDER BY number DESC LIMIT 1`;
    await tx`
      UPDATE app.catalog_version SET state = 'published', published_at = now(), published_by = ${admin.id}
      WHERE entry_id = ${entryId} AND state = 'draft'`;
  });
}

/** Merges a duplicate variant into another through Studio's preview and merge (S02). */
async function mergeInto(duplicate: Json, target: Json): Promise<void> {
  const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
    payload: { source_variant_id: idOf(duplicate), target_variant_id: idOf(target) },
  });
  if (preview.statusCode !== 200) throw new Error(`eligibility: the merge's preview answered ${preview.body}`);
  const merged = await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Doublon du même téléviseur" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (merged.statusCode !== 201) throw new Error(`eligibility: the merge answered ${merged.body}`);
}

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  city = await places.locality(true);
  gounghin = await places.zone(city.id, true, `Gounghin ${tag}`);
  pissy = await places.zone(city.id, true, `Pissy ${tag}`);
  screens = await catalog.category(`Écrans ${tag}`);
  family = await catalog.family(screens, `Smart TV ${word("t")} ${tag}`, { attributes: [] });
  const variant = (title: string, attributes: Json[], conditions: string[]) =>
    catalog.variant(idOf(family), `${title} ${word("v")} ${tag}`, { attributes, conditions });
  hisense = await variant("Hisense 43", [size(43), wifi(true)], ["new", "used"]);
  tcl = await variant("TCL 43", [size(43)], ["new"]);
  small = await variant("Écranor 32", [size(32), wifi(true)], ["new"]);
  big = await variant("Écranor 55", [size(55), wifi(true)], ["new"]);
  await switched("requests", "locality", city.id, true);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("a request its buyer sent to a category's shops (ADR-094)", () => {
  /** The founder's television, sent to the category's shops too; and one only the buyer's words name. */
  const sent = (overrides: Partial<Demand> = {}) => tv({ categoryId: screens, ...overrides });
  const words = (overrides: Partial<Demand> = {}) => sent({ entryId: null, requirements: [], ...overrides });

  it("admits by any product of the category or of one under it, without asking it what the request requires of its own", async () => {
    const [only32, exact, both] = [
      await seller(gounghin.id, [[small, "new"]]),
      await seller(gounghin.id, [[hisense, "new"]]),
      await seller(gounghin.id, [
        [tcl, "new"],
        [hisense, "new"],
      ]),
    ];
    const taken = (at: { shop: Shop }, demand: Demand) =>
      kit.sql.begin((tx) => requestMatches(tx, at.shop.branchId, demand));
    const ids = (at: { registrations: Json[] }) => at.registrations.map(idOf);
    // Its size isn't the one asked for: another product of the category, never the one asked for.
    expect(await eligible(only32.shop.branchId)).toBe(false);
    expect(await eligible(only32.shop.branchId, sent())).toBe(true);
    expect(await taken(only32, sent())).toEqual({ exact: [], others: ids(only32) });
    expect(await taken(exact, sent())).toEqual({ exact: ids(exact), others: [] });
    expect(await taken(both, sent())).toEqual({ exact: [ids(both)[1]], others: [ids(both)[0]] });
    // Whatever the category holds may be what the buyer's words mean.
    expect(await taken(both, words())).toEqual({ exact: ids(both).sort(), others: [] });
    // Beside it, only the category's own terms: none reaches the shops of one above, beside or that isn't there.
    const under = await catalog.category(`Écrans pliables ${tag}`, screens);
    const beside = await catalog.category(`Ventilateurs ${tag}`);
    for (const [categoryId, expected] of [
      [screens, true],
      [under, false],
      [beside, false],
      ["cat_nowhere", false],
      [null, false],
    ] as const) {
      expect(await eligible(only32.shop.branchId, words({ categoryId })), String(categoryId)).toBe(expected);
    }
    const nested = await catalog.family(under, `Écran pliable ${word("t")} ${tag}`, { attributes: [] });
    const folds = await catalog.variant(idOf(nested), `Pliable 43 ${word("v")} ${tag}`);
    const made = await seller(gounghin.id, [[folds, "new"]]);
    for (const categoryId of [screens, under])
      expect(await eligible(made.shop.branchId, words({ categoryId }))).toBe(true);
  });

  it("keeps every other term: the registration's, the zone's, the merchant's, the switch's and the demand's own", async () => {
    const demands = [sent(), words()];
    const reads = async (at: string, expected: boolean, more: Partial<Demand> = {}) => {
      for (const demand of demands) expect(await eligible(at, { ...demand, ...more })).toBe(expected);
    };
    const none = await seller(gounghin.id, []);
    const usedOnly = await seller(gounghin.id, [[hisense, "used"]]);
    const far = await seller(pissy.id, [[small, "new"]]);
    const at = await seller(gounghin.id, [[small, "new"]]);
    const registration = idOf(at.registrations[0] ?? {});
    await reads(none.shop.branchId, false);
    await reads(usedOnly.shop.branchId, false);
    await reads(usedOnly.shop.branchId, true, { condition: "either" });
    await reads(far.shop.branchId, false);
    await reads(at.shop.branchId, true);
    await reads(at.shop.branchId, false, { open: false });
    await change(at.shop, registration, "pause");
    await reads(at.shop.branchId, false);
    await change(at.shop, registration, "resume");
    await change(at.shop, registration, "set_availability", { availability: "unavailable" });
    await reads(at.shop.branchId, false);
    await change(at.shop, registration, "set_availability", { availability: "unknown" });
    await reads(at.shop.branchId, true);
    await verify(kit, at.shop.merchantId, "restricted", ["confirm_daily_prices"]);
    await reads(at.shop.branchId, false);
    await verify(kit, at.shop.merchantId, "approved", ALL_ACTIVITIES);
    await switched("requests", "branch", at.shop.branchId, false);
    await reads(at.shop.branchId, false);
    await switched("requests", "branch", at.shop.branchId, true);
    await reads(at.shop.branchId, true);
  });

  it("keeps the shops of the product itself, or of its family, when they're of another category than the one sent", async () => {
    const elsewhere = await catalog.category(`Projecteurs ${tag}`);
    const line = await catalog.family(elsewhere, `Projecteur ${word("t")} ${tag}`, { attributes: [] });
    const target = await catalog.variant(idOf(line), `Projecteur 43 ${word("v")} ${tag}`, { conditions: ["new"] });
    const duplicate = await catalog.variant(idOf(family), `Écran K ${word("v")} ${tag}`, { conditions: ["new"] });
    const at = await seller(gounghin.id, [[target, "new"]]);
    await mergeInto(duplicate, target);
    for (const entry of [target, duplicate, line])
      expect(await eligible(at.shop.branchId, sent({ entryId: idOf(entry), requirements: [] }))).toBe(true);
    expect(await eligible(at.shop.branchId, words())).toBe(false);
  });

  it("reaches nobody once its own product left the catalog, and goes on as the product it was merged into", async () => {
    const at = await seller(gounghin.id, [[small, "new"]]);
    const make = (title: string) =>
      catalog.variant(idOf(family), `${title} ${word("v")} ${tag}`, { attributes: [size(43)], conditions: ["new"] });
    const [duplicate, target, leaving] = [await make("Écran G"), await make("Écran H"), await make("Écran J")];
    const asks = (entry: Json) => sent({ entryId: idOf(entry), requirements: [] });
    await mergeInto(duplicate, target);
    expect(await eligible(at.shop.branchId, asks(duplicate))).toBe(true);
    await catalog.archive(idOf(leaving));
    expect(await eligible(at.shop.branchId, asks(leaving))).toBe(false);
    await catalog.archive(idOf(target));
    expect(await eligible(at.shop.branchId, asks(duplicate))).toBe(false);
  });
});

describe("cat §8.2: a buyer asks for a new Smart TV 43″ with Wi-Fi in Gounghin", () => {
  it("admits a Hisense 43″ with Wi-Fi registered new in Gounghin, its stock unknown", async () => {
    const { shop: at } = await seller(gounghin.id, [[hisense, "new"]]);
    expect(await eligible(at.branchId)).toBe(true);
  });

  it("refuses a TCL 43″ whose Wi-Fi isn't stated, until a version states it", async () => {
    const { shop: at } = await seller(gounghin.id, [[tcl, "new"]]);
    expect(await eligible(at.branchId)).toBe(false);
  });

  it("refuses an electronics shop with no television registered, though it sells the category (CAT-01)", async () => {
    const { shop: at } = await seller(gounghin.id, []);
    expect(await eligible(at.branchId)).toBe(false);
  });

  it("refuses a 32″ television only, and a television registered used only", async () => {
    const { shop: only32 } = await seller(gounghin.id, [[small, "new"]]);
    const { shop: usedOnly } = await seller(gounghin.id, [[hisense, "used"]]);
    expect(await eligible(only32.branchId)).toBe(false);
    expect(await eligible(usedOnly.branchId)).toBe(false);
  });

  it("refuses the exact television in another zone, unless the buyer adds that zone", async () => {
    const { shop: at } = await seller(pissy.id, [[hisense, "new"]]);
    expect(await eligible(at.branchId)).toBe(false);
    expect(await eligible(at.branchId, tv({ zoneIds: [gounghin.id, pissy.id] }))).toBe(true);
  });

  it("refuses a shop whose television is only a pending proposal (a submission grants nothing until registered)", async () => {
    const { shop: at } = await seller(gounghin.id, []);
    const proposed = await call(kit, "POST", "/v1/catalog/proposals", at.owner.access, {
      payload: {
        branch_id: at.branchId,
        proposed: {
          category_id: screens,
          product_name: "Smart TV 43 pouces",
          brand: "Hisense",
          pack: { count: 1 },
          specs: [],
        },
      },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(proposed.statusCode).toBe(201);
    expect(await eligible(at.branchId)).toBe(false);
  });

  it("refuses seller.registration_pending, its television proposed with consent and every attribute, until Studio matches it as described (CAT-04)", async () => {
    // slice 2d (cat §6.2): the consent is the shop's word to register it once approved; pending, it is
    // no registration, so nothing reaches the branch; the decision registers it in the same command.
    const { shop: at } = await seller(gounghin.id, []);
    const proposed = await call(kit, "POST", "/v1/catalog/proposals", at.owner.access, {
      payload: {
        branch_id: at.branchId,
        proposed: {
          category_id: screens,
          product_name: "Smart TV 43 pouces",
          brand: "Hisense",
          pack: { count: 1 },
          specs: [],
          attributes: [size(43), wifi(true)],
        },
        condition: "new",
        register_if_approved: true,
      },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(proposed.statusCode).toBe(201);
    expect(await eligible(at.branchId)).toBe(false);
    expect(await eligible(at.branchId, tv({ entryId: idOf(hisense), requirements: [] }))).toBe(false);
    const decided = await call(
      kit,
      "POST",
      `/v1/studio/catalog-proposals/${proposed.json<Json>()["id"] as string}/reviews`,
      admin.access,
      {
        payload: { outcome: "match", entry_id: idOf(hisense), as_described: true },
        headers: { "idempotency-key": randomUUID(), "if-match": '"1"' },
      },
    );
    expect(decided.statusCode).toBe(201);
    expect(decided.json<Json>()["registration"]).toMatchObject({ outcome: "registered" });
    expect(await eligible(at.branchId)).toBe(true);
    expect(await eligible(at.branchId, tv({ entryId: idOf(hisense), requirements: [] }))).toBe(true);
  });
});

describe("only an active, available registration of a compatible variant in a condition allowed (CAT-02, CAT-03)", () => {
  it("stops a paused registration granting, and grants again once it's resumed", async () => {
    const { shop: at, registrations } = await seller(gounghin.id, [[hisense, "new"]]);
    const id = registrations[0]?.["id"] as string;
    await change(at, id, "pause");
    expect(await eligible(at.branchId)).toBe(false);
    await change(at, id, "resume");
    expect(await eligible(at.branchId)).toBe(true);
  });

  it("stops a registration marked unavailable granting; available or unknown again grants", async () => {
    const { shop: at, registrations } = await seller(gounghin.id, [[hisense, "new"]]);
    const id = registrations[0]?.["id"] as string;
    await change(at, id, "set_availability", { availability: "unavailable" });
    expect(await eligible(at.branchId)).toBe(false);
    await change(at, id, "set_availability", { availability: "available" });
    expect(await eligible(at.branchId)).toBe(true);
    await change(at, id, "set_availability", { availability: "unknown" });
    expect(await eligible(at.branchId)).toBe(true);
  });

  it("stops a removed registration granting", async () => {
    const { shop: at, registrations } = await seller(gounghin.id, [[hisense, "new"]]);
    await change(at, registrations[0]?.["id"] as string, "remove");
    expect(await eligible(at.branchId)).toBe(false);
  });

  it("reads a requirement by its comparison: a 55″ meets at least 43, not at most 43 nor exactly 43", async () => {
    const { shop: at } = await seller(gounghin.id, [[big, "new"]]);
    const screen = (comparison: "equal" | "at_least" | "at_most") =>
      tv({
        requirements: [{ type: "number", key: "ecran_pouces", value: 43, comparison, importance: "required" }],
      });
    expect(await eligible(at.branchId, screen("at_least"))).toBe(true);
    expect(await eligible(at.branchId, screen("at_most"))).toBe(false);
    expect(await eligible(at.branchId, screen("equal"))).toBe(false);
  });

  it("filters on a required requirement alone: a preferred Wi-Fi admits the TCL whose Wi-Fi isn't stated", async () => {
    const { shop: at } = await seller(gounghin.id, [[tcl, "new"]]);
    const preferred = tv({
      requirements: [
        { type: "number", key: "ecran_pouces", value: 43, comparison: "at_least", importance: "required" },
        { type: "boolean", key: "wifi", value: true, importance: "preferred" },
      ],
    });
    expect(await eligible(at.branchId, preferred)).toBe(true);
    expect(await eligible(at.branchId, tv({ requirements: [wantsNoWifi()] }))).toBe(false);
  });

  it("accepts a used registration for a buyer who takes either condition or used, never for new", async () => {
    const { shop: at } = await seller(gounghin.id, [[hisense, "used"]]);
    expect(await eligible(at.branchId, tv({ condition: "either" }))).toBe(true);
    expect(await eligible(at.branchId, tv({ condition: "used" }))).toBe(true);
    expect(await eligible(at.branchId, tv({ condition: "new" }))).toBe(false);
  });

  it("asks the variant's latest published version: a condition it dropped, or an attribute it no longer states, grants nothing", async () => {
    const used = await catalog.variant(idOf(family), `Hisense 43 B ${word("v")} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new", "used"],
    });
    const { shop: at } = await seller(gounghin.id, [
      [used, "new"],
      [used, "used"],
    ]);
    expect(await eligible(at.branchId, tv({ condition: "used" }))).toBe(true);
    await republish(idOf(used), { conditions: ["new"] });
    expect(await eligible(at.branchId, tv({ condition: "used" }))).toBe(false);
    expect(await eligible(at.branchId, tv({ condition: "either" }))).toBe(true);
    await republish(idOf(used), { attributes: [size(43)] });
    expect(await eligible(at.branchId, tv({ condition: "either" }))).toBe(false);
  });
});

describe("the identity a demand names", () => {
  it("admits, for an exact variant, only that variant's registrations", async () => {
    const { shop: right } = await seller(gounghin.id, [[hisense, "new"]]);
    const { shop: other } = await seller(gounghin.id, [[big, "new"]]);
    const exact = tv({ entryId: idOf(hisense), requirements: [] });
    expect(await eligible(right.branchId, exact)).toBe(true);
    expect(await eligible(other.branchId, exact)).toBe(false);
    // The family admits both, as the requirements allow.
    expect(await eligible(other.branchId, tv({ requirements: [] }))).toBe(true);
  });

  it("stops an archived variant's registrations granting, and an archived family's demand reaching anyone", async () => {
    const leaving = await catalog.variant(idOf(family), `Hisense 43 C ${word("v")} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new"],
    });
    const { shop: at } = await seller(gounghin.id, [[leaving, "new"]]);
    expect(await eligible(at.branchId)).toBe(true);
    await catalog.archive(idOf(leaving));
    expect(await eligible(at.branchId)).toBe(false);
    expect(await eligible(at.branchId, tv({ entryId: idOf(leaving), requirements: [] }))).toBe(false);

    const gone = await catalog.family(screens, `Smart TV archivée ${word("t")} ${tag}`, { attributes: [] });
    const kept = await catalog.variant(idOf(gone), `Écranor 43 ${word("v")} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new"],
    });
    const { shop: holder } = await seller(gounghin.id, [[kept, "new"]]);
    expect(await eligible(holder.branchId, tv({ entryId: idOf(gone) }))).toBe(true);
    // The same television in every attribute, of another family in the same category: the first family's
    // demand never reaches it (no category-only fallback; CAT-01, cat §8.3).
    expect(await eligible(holder.branchId)).toBe(false);
    await catalog.archive(idOf(gone));
    // FQ78: its variants stay published and keep their own demand; the family's own demand reaches no one.
    expect(await eligible(holder.branchId, tv({ entryId: idOf(gone) }))).toBe(false);
    expect(await eligible(holder.branchId, tv({ entryId: idOf(kept), requirements: [] }))).toBe(true);
  });

  it("reads a merged variant as the variant it became, whose registrations, moved or its own, grant", async () => {
    const duplicate = await catalog.variant(idOf(family), `Hisense 43 D ${word("v")} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new"],
    });
    const target = await catalog.variant(idOf(family), `Hisense 43 E ${word("v")} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new"],
    });
    const { shop: moved } = await seller(gounghin.id, [[duplicate, "new"]]);
    const { shop: own } = await seller(gounghin.id, [[target, "new"]]);
    const asked = tv({ entryId: idOf(duplicate), requirements: [] });
    expect(await eligible(moved.branchId, asked)).toBe(true);
    expect(await eligible(own.branchId, asked)).toBe(false);
    await mergeInto(duplicate, target);
    expect(await eligible(moved.branchId, asked)).toBe(true);
    expect(await eligible(own.branchId, asked)).toBe(true);
  });

  it("follows merges one after another to the variant the first became", async () => {
    const [first, second, last] = await Promise.all(
      ["F", "G", "H"].map((letter) =>
        catalog.variant(idOf(family), `Hisense 43 ${letter} ${word("v")} ${tag}`, {
          attributes: [size(43), wifi(true)],
          conditions: ["new"],
        }),
      ),
    );
    if (first === undefined || second === undefined || last === undefined) throw new Error("eligibility: no variants");
    const { shop: at } = await seller(gounghin.id, [[last, "new"]]);
    const asked = tv({ entryId: idOf(first), requirements: [] });
    expect(await eligible(at.branchId, asked)).toBe(false);
    await mergeInto(first, second);
    expect(await eligible(at.branchId, asked)).toBe(false);
    await mergeInto(second, last);
    expect(await eligible(at.branchId, asked)).toBe(true);
  });

  it("grants nothing for an id that names no entry, a draft, or a demand that isn't open", async () => {
    const { shop: at } = await seller(gounghin.id, [[hisense, "new"]]);
    const draft = await catalog.familyDraft(screens, `Brouillon ${word("d")} ${tag}`);
    expect(await eligible(at.branchId, tv({ entryId: "fam_nothing" }))).toBe(false);
    expect(await eligible(at.branchId, tv({ entryId: idOf(draft) }))).toBe(false);
    expect(await eligible(at.branchId, tv({ open: false }))).toBe(false);
    expect(await eligible("brn_nothing")).toBe(false);
  });
});

describe("the branch's side, each term turned off one at a time", () => {
  it("refuses an address added since its shop's file was sent until its own check is approved, whatever it registered (FQ146)", async () => {
    const { shop: at } = await seller(gounghin.id, [[hisense, "new"]]);
    const later = { ...at, branchId: await addLater(kit, at, gounghin.id, `Annexe ${word("a")}`) };
    await register(later, [[hisense, "new"]]);
    expect(await eligible(later.branchId)).toBe(false);
    for (const state of ["submitted", "needs_information", "rejected"]) {
      await kit.sql
        .begin(async (tx) => {
          await tx`
          INSERT INTO app.branch_check (branch_id, merchant_id, state, requested_items, reason, submitted_at, decided_at,
                                        version, created_at, updated_at)
          SELECT id, merchant_id, ${state}, ${tx.json(state === "needs_information" ? ["branch_photo"] : [])},
                 ${state === "submitted" ? null : "Motif"}, created_at,
                 ${state === "submitted" ? null : tx`created_at`}, 1, created_at, created_at
          FROM app.branch WHERE id = ${later.branchId}`;
          expect(await isEligible(tx, later.branchId, tv()), state).toBe(false);
          throw new Rollback();
        })
        .catch((error: unknown) => {
          if (!(error instanceof Rollback)) throw error;
        });
    }
    await checkApproved(kit, later.branchId);
    expect(await eligible(later.branchId)).toBe(true);
    // The first address never waited for it.
    expect(await eligible(at.branchId)).toBe(true);
  });

  it("refuses a merchant whose verification doesn't permit answering requests", async () => {
    const { shop: at } = await seller(gounghin.id, [[hisense, "new"]]);
    const cases: [string, string[], boolean][] = [
      ["draft", [], false],
      ["submitted", [], false],
      ["needs_information", [], false],
      ["rejected", [], false],
      ["restricted", ["confirm_daily_prices", "offer_plans"], false],
      ["approved", ["confirm_daily_prices"], false],
      ["restricted", ["answer_requests"], true],
      ["approved", ALL_ACTIVITIES, true],
    ];
    for (const [status, activities, expected] of cases) {
      await verify(kit, at.merchantId, status, activities);
      expect(await eligible(at.branchId), `${status} ${activities.join(",")}`).toBe(expected);
    }
  });

  it("refuses a branch where requests are switched off at the branch, its merchant or its zone, or suspended", async () => {
    for (const scope of ["branch", "merchant", "zone"] as const) {
      const { shop: at } = await seller(scope === "zone" ? await freshZone() : gounghin.id, [[hisense, "new"]]);
      const zone = (await kit.sql<{ zone_id: string }[]>`SELECT zone_id FROM app.branch WHERE id = ${at.branchId}`)[0];
      const scopeId = { branch: at.branchId, merchant: at.merchantId, zone: zone?.zone_id ?? "" }[scope];
      const demand = tv({ zoneIds: [zone?.zone_id ?? ""] });
      expect(await eligible(at.branchId, demand), scope).toBe(true);
      await switched("requests", scope, scopeId, false);
      expect(await eligible(at.branchId, demand), scope).toBe(false);
      await switched("requests", scope, scopeId, true);
      expect(await eligible(at.branchId, demand), scope).toBe(true);
    }
    // Another feature switched off leaves requests open; every feature off is a suspended branch.
    const { shop: suspended } = await seller(gounghin.id, [[hisense, "new"]]);
    await switched("daily_prices", "branch", suspended.branchId, false);
    expect(await eligible(suspended.branchId)).toBe(true);
    for (const key of FEATURES.filter((feature) => feature !== "daily_prices"))
      await switched(key, "branch", suspended.branchId, false);
    expect(await eligible(suspended.branchId)).toBe(false);
  });

  it("asks, for a price asked for, Le Prix du Jour's switch and activity, and nothing else that differs", async () => {
    const { shop: at } = await seller(gounghin.id, [[hisense, "new"]]);
    const price = (overrides: Partial<Demand> = {}): Demand => ({
      ...priceDemand(idOf(hisense), [gounghin.id], true),
      ...overrides,
    });
    // The city's requests are open, and its Prix du Jour isn't (T66).
    expect(await eligible(at.branchId)).toBe(true);
    expect(await eligible(at.branchId, price())).toBe(false);
    await switched("daily_prices", "locality", city.id, true);
    await switched("requests", "branch", at.branchId, false);
    expect(await eligible(at.branchId, price())).toBe(true);
    expect(await eligible(at.branchId)).toBe(false);
    const cases: [string, string[], boolean][] = [
      ["submitted", [], false],
      ["restricted", ["answer_requests", "offer_plans"], false],
      ["restricted", ["confirm_daily_prices"], true],
    ];
    for (const [status, activities, expected] of cases) {
      await verify(kit, at.merchantId, status, activities);
      expect(await eligible(at.branchId, price()), `${status} ${activities.join(",")}`).toBe(expected);
    }
    // Everything else is asked alike: the zone, the condition, the variant, and that the demand is open.
    expect(await eligible(at.branchId, price({ zoneIds: [pissy.id] }))).toBe(false);
    expect(await eligible(at.branchId, price({ condition: "used" }))).toBe(false);
    expect(await eligible(at.branchId, price({ entryId: idOf(tcl) }))).toBe(false);
    expect(await eligible(at.branchId, price({ open: false }))).toBe(false);
    // A feature the predicate doesn't know admits nobody.
    const [unknown] = await kit.sql<{ eligible: boolean | null }[]>`
      SELECT app.eligible(${at.branchId}, ${idOf(hisense)}, '[]'::jsonb, 'new', ARRAY[${gounghin.id}]::text[], true,
                          'paid_joins') AS eligible`;
    expect(unknown?.eligible).not.toBe(true);
  });

  it("refuses a branch in a city whose requests were never opened", async () => {
    const closed = await places.locality(true);
    const zone = await places.zone(closed.id, true);
    const { shop: at } = await seller(zone.id, [[hisense, "new"]]);
    expect(await eligible(at.branchId, tv({ zoneIds: [zone.id] }))).toBe(false);
  });

  it("refuses a branch whose zone is archived or whose city is closed", async () => {
    const zoneId = await freshZone();
    const { shop: at } = await seller(zoneId, [[hisense, "new"]]);
    const demand = tv({ zoneIds: [zoneId] });
    expect(await eligible(at.branchId, demand)).toBe(true);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zoneId}`;
    expect(await eligible(at.branchId, demand)).toBe(false);
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${zoneId}`;
    expect(await eligible(at.branchId, demand)).toBe(true);
    await kit.sql`UPDATE app.locality SET active = false WHERE id = ${city.id}`;
    try {
      expect(await eligible(at.branchId, demand)).toBe(false);
    } finally {
      await kit.sql`UPDATE app.locality SET active = true WHERE id = ${city.id}`;
    }
  });

  it("lists every eligible branch in the demand's zones, in code-point order, and no other", async () => {
    const zoneId = await freshZone();
    const one = await seller(zoneId, [[hisense, "new"]]);
    const two = await seller(zoneId, [[big, "new"]]);
    await seller(zoneId, [[tcl, "new"]]);
    await seller(zoneId, [[small, "new"]]);
    const unapproved = await seller(zoneId, [[hisense, "new"]]);
    await verify(kit, unapproved.shop.merchantId, "submitted");
    const listed = await kit.sql.begin((tx) => eligibleBranches(tx, tv({ zoneIds: [zoneId] })));
    expect(listed).toEqual([one.shop.branchId, two.shop.branchId].sort(codePoints));
  });
});

describe("a Plan d'achat's demand (buying_plans; spec §8; cat §10; ADR-111)", () => {
  const AT = "2026-12-02T08:40:00Z";
  const LATER = "2026-12-02T09:40:00Z";
  interface Wanted {
    readonly entry: Json;
    readonly condition?: "new" | "used" | "either";
    readonly details?: readonly Json[];
    readonly zones?: readonly string[];
    readonly closed?: boolean;
  }
  /**
   * Whether the predicate admits `branchId` to a plan of these terms, which is planted, read and taken back. The plans a
   * shop's list reads, the one its page opens and the registrations it matches say the same.
   */
  async function wanted(branchId: string, plan: Wanted): Promise<boolean> {
    const { entry, condition = "new", details = [], zones = [gounghin.id], closed = false } = plan;
    const [id, other] = [randomId("pa"), randomId("pa")];
    let admitted: boolean | undefined;
    await kit.sql
      .begin(async (tx) => {
        const creator = randomId("usr");
        await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${creator}, 1, ${AT}, ${AT})`;
        // Another of the same terms in no zone of the shop's, which the list must leave out.
        for (const [one, at] of [
          [id, zones],
          [other, [pissy.id]],
        ] as const) {
          await tx`
            INSERT INTO app.buying_plan (id, creator_id, creator_name, locality_id, entry_id, entry_version, details,
                                         condition, desired_xof, started_at, ends_at, state, ended_at)
            SELECT ${one}, ${creator}, 'Ben', locality_id, ${idOf(entry)}, 1, ${tx.json(details)}, ${condition},
                   110000, ${AT}, ${AT}::timestamptz + interval '30 days', 'open', NULL
            FROM app.zone WHERE id = ${at[0]}`;
          for (const [position, zone] of at.entries())
            await tx`INSERT INTO app.buying_plan_zone (buying_plan_id, zone_id, locality_id, position)
                     SELECT ${one}, id, locality_id, ${position} FROM app.zone WHERE id = ${zone}`;
        }
        if (closed) await tx`UPDATE app.buying_plan SET state = 'closed', ended_at = ${LATER} WHERE id = ${id}`;
        admitted = await isEligible(tx, branchId, {
          ...{ feature: "buying_plans", entryId: idOf(entry), condition, zoneIds: [...zones], open: !closed },
          requirements: details.map((detail) => ({ ...detail, importance: "required" }) as DemandRequirement),
        });
        expect((await buyingPlanMatches(tx, branchId, id, LATER)).length > 0).toBe(admitted);
        const all = await tx<{ id: string }[]>`SELECT p.id FROM ${admittedBuyingPlans(tx, branchId, LATER)} p`;
        expect(all.map((row) => row.id)).toEqual(admitted ? [id] : []);
        const one = await tx<{ id: string }[]>`SELECT p.id FROM ${admittedBuyingPlans(tx, branchId, LATER, id)} p`;
        expect(one.map((row) => row.id)).toEqual(admitted ? [id] : []);
        expect(await tx`SELECT p.id FROM ${admittedBuyingPlans(tx, branchId, LATER, other)} p`).toHaveLength(0);
        throw new Rollback();
      })
      .catch((error: unknown) => {
        if (!(error instanceof Rollback)) throw error;
      });
    if (admitted === undefined) throw new Error("eligibility: the plan wasn't read");
    return admitted;
  }
  beforeAll(() => switched("buying_plans", "locality", city.id, true));

  it("reaches the shops that list the product it names, or one of its family with each detail asked", async () => {
    const at = (await seller(gounghin.id, [[hisense, "new"]])).shop.branchId;
    const inch = (value: number, comparison: string): Json => ({
      ...{ type: "number", key: "ecran_pouces", value, comparison },
    });
    for (const [plan, expected] of [
      [{ entry: hisense }, true],
      [{ entry: tcl }, false],
      [{ entry: family }, true],
      [{ entry: family, details: [inch(43, "at_least"), wifi(true)] }, true],
      [{ entry: family, details: [inch(55, "at_least")] }, false],
      [{ entry: family, details: [wifi(false)] }, false],
      [{ entry: hisense, condition: "used" }, false],
      [{ entry: hisense, condition: "either" }, true],
      [{ entry: hisense, zones: [pissy.id, gounghin.id] }, true],
      [{ entry: hisense, zones: [pissy.id] }, false],
      [{ entry: hisense, closed: true }, false],
    ] as [Wanted, boolean][])
      expect(await wanted(at, plan), JSON.stringify(plan)).toBe(expected);
    // Its category's shops aren't reached without a product it takes (T65).
    const elsewhere = (await seller(gounghin.id, [[big, "new"]])).shop.branchId;
    expect(await wanted(elsewhere, { entry: hisense })).toBe(false);
    expect(await wanted((await seller(gounghin.id, [])).shop.branchId, { entry: family })).toBe(false);
  });

  it("asks Plans d'achat's own switch, and the activity Plans d'offre ask for", async () => {
    const { shop: at, registrations } = await seller(gounghin.id, [[hisense, "new"]]);
    const asked = { entry: hisense };
    for (const key of ["requests", "daily_prices", "offer_plans"]) await switched(key, "branch", at.branchId, false);
    expect(await wanted(at.branchId, asked)).toBe(true);
    await switched("buying_plans", "branch", at.branchId, false);
    expect(await wanted(at.branchId, asked)).toBe(false);
    await switched("buying_plans", "branch", at.branchId, true);
    for (const [status, activities, expected] of [
      ["submitted", [], false],
      ["restricted", ["answer_requests", "confirm_daily_prices"], false],
      ["restricted", ["offer_plans"], true],
    ] as [string, string[], boolean][]) {
      await verify(kit, at.merchantId, status, activities);
      expect(await wanted(at.branchId, asked), `${status} ${activities.join(",")}`).toBe(expected);
    }
    const line = idOf(registrations[0] ?? {});
    await change(at, line, "set_availability", { availability: "unavailable" });
    expect(await wanted(at.branchId, asked)).toBe(false);
    await change(at, line, "set_availability", { availability: "available" });
    expect(await wanted(at.branchId, asked)).toBe(true);
    await change(at, line, "pause");
    expect(await wanted(at.branchId, asked)).toBe(false);
  });

  it("follows its product through merges one after another, and stops with a product that left the catalog", async () => {
    const make = (title: string) =>
      catalog.variant(idOf(family), `${title} ${word("v")} ${tag}`, { attributes: [size(43)], conditions: ["new"] });
    const [first, second, third, leaving] = [
      await make("Écran P"),
      await make("Écran Q"),
      await make("Écran R"),
      await make("Écran S"),
    ];
    const { shop: at } = await seller(gounghin.id, [
      [first, "new"],
      [leaving, "new"],
    ]);
    await mergeInto(first, second);
    await mergeInto(second, third);
    for (const entry of [first, second, third, family]) expect(await wanted(at.branchId, { entry })).toBe(true);
    await catalog.archive(idOf(leaving));
    expect(await wanted(at.branchId, { entry: leaving })).toBe(false);
  });
});

describe("the requirements' rule (app.meets_requirements)", () => {
  const meets = async (attributes: Json[], requirements: Json[]) =>
    (
      await kit.sql<{ meets: boolean }[]>`
        SELECT app.meets_requirements(${kit.sql.json(attributes)}, ${kit.sql.json(requirements)}) AS meets`
    )[0]?.meets;
  const required = (requirement: Json) => ({ importance: "required", ...requirement });

  it("meets a choice or a yes-or-no only when equal, and a number by its comparison", async () => {
    const stated = [
      { type: "choice", key: "resolution", value: "uhd_4k" },
      { type: "boolean", key: "wifi", value: true },
      { type: "number", key: "ecran_pouces", value: 43 },
    ];
    expect(await meets(stated, [required({ type: "choice", key: "resolution", value: "uhd_4k" })])).toBe(true);
    expect(await meets(stated, [required({ type: "choice", key: "resolution", value: "full_hd" })])).toBe(false);
    expect(await meets(stated, [required({ type: "boolean", key: "wifi", value: true })])).toBe(true);
    expect(await meets(stated, [required({ type: "boolean", key: "wifi", value: false })])).toBe(false);
    const screen = (comparison: string, value: number) =>
      meets(stated, [required({ type: "number", key: "ecran_pouces", value, comparison })]);
    expect([await screen("equal", 43), await screen("equal", 42.5)]).toEqual([true, false]);
    expect([await screen("at_least", 43), await screen("at_least", 44)]).toEqual([true, false]);
    expect([await screen("at_most", 43), await screen("at_most", 42)]).toEqual([true, false]);
  });

  it("never meets one with a value not stated, of another type, or with a comparison it doesn't know", async () => {
    const stated = [{ type: "number", key: "ecran_pouces", value: 43 }];
    // A value whose stated type isn't the requirement's, even with the same text.
    const misstated = [{ type: "number", key: "taille", value: "grand" }];
    expect(await meets(misstated, [required({ type: "choice", key: "taille", value: "grand" })])).toBe(false);
    expect(await meets(stated, [required({ type: "boolean", key: "wifi", value: true })])).toBe(false);
    expect(await meets(stated, [required({ type: "choice", key: "ecran_pouces", value: "grand" })])).toBe(false);
    expect(await meets(stated, [required({ type: "number", key: "ecran_pouces", value: 43 })])).toBe(false);
    expect(
      await meets(stated, [required({ type: "number", key: "ecran_pouces", value: 43, comparison: "about" })]),
    ).toBe(false);
    expect(await meets(stated, [{ type: "boolean", key: "wifi", value: true }])).toBe(false);
  });

  it("filters on no preferred requirement, and meets an empty list", async () => {
    expect(await meets([], [])).toBe(true);
    expect(await meets([], [{ type: "boolean", key: "wifi", value: true, importance: "preferred" }])).toBe(true);
  });
});

describe("the counts the buyer sees (countCatalogRegistrations; ai §7.3; T73)", () => {
  let radios: Json;
  let near: Json;
  let used: Json;
  let shopper: { access: string; id: string };
  let zoneId: string;
  let extra: string;

  const counts = (token: string | undefined, payload: Json) =>
    call(kit, "POST", "/v1/catalog/counts", token, { payload });

  beforeAll(async () => {
    zoneId = await freshZone();
    extra = await freshZone();
    radios = await catalog.family(screens, `Téléviseur compté ${word("t")} ${tag}`, { attributes: [] });
    near = await catalog.variant(idOf(radios), `Écranor 43 compté ${word("v")} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new", "used"],
    });
    used = await catalog.variant(idOf(radios), `Écranor 32 compté ${word("v")} ${tag}`, {
      attributes: [size(32)],
      conditions: ["new", "used"],
    });
    // In the buyer's zone: two branches with the 43″ (one new, one used), one with the 32″ used, one
    // paused, one unavailable, one unapproved, and one with the same 43″ of another family in the same
    // category, which the family's count leaves out (CAT-01); in the added zone, one more with the 43″.
    const otherFamily = await catalog.family(screens, `Téléviseur voisin ${word("t")} ${tag}`, { attributes: [] });
    const alike = await catalog.variant(idOf(otherFamily), `Écranor 43 voisin ${word("v")} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new"],
    });
    await seller(zoneId, [[alike, "new"]]);
    await seller(zoneId, [[near, "new"]]);
    await seller(zoneId, [[near, "used"]]);
    await seller(zoneId, [[used, "used"]]);
    const paused = await seller(zoneId, [[near, "new"]]);
    await change(paused.shop, paused.registrations[0]?.["id"] as string, "pause");
    const off = await seller(zoneId, [[near, "new"]]);
    await change(off.shop, off.registrations[0]?.["id"] as string, "set_availability", { availability: "unavailable" });
    const unapproved = await seller(zoneId, [[near, "new"]]);
    await verify(kit, unapproved.shop.merchantId, "submitted");
    await seller(extra, [[near, "new"]]);
    shopper = await buyer(kit);
    const me = (await call(kit, "GET", "/v1/me", shopper.access)).json<Json>();
    const zones = await call(kit, "PUT", "/v1/me/zones", shopper.access, {
      payload: { locality_id: city.id, zone_ids: [zoneId] },
      headers: { "if-match": `"${String(me["version"])}"` },
    });
    if (zones.statusCode !== 200) throw new Error(`eligibility: Mes zones answered ${zones.body}`);
  });

  it("counts, per entry, the branches in Mes zones the predicate admits for it, whatever the condition", async () => {
    const answer = await counts(shopper.access, { entry_ids: [idOf(radios), idOf(near), idOf(used)] });
    expect(answer.statusCode).toBe(200);
    const body = answer.json<Json>();
    expect(body["items"]).toEqual([
      { entry_id: idOf(radios), registrations: 3 },
      { entry_id: idOf(near), registrations: 2 },
      { entry_id: idOf(used), registrations: 1 },
    ]);
    expect(Object.keys(body).sort()).toEqual(["items", "server_time"]);
  });

  it("agrees with the predicate's own list for a demand that requires nothing and takes either condition", async () => {
    for (const entry of [radios, near, used]) {
      const listed = await kit.sql.begin((tx) =>
        eligibleBranches(tx, {
          entryId: idOf(entry),
          requirements: [],
          condition: "either",
          zoneIds: [zoneId],
          open: true,
        }),
      );
      const answer = await counts(shopper.access, { entry_ids: [idOf(entry)] });
      expect((answer.json<Json>()["items"] as Json[])[0]?.["registrations"]).toBe(listed.length);
    }
  });

  it("adds the zones a request would add, and refuses one that isn't active", async () => {
    const added = await counts(shopper.access, { entry_ids: [idOf(near)], extra_zone_ids: [extra] });
    expect(added.json<Json>()["items"]).toEqual([{ entry_id: idOf(near), registrations: 3 }]);
    const archived = await places.zone(city.id, false);
    for (const zone of [archived.id, "zon_nothing"]) {
      const refused = await counts(shopper.access, { entry_ids: [idOf(near)], extra_zone_ids: [zone] });
      expect(refused.statusCode).toBe(422);
      expect(refused.json<Json>()).toMatchObject({ code: "ZONE_NOT_ACTIVE", param: "extra_zone_ids" });
    }
  });

  it("counts zero for an id that names no published entry, a draft, an archived or a merged one, alike (T7)", async () => {
    const draft = await catalog.variantDraft(idOf(radios), `Brouillon compté ${word("d")} ${tag}`);
    const archived = await catalog.variant(idOf(radios), `Archivé compté ${word("v")} ${tag}`, {
      attributes: [size(43)],
      conditions: ["new"],
    });
    await seller(zoneId, [[archived, "new"]]);
    await catalog.archive(idOf(archived));
    // A merged variant counts zero too, its registrations counted under the variant it became: the app
    // reads `merged_into` on the entry and asks again.
    const [twin, heir] = [
      await catalog.variant(idOf(radios), `Jumeau compté ${word("v")} ${tag}`, {
        attributes: [size(43)],
        conditions: ["new"],
      }),
      await catalog.variant(idOf(radios), `Héritier compté ${word("v")} ${tag}`, {
        attributes: [size(43)],
        conditions: ["new"],
      }),
    ];
    await seller(zoneId, [[twin, "new"]]);
    await mergeInto(twin, heir);
    const answer = await counts(shopper.access, {
      entry_ids: ["var_nothing", idOf(draft), idOf(archived), idOf(twin), idOf(heir)],
    });
    expect(answer.json<Json>()["items"]).toEqual([
      { entry_id: "var_nothing", registrations: 0 },
      { entry_id: idOf(draft), registrations: 0 },
      { entry_id: idOf(archived), registrations: 0 },
      { entry_id: idOf(twin), registrations: 0 },
      { entry_id: idOf(heir), registrations: 1 },
    ]);
  });

  it("counts only the caller's own zones: another buyer with none sees zero, a guest is refused", async () => {
    const other = await buyer(kit);
    const answer = await counts(other.access, { entry_ids: [idOf(near)] });
    expect(answer.json<Json>()["items"]).toEqual([{ entry_id: idOf(near), registrations: 0 }]);
    expect((await counts(undefined, { entry_ids: [idOf(near)] })).statusCode).toBe(401);
  });
});

/** A new active zone in the test's city. */
async function freshZone(): Promise<string> {
  return (await places.zone(city.id, true, `Zone ${word("z")} ${tag}`)).id;
}

/** A requirement no television here states: Wi-Fi absent. */
function wantsNoWifi(): Demand["requirements"][number] {
  return { type: "boolean", key: "wifi", value: false, importance: "required" };
}

function codePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
