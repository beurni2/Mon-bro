// Shops' missing products, slice 2d's first part (proposeVariant with its condition, reference,
// attributes and consent; getCatalogProposal, answerCatalogProposal, withdrawCatalogProposal,
// listStudioCatalogSubmissions, decideCatalogSubmission, and Stage 1's decideCatalogProposal on a
// consented proposal; cat §6.1, §6.2; FQ54, FQ79; CAT-04; ADR-053; T7, T24, T54, T65;
// docs/plans/stage-2-submissions.md section 7): each state's moves and refusals, the version and the
// replay, who may, the consent's registration made once and each failing term in turn, Studio's queue,
// and the decision racing the shop's withdrawal, a revocation and an archive on real connections.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { addBranch, comparable, plantUpload, shop, staff, type Person, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "./published.ts";

const kit = makeKit();
const places = new Places(kit);
let tag: string;
let admin: { access: string; id: string };
let catalog: Catalog;
let screens: string;
let bare: string;
let family: Json;
let boutique: Shop;
let annexe: string;
let manager: Person;
let clerk: Person;
let cashier: Person;
let annexeClerk: Person;
let rival: Shop;

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  screens = await catalog.category(`Écrans ${tag}`);
  bare = (await places.category(true, undefined, `Sans schéma ${tag}`)).id;
  family = await catalog.family(screens, `Téléviseur ${word("t")} ${tag}`);
  boutique = await shop(kit, zone.id, [screens, bare]);
  annexe = await addBranch(kit, boutique, zone.id, `Annexe ${tag}`);
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
  clerk = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
  cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
  annexeClerk = await staff(kit, boutique.merchantId, annexe, "sales_clerk");
  rival = await shop(kit, zone.id, [screens]);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const idOf = (value: Json) => value["id"] as string;
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const quoted = (version: number) => `"${String(version)}"`;

const described = (overrides: Json = {}): Json => ({
  category_id: screens,
  product_name: `Smart TV Télésahel ${word("s")}`,
  brand: "Télésahel",
  model: "43TS",
  gtin: "6001234567890",
  pack: { count: 1 },
  specs: [],
  attributes: [size(43)],
  ...overrides,
});

/** A description Stage 1's fields hold whole: no model, barcode or attribute (what Stage 1's accept can make). */
const stageOne = (productName: string): Json =>
  described({ product_name: productName, model: undefined, gtin: undefined, attributes: undefined });

/** A proposal from the boutique's branch by its clerk, used and consented unless `overrides` say otherwise; its answer. */
async function propose(overrides: Json = {}, token = clerk.access): Promise<Json> {
  const answer = await call(kit, "POST", "/v1/catalog/proposals", token, {
    payload: {
      branch_id: boutique.branchId,
      proposed: described(),
      condition: "used",
      register_if_approved: true,
      ...overrides,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`submissions: proposing answered ${answer.body}`);
  return answer.json<Json>();
}

function read(token: string | undefined, proposalId: string): Promise<LightMyRequestResponse> {
  return call(kit, "GET", `/v1/catalog/proposals/${proposalId}`, token);
}

function answerIt(
  token: string | undefined,
  proposalId: string,
  payload: Json,
  version: number | null,
  key: string | null = randomUUID(),
  branchId: string = boutique.branchId,
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/catalog/proposals/${proposalId}/answers`, token, {
    payload: { branch_id: branchId, ...payload },
    headers: {
      ...(key === null ? {} : { "idempotency-key": key }),
      ...(version === null ? {} : { "if-match": quoted(version) }),
    },
  });
}

function withdraw(
  token: string | undefined,
  proposalId: string,
  version: number | null,
  key: string | null = randomUUID(),
  branchId: string = boutique.branchId,
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/catalog/proposals/${proposalId}/withdrawal`, token, {
    payload: { branch_id: branchId },
    headers: {
      ...(key === null ? {} : { "idempotency-key": key }),
      ...(version === null ? {} : { "if-match": quoted(version) }),
    },
  });
}

function review(
  proposalId: string,
  payload: Json,
  version: number | null,
  key: string = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/studio/catalog-proposals/${proposalId}/reviews`, admin.access, {
    payload,
    headers: { "idempotency-key": key, ...(version === null ? {} : { "if-match": quoted(version) }) },
  });
}

/** A published variant of the test's family, allowing `conditions`; its id. */
async function variant(conditions: ("new" | "used")[] = ["new", "used"]): Promise<string> {
  return idOf(await catalog.variant(idOf(family), `Télésahel ${word("v")} ${tag}`, { conditions }));
}

/** The boutique branch's registrations of `variantId`, as the database has them. */
function registrations(variantId: string, branchId = boutique.branchId) {
  return kit.sql<{ id: string; condition: string; state: string }[]>`
    SELECT id, condition, state FROM app.branch_product WHERE branch_id = ${branchId} AND variant_id = ${variantId}`;
}

/** Runs `request` while another transaction holds `lock`, then writes `during` there and commits (as branch-products.test.ts's). */
async function whileHolding(
  lock: (tx: TransactionSql) => Promise<unknown>,
  request: () => Promise<LightMyRequestResponse>,
  during: (tx: TransactionSql) => Promise<void>,
): Promise<LightMyRequestResponse> {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(request());
    for (let look = 0; ; look += 1) {
      const [row] = await kit.sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
        WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
      if ((row?.waiting ?? 0) > 0) break;
      if (look === 250) throw new Error("submissions: the request never waited on the lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("submissions: the request didn't start");
  return answer;
}

describe("proposing, since slice 2d (proposeVariant)", () => {
  it("keeps the condition, the reference, the attributes labelled by their schema, and the consent", async () => {
    const proposal = await propose();
    expect(proposal).toMatchObject({
      status: "submitted",
      version: 1,
      condition: "used",
      consented_at: proposal["created_at"],
      exchanges: [],
      proposed: {
        brand: "Télésahel",
        model: "43TS",
        gtin: "6001234567890",
        attributes: [
          { type: "number", key: "ecran_pouces", label: "Écran", display: "43 pouces", on_card: true, value: 43 },
        ],
      },
    });
    expect(proposal).not.toHaveProperty("registration");
    const plain = await propose({ condition: undefined, register_if_approved: undefined });
    expect(plain["condition"]).toBe("new");
    expect(plain).not.toHaveProperty("consented_at");
  });

  it("refuses attributes its category's schema doesn't have, or a category without one", async () => {
    for (const attributes of [
      [{ type: "number", key: "poids", value: 3 }],
      [{ type: "boolean", key: "ecran_pouces", value: true }],
    ]) {
      const answer = await call(kit, "POST", "/v1/catalog/proposals", clerk.access, {
        payload: { branch_id: boutique.branchId, proposed: described({ attributes }) },
        headers: { "idempotency-key": randomUUID() },
      });
      expect(answer.statusCode).toBe(422);
      expect(answer.json<Json>()["param"]).toBe("proposed.attributes");
    }
    const bareAnswer = await call(kit, "POST", "/v1/catalog/proposals", clerk.access, {
      payload: { branch_id: boutique.branchId, proposed: described({ category_id: bare }) },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(bareAnswer.json<Json>()["param"]).toBe("proposed.attributes");
  });

  it("grants nothing while it waits: no registration at the branch, consent or not (T65)", async () => {
    const proposal = await propose();
    const rows = await kit.sql`SELECT 1 FROM app.branch_product WHERE branch_id = ${boutique.branchId}
                                 AND registered_at >= ${proposal["created_at"] as string}::timestamptz`;
    expect(rows).toHaveLength(0);
  });

  it("lists by branch and by status, a branch the caller doesn't read as nothing (T7)", async () => {
    const atAnnexe = await propose({ branch_id: annexe }, boutique.owner.access);
    const list = (query: string, token = boutique.owner.access) =>
      call(kit, "GET", `/v1/merchants/${boutique.merchantId}/catalog-proposals?limit=100&${query}`, token);
    const annexeItems = (await list(`branch_id=${annexe}`)).json<{ items: Json[] }>().items;
    expect(annexeItems.map(idOf)).toContain(idOf(atAnnexe));
    expect(annexeItems.every((item) => (item["branch"] as Json)["id"] === annexe)).toBe(true);
    const withdrawn = (await list("status=withdrawn")).json<{ items: Json[] }>().items;
    expect(withdrawn.every((item) => item["status"] === "withdrawn")).toBe(true);
    const hidden = await list(`branch_id=${annexe}`, clerk.access);
    const missing = await list("branch_id=brn_nothing_here", clerk.access);
    expect(hidden.statusCode).toBe(404);
    expect(comparable(hidden)).toEqual(comparable(missing));
  });
});

describe("Studio's request for information, and the shop's answer", () => {
  it("moves to the shop with what it reads, then back to Studio with the answer, one version up each", async () => {
    const proposal = await propose();
    const asked = await review(
      idOf(proposal),
      { outcome: "request_information", message: "Quelle est la taille de l’écran ?", reason: "Taille absente" },
      1,
    );
    expect(asked.statusCode).toBe(201);
    expect(asked.json<Json>()).toMatchObject({
      status: "needs_information",
      version: 2,
      exchanges: [
        {
          kind: "request",
          message: "Quelle est la taille de l’écran ?",
          reason: "Taille absente",
          by: { user_id: admin.id },
        },
      ],
    });
    // The shop reads the message, never who sent it or Studio's own note.
    const seen = (await read(clerk.access, idOf(proposal))).json<Json>();
    expect(seen["exchanges"]).toEqual([
      { kind: "request", message: "Quelle est la taille de l’écran ?", at: expect.any(String) as string },
    ]);
    expect(JSON.stringify(seen)).not.toContain("Taille absente");
    expect(JSON.stringify(seen)).not.toContain(admin.id);
    kit.clock.advance(60_000);
    // A photo is the manager's: a sales clerk uploads none (ADR-010), as with a proposal's.
    const photo = await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo");
    const corrected = described({ product_name: "Smart TV Télésahel 43TS 43 pouces" });
    const answered = await answerIt(
      manager.access,
      idOf(proposal),
      { message: "43 pouces, Smart TV.", proposed: corrected, photo_upload_ids: [photo] },
      2,
    );
    expect(answered.statusCode).toBe(201);
    const after = answered.json<Json>();
    expect(after).toMatchObject({
      status: "submitted",
      version: 3,
      proposed: { product_name: proposal["proposed"] && (proposal["proposed"] as Json)["product_name"] },
      current: { product_name: "Smart TV Télésahel 43TS 43 pouces" },
    });
    expect((after["photos"] as Json[]).map(idOf)).toEqual([photo]);
    expect((after["exchanges"] as Json[]).map((exchange) => exchange["kind"])).toEqual(["request", "answer"]);
    const studio = (
      await call(kit, "GET", `/v1/studio/catalog-proposals/${idOf(proposal)}`, admin.access)
    ).json<Json>();
    expect(studio).toMatchObject({
      status: "submitted",
      version: 3,
      current: { product_name: corrected["product_name"] },
    });
    const audits = await kit.sql<{ action: string; reason: string | null }[]>`
      SELECT action, reason FROM app.audit_event WHERE target_id = ${idOf(proposal)} ORDER BY occurred_at, action`;
    expect(audits).toEqual([
      { action: "catalog.request_information", reason: "Quelle est la taille de l’écran ?" },
      { action: "catalog_proposal.answer", reason: null },
    ]);
  });

  it("refuses an answer without If-Match, at a stale version, or to a proposal not waiting for one", async () => {
    const proposal = await propose();
    const message = { message: "Voici." };
    expect((await answerIt(clerk.access, idOf(proposal), message, 1)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    await review(idOf(proposal), { outcome: "request_information", message: "Photo de l’étiquette ?" }, 1);
    const missing = await answerIt(clerk.access, idOf(proposal), message, null);
    expect(missing.statusCode).toBe(422);
    expect(missing.json<Json>()["param"]).toBe("If-Match");
    const stale = await answerIt(clerk.access, idOf(proposal), message, 1);
    expect(stale.statusCode).toBe(409);
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    expect((await answerIt(clerk.access, idOf(proposal), message, 2)).statusCode).toBe(201);
  });

  it("answers a retry with the first answer, and a changed body with IDEMPOTENCY_MISMATCH (T54)", async () => {
    const proposal = await propose();
    await review(idOf(proposal), { outcome: "request_information", message: "Quel modèle ?" }, 1);
    const key = randomUUID();
    const first = await answerIt(clerk.access, idOf(proposal), { message: "43TS." }, 2, key);
    const again = await answerIt(clerk.access, idOf(proposal), { message: "43TS." }, 2, key);
    expect(again.body).toBe(first.body);
    const changed = await answerIt(clerk.access, idOf(proposal), { message: "50TS." }, 2, key);
    expect(codeOf(changed)).toBe("IDEMPOTENCY_MISMATCH");
    const rows = await kit.sql`SELECT 1 FROM app.catalog_proposal_exchange WHERE proposal_id = ${idOf(proposal)}`;
    expect(rows).toHaveLength(2);
  });

  it("checks a correction as a proposal is checked, and keeps the photos within four", async () => {
    const proposal = await propose();
    for (let at = 0; at < 3; at += 1) {
      await review(idOf(proposal), { outcome: "request_information", message: "Une photo ?" }, 1 + at * 2);
      const photo = await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo");
      expect(
        (await answerIt(manager.access, idOf(proposal), { message: "Voici.", photo_upload_ids: [photo] }, 2 + at * 2))
          .statusCode,
      ).toBe(201);
    }
    await review(idOf(proposal), { outcome: "request_information", message: "Encore ?" }, 7);
    const two = [
      await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo"),
      await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo"),
    ];
    const tooMany = await answerIt(manager.access, idOf(proposal), { message: "Deux.", photo_upload_ids: two }, 8);
    expect(tooMany.json<Json>()["param"]).toBe("photo_upload_ids");
    const phone = await answerIt(
      clerk.access,
      idOf(proposal),
      { message: "Voici.", proposed: described({ product_name: "TV appeler 70 12 34 56" }) },
      8,
    );
    expect(phone.json<Json>()["param"]).toBe("proposed.product_name");
    const attributes = await answerIt(
      clerk.access,
      idOf(proposal),
      { message: "Voici.", proposed: described({ attributes: [{ type: "number", key: "poids", value: 3 }] }) },
      8,
    );
    expect(attributes.json<Json>()["param"]).toBe("proposed.attributes");
    // The category stays the proposal's: its attributes follow its schema, and Studio groups within it.
    const elsewhere = await answerIt(
      clerk.access,
      idOf(proposal),
      { message: "Voici.", proposed: described({ category_id: bare, attributes: undefined }) },
      8,
    );
    expect(elsewhere.statusCode).toBe(422);
    expect(elsewhere.json<Json>()["param"]).toBe("proposed.category_id");
    expect((await read(clerk.access, idOf(proposal))).json<Json>()).toMatchObject({
      status: "needs_information",
      version: 8,
    });
  });
});

describe("withdrawing (withdrawCatalogProposal)", () => {
  it("takes back a proposal waiting for Studio or for the shop's answer, for good", async () => {
    const waiting = await propose();
    const taken = await withdraw(clerk.access, idOf(waiting), 1);
    expect(taken.statusCode).toBe(201);
    expect(taken.json<Json>()).toMatchObject({ status: "withdrawn", version: 2 });
    expect(codeOf(await withdraw(clerk.access, idOf(waiting), 2))).toBe("STATE_CONFLICT");
    // Studio, having read version 1, learns it moved; at version 2, that it's no longer waiting.
    const variantId = await variant();
    const decide = { outcome: "match", entry_id: variantId, as_described: true };
    expect((await review(idOf(waiting), decide, 1)).json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 2,
    });
    expect(codeOf(await review(idOf(waiting), decide, 2))).toBe("STATE_CONFLICT");
    const asked = await propose();
    await review(idOf(asked), { outcome: "request_information", message: "Quel modèle ?" }, 1);
    expect((await withdraw(manager.access, idOf(asked), 2)).json<Json>()["status"]).toBe("withdrawn");
  });
});

describe("who may read, answer and withdraw a proposal (T7, T20)", () => {
  it("lets the branch's staff read it, its catalog staff move it, and hides it from anyone else", async () => {
    const proposal = await propose();
    expect((await read(cashier.access, idOf(proposal))).statusCode).toBe(200);
    expect((await read(boutique.owner.access, idOf(proposal))).statusCode).toBe(200);
    const missingRead = await read(rival.owner.access, "cpr_nothing_here");
    const missingWithdraw = await withdraw(rival.owner.access, "cpr_nothing_here", 1);
    expect(missingRead.statusCode).toBe(404);
    for (const person of [annexeClerk, rival.owner, await buyer(kit)]) {
      expect(comparable(await read(person.access, idOf(proposal)))).toEqual(comparable(missingRead));
      expect(comparable(await withdraw(person.access, idOf(proposal), 1))).toEqual(comparable(missingWithdraw));
      // Without a key, the same: the header tells a stranger nothing.
      expect(comparable(await withdraw(person.access, idOf(proposal), 1, null))).toEqual(comparable(missingWithdraw));
    }
    const refused = await withdraw(cashier.access, idOf(proposal), 1);
    expect(refused.statusCode).toBe(403);
    expect(codeOf(refused)).toBe("FORBIDDEN");
    expect((await withdraw(clerk.access, idOf(proposal), 1, null)).json<Json>()["param"]).toBe("Idempotency-Key");
    expect((await read(clerk.access, idOf(proposal))).json<Json>()["status"]).toBe("submitted");
  });

  it("moves nothing from another branch than the proposal's own, even for its owner (T20)", async () => {
    // The owner holds both branches; a command sent from the annexe, the branch they switched to, names
    // the annexe, where the boutique's proposal isn't: NOT_FOUND, as a guessed id, and nothing moves.
    const proposal = await propose();
    const missing = await withdraw(boutique.owner.access, "cpr_nothing_here", 1, randomUUID(), annexe);
    expect(missing.statusCode).toBe(404);
    const elsewhere = await withdraw(boutique.owner.access, idOf(proposal), 1, randomUUID(), annexe);
    expect(comparable(elsewhere)).toEqual(comparable(missing));
    expect(comparable(await withdraw(boutique.owner.access, idOf(proposal), 1, null, annexe))).toEqual(
      comparable(missing),
    );
    await review(idOf(proposal), { outcome: "request_information", message: "Quel modèle ?" }, 1);
    const answered = await answerIt(
      boutique.owner.access,
      idOf(proposal),
      { message: "43TS." },
      2,
      randomUUID(),
      annexe,
    );
    expect(comparable(answered)).toEqual(comparable(missing));
    expect((await read(clerk.access, idOf(proposal))).json<Json>()).toMatchObject({
      status: "needs_information",
      version: 2,
    });
  });
});

describe("Studio's approval and match, with the shop's consent (decideCatalogSubmission; cat §6.2; CAT-04)", () => {
  it("registers the variant at the branch in the proposal's condition, once, a retry included", async () => {
    const variantId = await variant();
    const proposal = await propose();
    const key = randomUUID();
    const body = { outcome: "approve", entry_id: variantId, as_described: true, reason: "Fiche faite" };
    const first = await review(idOf(proposal), body, 1, key);
    expect(first.statusCode).toBe(201);
    const decided = first.json<Json>();
    const rows = await registrations(variantId);
    expect(rows).toEqual([{ id: expect.any(String) as string, condition: "used", state: "active" }]);
    expect(decided).toMatchObject({
      status: "accepted",
      version: 2,
      as_described: true,
      variant: { id: variantId },
      registration: { outcome: "registered", branch_product_id: rows[0]?.id },
    });
    const again = await review(idOf(proposal), body, 1, key);
    expect(again.body).toBe(first.body);
    expect(await registrations(variantId)).toHaveLength(1);
    // The shop reads what happened, never Studio's note on an approval.
    const seen = (await read(clerk.access, idOf(proposal))).json<Json>();
    expect(seen["registration"]).toEqual({ outcome: "registered", branch_product_id: rows[0]?.id });
    expect(seen).not.toHaveProperty("reason");
    const events = await kit.sql<{ event_type: string }[]>`
      SELECT event_type FROM app.outbox_event WHERE aggregate_id = ${rows[0]?.id ?? ""}`;
    expect(events.map((event) => event.event_type)).toEqual(["branch_product.registered"]);
  });

  it("finds a registration already there and makes no second", async () => {
    const variantId = await variant();
    const held = await call(kit, "POST", `/v1/branches/${boutique.branchId}/products`, clerk.access, {
      payload: { selections: [{ variant_id: variantId, condition: "used" }], confirmed: true },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(held.statusCode).toBe(201);
    const [before] = await registrations(variantId);
    const proposal = await propose();
    const decided = (
      await review(idOf(proposal), { outcome: "match", entry_id: variantId, as_described: true }, 1)
    ).json<Json>();
    expect(decided["registration"]).toEqual({ outcome: "registered", branch_product_id: before?.id });
    expect(await registrations(variantId)).toHaveLength(1);
  });

  it("registers nothing when a term fails, saying the first that did", async () => {
    const both = await variant();
    const newOnly = await variant(["new"]);
    const cases: [Json, Json, string][] = [
      [{ register_if_approved: undefined }, { entry_id: both, as_described: true }, "no_consent"],
      [{}, { entry_id: both, as_described: false }, "not_as_described"],
      [{}, { entry_id: newOnly, as_described: true }, "condition_not_allowed"],
    ];
    for (const [made, decision, reason] of cases) {
      const proposal = await propose(made);
      const decided = await review(idOf(proposal), { outcome: "match", ...decision }, 1);
      expect(decided.statusCode).toBe(201);
      expect(decided.json<Json>()["registration"]).toEqual({ outcome: "not_registered", reason });
    }
    expect(await registrations(both)).toHaveLength(0);
    expect(await registrations(newOnly)).toHaveLength(0);
  });

  it("registers nothing once the consent's giver can no longer register there: revoked, or now a cashier", async () => {
    const variantId = await variant();
    for (const role of ["revoked", "cashier"] as const) {
      const giver = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
      const proposal = await propose({}, giver.access);
      const at = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
      await kit.sql`UPDATE app.staff_grant SET revoked_at = ${at}, updated_at = ${at} WHERE user_id = ${giver.id}`;
      if (role === "cashier") {
        await kit.sql`
          INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
          VALUES (${`grt_${word("g")}`}, ${boutique.merchantId}, ${boutique.branchId}, ${giver.id}, 'cashier', ${at},
                  ${at}, ${at})`;
      }
      const decided = await review(idOf(proposal), { outcome: "approve", entry_id: variantId, as_described: true }, 1);
      expect(decided.json<Json>()["registration"]).toEqual({ outcome: "not_registered", reason: "not_authorized" });
    }
    expect(await registrations(variantId)).toHaveLength(0);
  });

  it("names only a published variant, active and not archived: a family, a draft, an archived or merged one is refused", async () => {
    const draft = await catalog.variantDraft(idOf(family), `Brouillon ${word("d")} ${tag}`);
    const archived = await variant();
    await kit.sql`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${archived}`;
    // Archived in the catalog (S02's archive; FQ78), and merged into another through S02's merge.
    const discarded = await variant();
    await catalog.archive(discarded);
    const merged = await variant();
    const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: merged, target_variant_id: await variant() },
    });
    expect(preview.statusCode).toBe(200);
    const merge = await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
      payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Doublon du même téléviseur" },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(merge.statusCode).toBe(201);
    for (const entryId of [idOf(family), idOf(draft), archived, discarded, merged, "ent_nothing_here"]) {
      const proposal = await propose();
      const refused = await review(idOf(proposal), { outcome: "approve", entry_id: entryId, as_described: true }, 1);
      expect(refused.statusCode).toBe(422);
      expect(refused.json<Json>()["param"]).toBe("entry_id");
      expect((await read(clerk.access, idOf(proposal))).json<Json>()["status"]).toBe("submitted");
    }
  });

  it("rejects with the reason the shop reads, and refuses a decision without If-Match", async () => {
    const proposal = await propose();
    const missing = await review(idOf(proposal), { outcome: "reject", reason: "Doublon." }, null);
    expect(missing.json<Json>()["param"]).toBe("If-Match");
    const rejected = await review(idOf(proposal), { outcome: "reject", reason: "Précisez le modèle." }, 1);
    expect(rejected.json<Json>()).toMatchObject({ status: "rejected", version: 2, reason: "Précisez le modèle." });
    expect(rejected.json<Json>()).not.toHaveProperty("registration");
    expect((await read(clerk.access, idOf(proposal))).json<Json>()["reason"]).toBe("Précisez le modèle.");
  });
});

describe("Stage 1's decision on a consented proposal (decideCatalogProposal)", () => {
  it("registers what an accept makes (as described, FQ79), never a match", async () => {
    const accepted = await propose({ condition: "new", proposed: stageOne(`Écran ${word("a")}`) });
    const accept = await call(kit, "POST", `/v1/studio/catalog-proposals/${idOf(accepted)}/decisions`, admin.access, {
      payload: { outcome: "accept" },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(accept.statusCode).toBe(201);
    const made = accept.json<Json>();
    const variantId = (made["variant"] as Json)["id"] as string;
    const [registered] = await registrations(variantId);
    expect(made).toMatchObject({
      status: "accepted",
      as_described: true,
      registration: { outcome: "registered", branch_product_id: registered?.id },
    });
    const matched = await propose({ condition: "new" });
    const match = await call(kit, "POST", `/v1/studio/catalog-proposals/${idOf(matched)}/decisions`, admin.access, {
      payload: { outcome: "match", variant_id: variantId },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(match.json<Json>()).toMatchObject({
      status: "matched",
      as_described: false,
      registration: { outcome: "not_registered", reason: "not_as_described" },
    });
    expect(await registrations(variantId)).toHaveLength(1);
  });

  it("refuses to accept a proposal the shop corrected: the variant would be the description it replaced", async () => {
    const proposal = await propose({ condition: "new", proposed: stageOne(`Écran ${word("c")}`) });
    await review(idOf(proposal), { outcome: "request_information", message: "Quelle taille ?" }, 1);
    const corrected = stageOne(`Écran ${word("c")} 55 pouces`);
    expect(
      (await answerIt(clerk.access, idOf(proposal), { message: "55 pouces.", proposed: corrected }, 2)).statusCode,
    ).toBe(201);
    const refused = await call(kit, "POST", `/v1/studio/catalog-proposals/${idOf(proposal)}/decisions`, admin.access, {
      payload: { outcome: "accept" },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(refused.statusCode).toBe(422);
    expect(refused.json<Json>()["param"]).toBe("outcome");
    const after = (await read(clerk.access, idOf(proposal))).json<Json>();
    expect(after).toMatchObject({ status: "submitted", version: 3 });
    expect(after).not.toHaveProperty("variant");
  });

  it("refuses to accept a proposal described beyond Stage 1's fields: a model, a barcode, attributes, used", async () => {
    for (const overrides of [
      { condition: "new", proposed: { ...stageOne(`Écran ${word("m")}`), model: "43TS" } },
      { condition: "new", proposed: { ...stageOne(`Écran ${word("g")}`), gtin: "6001234567890" } },
      { condition: "new", proposed: { ...stageOne(`Écran ${word("t")}`), attributes: [size(43)] } },
      { condition: "used", proposed: stageOne(`Écran ${word("u")}`) },
    ]) {
      const proposal = await propose(overrides);
      const refused = await call(
        kit,
        "POST",
        `/v1/studio/catalog-proposals/${idOf(proposal)}/decisions`,
        admin.access,
        {
          payload: { outcome: "accept" },
          headers: { "idempotency-key": randomUUID() },
        },
      );
      expect(refused.statusCode).toBe(422);
      expect(refused.json<Json>()["param"]).toBe("outcome");
      // Nothing made or registered: it still waits for Studio, for decideCatalogSubmission to approve.
      expect((await read(clerk.access, idOf(proposal))).json<Json>()).toMatchObject({
        status: "submitted",
        version: 1,
      });
    }
  });

  it("refuses a proposal waiting for the shop's answer", async () => {
    const proposal = await propose();
    await review(idOf(proposal), { outcome: "request_information", message: "Quel modèle ?" }, 1);
    const refused = await call(kit, "POST", `/v1/studio/catalog-proposals/${idOf(proposal)}/decisions`, admin.access, {
      payload: { outcome: "reject", reason: "Doublon." },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(codeOf(refused)).toBe("STATE_CONFLICT");
  });
});

describe("Studio's queue (listStudioCatalogSubmissions)", () => {
  it("lists shops' proposals oldest first, with condition, consent and the waiting duplicate group's count", async () => {
    const name = `Smart TV Doublon ${word("q")}`;
    // A second apart each, so the oldest-first order is theirs, not their ids'.
    const first = await propose({ proposed: described({ product_name: name }) });
    kit.clock.advance(1_000);
    const second = await propose({ proposed: described({ product_name: name }), register_if_approved: undefined });
    kit.clock.advance(1_000);
    // The same product from another merchant: in Studio's group, never in either shop's answers.
    const theirs = await call(kit, "POST", "/v1/catalog/proposals", rival.owner.access, {
      payload: { branch_id: rival.branchId, proposed: described({ product_name: name }), condition: "used" },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(theirs.statusCode).toBe(201);
    const third = theirs.json<Json>();
    const page = (
      await call(kit, "GET", "/v1/studio/catalog-submissions?status=submitted&limit=100", admin.access)
    ).json<{ items: Json[] }>();
    const ours = page.items.filter((item) => [idOf(first), idOf(second), idOf(third)].includes(idOf(item)));
    expect(ours).toEqual([
      expect.objectContaining({ source: "shop", id: idOf(first), condition: "used", consent: true, duplicates: 2 }),
      expect.objectContaining({ source: "shop", id: idOf(second), consent: false, duplicates: 2 }),
      expect.objectContaining({ source: "shop", id: idOf(third), consent: false, duplicates: 2 }),
    ]);
    // Studio sees the group on the proposal too; the shops never do.
    const studio = (await call(kit, "GET", `/v1/studio/catalog-proposals/${idOf(first)}`, admin.access)).json<Json>();
    expect(studio["duplicates"]).toEqual([
      { id: idOf(second), source: "shop", branch: expect.objectContaining({ id: boutique.branchId }) as Json },
      { id: idOf(third), source: "shop", branch: expect.objectContaining({ id: rival.branchId }) as Json },
    ]);
    const shopReads = [
      JSON.stringify((await read(clerk.access, idOf(first))).json<Json>()),
      JSON.stringify(
        (
          await call(kit, "GET", `/v1/merchants/${boutique.merchantId}/catalog-proposals?limit=100`, clerk.access)
        ).json<Json>(),
      ),
    ];
    for (const text of shopReads) expect(text).not.toContain(idOf(third));
    const rivalReads = [
      JSON.stringify((await read(rival.owner.access, idOf(third))).json<Json>()),
      JSON.stringify(
        (
          await call(kit, "GET", `/v1/merchants/${rival.merchantId}/catalog-proposals`, rival.owner.access)
        ).json<Json>(),
      ),
    ];
    for (const text of rivalReads) {
      expect(text).not.toContain(idOf(first));
      expect(text).not.toContain(idOf(second));
      expect(text).not.toContain("duplicates");
    }
    // Once two are decided, the third stands alone.
    await review(idOf(second), { outcome: "reject", reason: "Doublon." }, 1);
    await review(idOf(third), { outcome: "reject", reason: "Doublon." }, 1);
    const after = (
      await call(kit, "GET", "/v1/studio/catalog-submissions?status=submitted&limit=100", admin.access)
    ).json<{ items: Json[] }>();
    expect(after.items.find((item) => idOf(item) === idOf(first))?.["duplicates"]).toBe(0);
    const buyers = (await call(kit, "GET", "/v1/studio/catalog-submissions?source=buyer", admin.access)).json<{
      items: Json[];
    }>();
    expect(buyers.items).toEqual([]);
  });

  it("pages by the last item's id, and refuses a cursor it doesn't know", async () => {
    await propose();
    await propose();
    const first = (await call(kit, "GET", "/v1/studio/catalog-submissions?limit=1", admin.access)).json<{
      items: Json[];
      next_cursor?: string;
    }>();
    expect(first.next_cursor).toBe(idOf(first.items[0] ?? {}));
    const next = (
      await call(kit, "GET", `/v1/studio/catalog-submissions?limit=1&cursor=${first.next_cursor ?? ""}`, admin.access)
    ).json<{ items: Json[] }>();
    expect(idOf(next.items[0] ?? {})).not.toBe(first.next_cursor);
    const unknown = await call(kit, "GET", "/v1/studio/catalog-submissions?cursor=cpr_nothing_here", admin.access);
    expect(unknown.json<Json>()["param"]).toBe("cursor");
  });
});

describe("a decision racing the shop and the catalog (T24; ADR-053)", () => {
  it("waits for a withdrawal under way, then sees the proposal moved", async () => {
    const variantId = await variant();
    const proposal = await propose();
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.catalog_proposal WHERE id = ${idOf(proposal)} FOR UPDATE`,
      () => review(idOf(proposal), { outcome: "approve", entry_id: variantId, as_described: true }, 1),
      async (tx) => {
        await tx`UPDATE app.catalog_proposal SET status = 'withdrawn', version = 2, withdrawn_at = created_at,
                        withdrawn_by = ${clerk.id} WHERE id = ${idOf(proposal)}`;
      },
    );
    expect(answer.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    expect(await registrations(variantId)).toHaveLength(0);
  });

  it("waits for the shop's answer under way, then sees the proposal moved", async () => {
    const variantId = await variant();
    const proposal = await propose();
    await review(idOf(proposal), { outcome: "request_information", message: "Quel modèle ?" }, 1);
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.catalog_proposal WHERE id = ${idOf(proposal)} FOR UPDATE`,
      () => review(idOf(proposal), { outcome: "approve", entry_id: variantId, as_described: true }, 2),
      async (tx) => {
        await tx`UPDATE app.catalog_proposal SET status = 'submitted', version = 3 WHERE id = ${idOf(proposal)}`;
        await tx`
          INSERT INTO app.catalog_proposal_exchange (id, proposal_id, merchant_id, proposal_version, kind, message,
                                                     author_id, request_id, at)
          VALUES (${`cpx_${word("x")}`}, ${idOf(proposal)}, ${boutique.merchantId}, 3, 'answer', 'Le 43TS.',
                  ${clerk.id}, ${`req_${randomUUID().replace(/-/gu, "").slice(0, 22)}`}, now())`;
      },
    );
    // Read before the lock, it would have found it waiting for the shop (STATE_CONFLICT).
    expect(answer.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 3 });
    expect(await registrations(variantId)).toHaveLength(0);
  });

  it("waits for a revocation under way, then judges the giver without it", async () => {
    const variantId = await variant();
    const giver = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
    const proposal = await propose({}, giver.access);
    const at = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    const answer = await whileHolding(
      (tx) => tx`UPDATE app.staff_grant SET revoked_at = ${at}, updated_at = ${at} WHERE user_id = ${giver.id}`,
      () => review(idOf(proposal), { outcome: "approve", entry_id: variantId, as_described: true }, 1),
      () => Promise.resolve(),
    );
    expect(answer.json<Json>()["registration"]).toEqual({ outcome: "not_registered", reason: "not_authorized" });
    expect(await registrations(variantId)).toHaveLength(0);
  });

  it("waits for a registration of the same line under way, then names it and makes no second (CAT-10)", async () => {
    const variantId = await variant();
    const proposal = await propose();
    const at = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    const theirs = `bpr_${word("h")}`;
    // Another command's registration of the boutique's used line, not committed yet: the decision's
    // insert waits on the one-per-line key, then finds it there.
    const answer = await whileHolding(
      (tx) => tx`
        INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                        registered_at, updated_at, version)
        VALUES (${theirs}, ${boutique.branchId}, ${variantId}, 'used', 'active', 'unknown', ${at}, ${at}, ${at}, 1)`,
      () => review(idOf(proposal), { outcome: "approve", entry_id: variantId, as_described: true }, 1),
      () => Promise.resolve(),
    );
    expect(answer.json<Json>()["registration"]).toEqual({ outcome: "registered", branch_product_id: theirs });
    expect(await registrations(variantId)).toEqual([{ id: theirs, condition: "used", state: "active" }]);
  });

  it("waits for a removal under way, then registers the line again", async () => {
    const variantId = await variant();
    const held = await call(kit, "POST", `/v1/branches/${boutique.branchId}/products`, clerk.access, {
      payload: { selections: [{ variant_id: variantId, condition: "used" }], confirmed: true },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(held.statusCode).toBe(201);
    const [before] = await registrations(variantId);
    const proposal = await propose();
    // A batch removing the line, not committed yet: the decision waits for it, then makes a new one.
    const answer = await whileHolding(
      (tx) => tx`
        UPDATE app.branch_product SET state = 'removed', version = version + 1
        WHERE id = ${before?.id ?? ""}`,
      () => review(idOf(proposal), { outcome: "match", entry_id: variantId, as_described: true }, 1),
      () => Promise.resolve(),
    );
    const rows = await registrations(variantId);
    const made = rows.find((row) => row.state === "active");
    expect(made?.id).not.toBe(before?.id);
    expect(answer.json<Json>()["registration"]).toEqual({ outcome: "registered", branch_product_id: made?.id });
    expect(rows).toHaveLength(2);
  });

  it("waits for an archive under way, then refuses the archived variant", async () => {
    const variantId = await variant();
    const proposal = await propose();
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.variant WHERE id = ${variantId} FOR UPDATE`,
      () => review(idOf(proposal), { outcome: "match", entry_id: variantId, as_described: true }, 1),
      async (tx) => {
        await tx`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${variantId}`;
      },
    );
    expect(answer.json<Json>()["param"]).toBe("entry_id");
    expect((await read(clerk.access, idOf(proposal))).json<Json>()["status"]).toBe("submitted");
  });
});
