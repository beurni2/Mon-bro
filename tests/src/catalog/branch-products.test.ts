// Mes produits (listBranchProducts, registerBranchProducts, updateBranchProducts; M07; cat §5, §11.1,
// §12.1; ADR-052, ADR-053; T6, T7, T20, T22, T24, T54, T55; docs/plans/stage-2-registrations.md
// section 8): each row of a batch in order, partly; a retry answering as first sent (CAT-10); one
// variant at two branches (CAT-05); each change, its version and what a pause or removal leaves alone
// (CAT-06's first half); who may; the list's order, filters and cursor; and Studio's merge moving
// registrations and stock lines condition by condition, with its collision rule and its races.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places, uid } from "../geography/places.ts";
import { addBranch, shop, staff, type Person, type Shop } from "../pro/shops.ts";
import { Catalog, word } from "./published.ts";

const kit = makeKit();
const places = new Places(kit);
let tag: string;
let zone: { id: string; name: string };
let admin: { access: string; id: string };
let catalog: Catalog;
let screens: string;
let family: Json;
let boutique: Shop;
let annexe: string;
let manager: Person;
let clerk: Person;
let cashier: Person;
let annexeClerk: Person;
let rival: Shop;
let shopper: { access: string; id: string };

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  const city = await places.locality(true);
  zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  screens = await catalog.category(`Écrans ${tag}`);
  family = await catalog.family(screens, `Téléviseur ${word("t")} ${tag}`);
  boutique = await shop(kit, zone.id, [screens]);
  annexe = await addBranch(kit, boutique, zone.id, `Annexe ${tag}`);
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
  clerk = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
  cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
  annexeClerk = await staff(kit, boutique.merchantId, annexe, "sales_clerk");
  rival = await shop(kit, zone.id, [screens]);
  shopper = await buyer(kit);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

/** A published variant of the test's family, new unless `conditions` says otherwise. */
async function variant(conditions: ("new" | "used")[] = ["new"], title = `Écranor ${word("v")}`): Promise<Json> {
  return catalog.variant(family["id"] as string, `${title} ${tag}`, { conditions });
}

const idOf = (entry: Json) => entry["id"] as string;
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];

/** The server's time now, as the contract writes it. */
const now = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

function register(
  token: string | undefined,
  branchId: string,
  selections: Json[],
  key: string | null = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/branches/${branchId}/products`, token, {
    payload: { selections, confirmed: true },
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

function change(
  token: string | undefined,
  branchId: string,
  changes: Json[],
  key: string | null = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/branches/${branchId}/product-changes`, token, {
    payload: { changes, confirmed: true },
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

const list = (token: string | undefined, branchId: string, query = "") =>
  call(kit, "GET", `/v1/branches/${branchId}/products${query}`, token);

/** The batch's results, from an answer that must be 201. */
function results(answer: LightMyRequestResponse): Json[] {
  if (answer.statusCode !== 201) throw new Error(`branch-products: the batch answered ${answer.body}`);
  return answer.json<Json>()["results"] as Json[];
}

/** One registration, made at `branchId` by the owner (`by`): the batch's first row's registration. */
async function registered(
  branchId: string,
  variantId: string,
  condition: "new" | "used" = "new",
  by: string = boutique.owner.access,
): Promise<Json> {
  const [row] = results(await register(by, branchId, [{ variant_id: variantId, condition }]));
  return row?.["registration"] as Json;
}

const registrationRow = async (id: string) => {
  const [row] = await kit.sql<{ state: string; availability: string; variant_id: string; version: number }[]>`
    SELECT state, availability, variant_id, version FROM app.branch_product WHERE id = ${id}`;
  return row;
};

const countAt = async (branchId: string) => {
  const [row] = await kit.sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM app.branch_product WHERE branch_id = ${branchId}`;
  return row?.n ?? 0;
};

describe("registering products (registerBranchProducts)", () => {
  it("answers each row in the order sent: registered, or rejected with its reason, the rest going on", async () => {
    const tv = await variant(["new", "used"]);
    const newOnly = await variant();
    const draft = await catalog.variantDraft(idOf(family), `Brouillon ${word("d")} ${tag}`);
    const archived = await variant();
    await catalog.archive(idOf(archived));
    const branch = await addBranch(kit, boutique, zone.id, `Kiosque ${tag}`);
    const batch = await register(boutique.owner.access, branch, [
      { variant_id: idOf(tv), condition: "new" },
      { variant_id: idOf(family), condition: "new" },
      { variant_id: idOf(tv), condition: "used", availability: "available" },
      { variant_id: idOf(draft), condition: "new" },
      { variant_id: idOf(archived), condition: "new" },
      { variant_id: idOf(newOnly), condition: "used" },
      { variant_id: "var_nothing", condition: "new" },
    ]);
    expect(batch.statusCode).toBe(201);
    const body = batch.json<Json>();
    expect(body["id"]).toMatch(/^bpb_/u);
    expect(body["branch"]).toMatchObject({ id: branch, merchant_id: boutique.merchantId, zone });
    expect(body["server_time"]).toBe(now());
    const rows = body["results"] as Json[];
    expect(rows.map((row) => [row["outcome"], row["reason"] ?? null])).toEqual([
      ["registered", null],
      ["rejected", "family"],
      ["registered", null],
      ["rejected", "not_published"],
      ["rejected", "archived"],
      ["rejected", "condition_not_allowed"],
      ["rejected", "not_published"],
    ]);
    expect(rows[1]).toEqual({ outcome: "rejected", variant_id: idOf(family), condition: "new", reason: "family" });
    const first = rows[0]?.["registration"] as Json;
    expect(rows[0]).toMatchObject({ variant_id: idOf(tv), condition: "new" });
    expect(first).toEqual({
      id: expect.stringMatching(/^bpr_/u) as string,
      branch: body["branch"],
      variant: expect.objectContaining({ id: idOf(tv), title: (tv["published"] as Json)["title"] }) as Json,
      variant_status: "published",
      condition: "new",
      state: "active",
      availability: "unknown",
      confirmed_at: now(),
      version: 1,
      registered_at: now(),
      updated_at: now(),
    });
    expect((rows[2]?.["registration"] as Json)["availability"]).toBe("available");
    // Only the two registered rows were written, each with its audit row and its outbox event.
    expect(await countAt(branch)).toBe(2);
    const ids = [first["id"], (rows[2]?.["registration"] as Json)["id"]] as string[];
    const audits = await kit.sql<{ action: string; actor_id: string }[]>`
      SELECT action, actor_id FROM app.audit_event WHERE target_type = 'branch_product' AND target_id = ANY(${ids})`;
    expect(audits).toEqual([
      { action: "branch_product.register", actor_id: boutique.owner.id },
      { action: "branch_product.register", actor_id: boutique.owner.id },
    ]);
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_type = 'branch_product'
        AND aggregate_id = ${ids[0] ?? ""}`;
    expect(events).toEqual([
      {
        event_type: "branch_product.registered",
        payload: {
          registration_id: ids[0],
          branch_id: branch,
          variant_id: idOf(tv),
          condition: "new",
          state: "active",
          availability: "unknown",
        },
      },
    ]);
  });

  it("answers a retry with the same key as first sent and writes nothing again (CAT-10)", async () => {
    const tv = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Retry ${tag}`);
    const key = randomUUID();
    const selections = [{ variant_id: idOf(tv), condition: "new" }];
    const owner = await register(boutique.owner.access, branch, selections, key);
    expect(owner.statusCode).toBe(201);
    kit.clock.advance(60_000);
    const again = await register(boutique.owner.access, branch, selections, key);
    expect([again.statusCode, again.body]).toEqual([201, owner.body]);
    expect(await countAt(branch)).toBe(1);
    const other = await register(
      boutique.owner.access,
      branch,
      [{ variant_id: idOf(tv), condition: "new", availability: "available" }],
      key,
    );
    expect([other.statusCode, codeOf(other)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    // A new key finds it registered: unchanged, its registration as it is.
    const unchanged = results(await register(boutique.owner.access, branch, selections));
    expect(unchanged[0]).toMatchObject({ outcome: "unchanged", variant_id: idOf(tv), condition: "new" });
    expect((unchanged[0]?.["registration"] as Json)["id"]).toBe(
      ((results(owner)[0] ?? {})["registration"] as Json)["id"],
    );
  });

  it("leaves an active or paused registration unchanged, and registers a removed one anew", async () => {
    const tv = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Again ${tag}`);
    const made = await registered(branch, idOf(tv));
    const paused = results(
      await change(boutique.owner.access, branch, [
        { action: "pause", registration_id: made["id"], expected_version: 1 },
      ]),
    );
    expect(paused[0]).toMatchObject({ outcome: "changed", registration_id: made["id"] });
    const again = results(await register(boutique.owner.access, branch, [{ variant_id: idOf(tv), condition: "new" }]));
    expect(again[0]).toMatchObject({ outcome: "unchanged" });
    expect((again[0]?.["registration"] as Json)["state"]).toBe("paused");
    results(
      await change(boutique.owner.access, branch, [
        { action: "remove", registration_id: made["id"], expected_version: 2 },
      ]),
    );
    const anew = results(await register(boutique.owner.access, branch, [{ variant_id: idOf(tv), condition: "new" }]));
    expect(anew[0]).toMatchObject({ outcome: "registered" });
    const fresh = anew[0]?.["registration"] as Json;
    expect(fresh["id"]).not.toBe(made["id"]);
    expect([fresh["state"], fresh["version"]]).toEqual(["active", 1]);
    expect((await registrationRow(made["id"] as string))?.state).toBe("removed");
  });

  it("refuses a variant twice in one condition, and asks the branch's staff alone for the key", async () => {
    const tv = await variant(["new", "used"]);
    const twice = await register(boutique.owner.access, boutique.branchId, [
      { variant_id: idOf(tv), condition: "new" },
      { variant_id: idOf(tv), condition: "new", availability: "available" },
    ]);
    expect([twice.statusCode, twice.json<Json>()["param"]]).toEqual([422, "selections"]);
    const both = results(
      await register(boutique.owner.access, boutique.branchId, [
        { variant_id: idOf(tv), condition: "new" },
        { variant_id: idOf(tv), condition: "used" },
      ]),
    );
    expect(both.map((row) => row["outcome"])).toEqual(["registered", "registered"]);
    const selections = [{ variant_id: idOf(tv), condition: "new" }];
    const keyless = await register(clerk.access, boutique.branchId, selections, null);
    expect([keyless.statusCode, keyless.json<Json>()["param"]]).toEqual([422, "Idempotency-Key"]);
    const outsider = await register(rival.owner.access, boutique.branchId, selections, null);
    expect([outsider.statusCode, codeOf(outsider)]).toEqual([404, "NOT_FOUND"]);
  });

  it("comes from the owner, a manager and a sales clerk there; the cashier is refused; anyone else finds no branch", async () => {
    const tv = await variant();
    const selections = [{ variant_id: idOf(tv), condition: "new" }];
    for (const person of [boutique.owner, manager, clerk]) {
      expect((await register(person.access, boutique.branchId, selections)).statusCode).toBe(201);
    }
    const refused = await register(cashier.access, boutique.branchId, selections);
    expect([refused.statusCode, codeOf(refused)]).toEqual([403, "FORBIDDEN"]);
    for (const person of [annexeClerk, rival.owner, shopper]) {
      const answer = await register(person.access, boutique.branchId, selections);
      expect([answer.statusCode, codeOf(answer)]).toEqual([404, "NOT_FOUND"]);
    }
    expect((await register(undefined, boutique.branchId, selections)).statusCode).toBe(401);
    expect((await register(boutique.owner.access, "brn_nothing", selections)).statusCode).toBe(404);
  });

  it("registers one variant at two shops' branches as two registrations of one entry, one image (CAT-05)", async () => {
    const imageId = await approvedImage();
    const tv = await catalog.variant(idOf(family), `Écranor ${word("v")} ${tag}`, {
      image: { source: "library", image_id: imageId },
    });
    const [entries] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.catalog_entry`;
    const here = await registered(boutique.branchId, idOf(tv));
    const there = await registered(rival.branchId, idOf(tv), "new", rival.owner.access);
    expect(here["id"]).not.toBe(there["id"]);
    expect(((here["variant"] as Json)["image"] as Json)["id"]).toBe(imageId);
    expect(here["variant"]).toEqual(there["variant"]);
    const [after] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.catalog_entry`;
    expect(after?.n).toBe(entries?.n);
  });

  it("answers a family's draft as a missing id, not as a family (T7)", async () => {
    const draft = await catalog.familyDraft(screens, `Projecteur ${word("p")} ${tag}`);
    const answer = results(
      await register(boutique.owner.access, boutique.branchId, [
        { variant_id: idOf(draft), condition: "new" },
        { variant_id: "var_nothing", condition: "new" },
        { variant_id: idOf(family), condition: "new" },
      ]),
    );
    expect(answer.map((row) => row["reason"])).toEqual(["not_published", "not_published", "family"]);
  });

  it("waits for another batch's registration of the same line, then answers it unchanged", async () => {
    const tv = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Ligne ${tag}`);
    const heldId = uid("bpr");
    const answer = await whileHolding(
      (tx) => tx`
        INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                        registered_at, updated_at, version)
        VALUES (${heldId}, ${branch}, ${idOf(tv)}, 'new', 'active', 'unknown', ${now()}, ${now()}, ${now()}, 1)`,
      () => register(boutique.owner.access, branch, [{ variant_id: idOf(tv), condition: "new" }]),
      () => Promise.resolve(),
    );
    expect(results(answer)[0]).toMatchObject({ outcome: "unchanged", registration: { id: heldId } });
    expect(await countAt(branch)).toBe(1);
  });

  it("asks the policy again on a replay: a revoked clerk's retry finds no branch", async () => {
    const tv = await variant();
    const leaving = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
    const key = randomUUID();
    const selections = [{ variant_id: idOf(tv), condition: "new" }];
    expect((await register(leaving.access, boutique.branchId, selections, key)).statusCode).toBe(201);
    await kit.sql`UPDATE app.staff_grant SET revoked_at = ${now()}, updated_at = ${now()} WHERE user_id = ${leaving.id}`;
    const replay = await register(leaving.access, boutique.branchId, selections, key);
    expect([replay.statusCode, codeOf(replay)]).toEqual([404, "NOT_FOUND"]);
  });
});

describe("changing registrations (updateBranchProducts)", () => {
  it("answers a retry as first sent, refuses the key with another body, and tells the outbox what demand reads", async () => {
    const tv = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Rejeu ${tag}`);
    const made = await registered(branch, idOf(tv));
    const key = randomUUID();
    const pause = [{ action: "pause", registration_id: made["id"], expected_version: 1 }];
    const first = await change(boutique.owner.access, branch, pause, key);
    expect(results(first)[0]).toMatchObject({ outcome: "changed" });
    const again = await change(boutique.owner.access, branch, pause, key);
    expect(again.body).toBe(first.body);
    expect(await registrationRow(made["id"] as string)).toMatchObject({ state: "paused", version: 2 });
    const other = await change(
      boutique.owner.access,
      branch,
      [{ action: "remove", registration_id: made["id"], expected_version: 1 }],
      key,
    );
    expect([other.statusCode, codeOf(other)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    // A confirmation changes neither state nor availability: no event; a removal does.
    results(
      await change(boutique.owner.access, branch, [
        { action: "confirm", registration_id: made["id"], expected_version: 2 },
      ]),
    );
    results(
      await change(boutique.owner.access, branch, [
        { action: "remove", registration_id: made["id"], expected_version: 3 },
      ]),
    );
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event
      WHERE aggregate_type = 'branch_product' AND aggregate_id = ${made["id"] as string}
      ORDER BY aggregate_version`;
    expect(events).toEqual([
      {
        event_type: "branch_product.registered",
        payload: {
          registration_id: made["id"],
          branch_id: branch,
          variant_id: idOf(tv),
          condition: "new",
          state: "active",
          availability: "unknown",
        },
      },
      {
        event_type: "branch_product.changed",
        payload: expect.objectContaining({ state: "paused", availability: "unknown" }) as Json,
      },
      {
        event_type: "branch_product.changed",
        payload: expect.objectContaining({ state: "removed", availability: "unknown" }) as Json,
      },
    ]);
  });

  it("pauses, resumes, confirms, sets the availability and removes, each at its version", async () => {
    const tv = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Changes ${tag}`);
    const keeper = await staff(kit, boutique.merchantId, branch, "manager");
    const made = await registered(branch, idOf(tv));
    const id = made["id"] as string;
    const step = async (action: string, version: number, extra: Json = {}) => {
      kit.clock.advance(1_000);
      const [row] = results(
        await change(keeper.access, branch, [{ action, registration_id: id, expected_version: version, ...extra }]),
      );
      return row ?? {};
    };
    expect((await step("pause", 1))["registration"]).toMatchObject({ state: "paused", version: 2 });
    expect(await step("pause", 2)).toMatchObject({ outcome: "unchanged", registration_id: id });
    expect((await step("resume", 2))["registration"]).toMatchObject({ state: "active", version: 3 });
    expect((await step("resume", 3))["outcome"]).toBe("unchanged");
    const confirmed = (await step("confirm", 3))["registration"] as Json;
    expect([confirmed["confirmed_at"], confirmed["updated_at"], confirmed["version"]]).toEqual([now(), now(), 4]);
    expect(confirmed["registered_at"]).toBe(made["registered_at"]);
    expect((await step("set_availability", 4, { availability: "unavailable" }))["registration"]).toMatchObject({
      availability: "unavailable",
      version: 5,
    });
    expect((await step("set_availability", 5, { availability: "unavailable" }))["outcome"]).toBe("unchanged");
    expect(await step("pause", 4)).toEqual({ outcome: "rejected", registration_id: id, reason: "version_conflict" });
    expect((await step("remove", 5))["registration"]).toMatchObject({ state: "removed", version: 6 });
    expect(await step("resume", 6)).toEqual({ outcome: "rejected", registration_id: id, reason: "removed" });
    expect(await step("remove", 6)).toEqual({ outcome: "rejected", registration_id: id, reason: "removed" });
    const actions = await kit.sql<{ action: string }[]>`
      SELECT action FROM app.audit_event WHERE target_id = ${id} ORDER BY occurred_at, action`;
    expect(actions.map((row) => row.action)).toEqual([
      "branch_product.register",
      "branch_product.pause",
      "branch_product.resume",
      "branch_product.confirm",
      "branch_product.set_availability",
      "branch_product.remove",
    ]);
  });

  it("changes no catalog version when a registration is paused, unavailable or removed (CAT-06)", async () => {
    const tv = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Catalog ${tag}`);
    const made = await registered(branch, idOf(tv));
    const versions = () => kit.sql<{ version: number; numbers: number[] }[]>`
      SELECT e.version, array_agg(v.number ORDER BY v.number) AS numbers
      FROM app.catalog_entry e JOIN app.catalog_version v ON v.entry_id = e.id
      WHERE e.id = ${idOf(tv)} GROUP BY e.version`;
    const before = await versions();
    results(
      await change(boutique.owner.access, branch, [
        { action: "pause", registration_id: made["id"], expected_version: 1 },
      ]),
    );
    results(
      await change(boutique.owner.access, branch, [
        { action: "set_availability", registration_id: made["id"], expected_version: 2, availability: "unavailable" },
      ]),
    );
    results(
      await change(boutique.owner.access, branch, [
        { action: "remove", registration_id: made["id"], expected_version: 3 },
      ]),
    );
    expect(await versions()).toEqual(before);
  });

  it("allows only a removal once the variant is archived", async () => {
    const tv = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Archived ${tag}`);
    const made = await registered(branch, idOf(tv));
    await catalog.archive(idOf(tv));
    const read = (await list(boutique.owner.access, branch)).json<Json>()["items"] as Json[];
    expect(read[0]).toMatchObject({ id: made["id"], variant_status: "archived", state: "active" });
    const rows = results(
      await change(boutique.owner.access, branch, [
        { action: "confirm", registration_id: made["id"], expected_version: 1 },
      ]),
    );
    expect(rows[0]).toEqual({ outcome: "rejected", registration_id: made["id"], reason: "archived" });
    const removed = results(
      await change(boutique.owner.access, branch, [
        { action: "remove", registration_id: made["id"], expected_version: 1 },
      ]),
    );
    expect((removed[0]?.["registration"] as Json)["state"]).toBe("removed");
  });

  it("refuses one registration twice, and answers another branch's as none, writing nothing", async () => {
    const tv = await variant();
    const here = await registered(boutique.branchId, idOf(tv));
    const elsewhere = await registered(annexe, idOf(tv));
    const twice = await change(boutique.owner.access, boutique.branchId, [
      { action: "pause", registration_id: here["id"], expected_version: 1 },
      { action: "confirm", registration_id: here["id"], expected_version: 1 },
    ]);
    expect([twice.statusCode, twice.json<Json>()["param"]]).toEqual([422, "changes"]);
    const other = await change(boutique.owner.access, boutique.branchId, [
      { action: "pause", registration_id: here["id"], expected_version: 1 },
      { action: "pause", registration_id: elsewhere["id"], expected_version: 1 },
    ]);
    const guessed = await change(boutique.owner.access, boutique.branchId, [
      { action: "pause", registration_id: here["id"], expected_version: 1 },
      { action: "pause", registration_id: `bpr_${"A".repeat(22)}`, expected_version: 1 },
    ]);
    const bare = (answer: typeof other): Json =>
      Object.fromEntries(Object.entries(answer.json<Json>()).filter(([key]) => key !== "request_id"));
    expect([other.statusCode, codeOf(other), other.json<Json>()["param"]]).toEqual([404, "NOT_FOUND", undefined]);
    expect(bare(other)).toEqual(bare(guessed));
    expect((await registrationRow(here["id"] as string))?.state).toBe("active");
    const cashierAnswer = await change(cashier.access, boutique.branchId, [
      { action: "pause", registration_id: here["id"], expected_version: 1 },
    ]);
    expect([cashierAnswer.statusCode, codeOf(cashierAnswer)]).toEqual([403, "FORBIDDEN"]);
    const rivalAnswer = await change(rival.owner.access, boutique.branchId, [
      { action: "pause", registration_id: here["id"], expected_version: 1 },
    ]);
    expect([rivalAnswer.statusCode, codeOf(rivalAnswer)]).toEqual([404, "NOT_FOUND"]);
  });
});

describe("Studio's counts of registrations (getStudioCatalogEntry, previewCatalogArchive)", () => {
  it("counts a variant's active registrations, a family's of its variants, and those an archive stops", async () => {
    const tv = await variant(["new", "used"]);
    const before = (await catalog.send("GET", `/v1/studio/catalog-entries/${idOf(family)}`)).json<Json>();
    const branch = await addBranch(kit, boutique, zone.id, `Counts ${tag}`);
    const made = results(
      await register(boutique.owner.access, branch, [
        { variant_id: idOf(tv), condition: "new" },
        { variant_id: idOf(tv), condition: "used" },
      ]),
    );
    await registered(annexe, idOf(tv));
    const paused = made[1]?.["registration"] as Json;
    results(
      await change(boutique.owner.access, branch, [
        { action: "pause", registration_id: paused["id"], expected_version: 1 },
      ]),
    );
    const read = async (id: string) =>
      (await catalog.send("GET", `/v1/studio/catalog-entries/${id}`)).json<Json>()["registrations"];
    expect(await read(idOf(tv))).toBe(2);
    expect(await read(idOf(family))).toBe((before["registrations"] as number) + 2);
    const preview = await catalog.send("POST", "/v1/studio/catalog-archive-previews", { entry_id: idOf(tv) });
    expect(preview.json<Json>()["affected"]).toEqual({
      variants: 0,
      registrations: 2,
      open_requests: 0,
      open_buying_plans: 0,
      open_offers: 0,
      reservations: 0,
      units: 0,
      campaigns: 0,
    });
    // A registration made since the preview: the archive answers PREVIEW_STALE.
    await registered(rival.branchId, idOf(tv), "new", rival.owner.access);
    const stale = await catalog.send(
      "POST",
      "/v1/studio/catalog-archives",
      { preview_id: preview.json<Json>()["preview_id"] as string, reason: "Retiré du catalogue" },
      { "idempotency-key": randomUUID() },
    );
    expect([stale.statusCode, codeOf(stale)]).toEqual([409, "PREVIEW_STALE"]);
  });
});

describe("reading Mes produits (listBranchProducts)", () => {
  it("lists by title in French order, then condition, with filters and a cursor, for the branch's staff", async () => {
    const branch = await addBranch(kit, boutique, zone.id, `Liste ${tag}`);
    const keeper = await staff(kit, boutique.merchantId, branch, "cashier");
    const zebu = await variant(["new", "used"], `Zébu ${word("z")}`);
    const arachide = await variant(["new"], `Arachide ${word("a")}`);
    const ecran = await variant(["new"], `Écran ${word("e")}`);
    results(
      await register(boutique.owner.access, branch, [
        { variant_id: idOf(zebu), condition: "used" },
        { variant_id: idOf(zebu), condition: "new", availability: "unavailable" },
        { variant_id: idOf(ecran), condition: "new" },
        { variant_id: idOf(arachide), condition: "new" },
      ]),
    );
    const names = (page: Json) =>
      (page["items"] as Json[]).map(
        (item) => `${(item["variant"] as Json)["id"] as string} ${item["condition"] as string}`,
      );
    const want = [`${idOf(arachide)} new`, `${idOf(ecran)} new`, `${idOf(zebu)} new`, `${idOf(zebu)} used`];
    for (const token of [boutique.owner.access, keeper.access]) {
      const page = (await list(token, branch, "?limit=3")).json<Json>();
      expect(names(page)).toEqual(want.slice(0, 3));
      const next = (await list(token, branch, `?limit=3&cursor=${page["next_cursor"] as string}`)).json<Json>();
      expect(names(next)).toEqual(want.slice(3));
      expect(next).not.toHaveProperty("next_cursor");
    }
    const unavailable = (await list(keeper.access, branch, "?availability=unavailable")).json<Json>();
    expect(names(unavailable)).toEqual([`${idOf(zebu)} new`]);
    expect(names((await list(keeper.access, branch, "?state=paused")).json<Json>())).toEqual([]);
    expect((await list(keeper.access, branch, "?cursor=bpr_nothing")).statusCode).toBe(422);
    for (const person of [annexeClerk, rival.owner, shopper]) {
      const answer = await list(person.access, branch);
      expect([answer.statusCode, codeOf(answer)]).toEqual([404, "NOT_FOUND"]);
    }
  });
});

// ---- Studio's merge, condition by condition (ADR-052, ADR-053).

function preview(source: string, target: string): Promise<LightMyRequestResponse> {
  return call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
    payload: { source_variant_id: source, target_variant_id: target },
  });
}

function merge(previewId: string): Promise<LightMyRequestResponse> {
  return call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
    payload: { preview_id: previewId, reason: "Doublon du même téléviseur" },
    headers: { "idempotency-key": randomUUID() },
  });
}

function receive(branchId: string, variantId: string, quantity: number, condition?: "new" | "used") {
  return call(kit, "POST", `/v1/branches/${branchId}/stock-movements`, boutique.owner.access, {
    payload: { variant_id: variantId, reason: "received", quantity, ...(condition === undefined ? {} : { condition }) },
    headers: { "idempotency-key": randomUUID() },
  });
}

/**
 * Publishes the variant's next catalog version with these conditions, as a publication writes the
 * version rows, leaving its Stage 1 row as it is, so a merge's preview of it differs only there.
 */
async function publishConditions(entryId: string, conditions: string[]): Promise<void> {
  await kit.sql.begin(async (tx) => {
    await tx`
      INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                       title, brand, model, grade, gtin, generic, pack_count, pack_container,
                                       size_value, size_unit, attributes, required_attribute_keys, conditions,
                                       aliases, image_id, image_kind, placeholder, saved_at, saved_by)
      SELECT entry_id, kind, category_id, number + 1, 'draft', ready_for_review, schema_version, title, brand, model,
             grade, gtin, generic, pack_count, pack_container, size_value, size_unit, attributes,
             required_attribute_keys, ${conditions}::text[], aliases, image_id, image_kind, placeholder, now(),
             ${admin.id}
      FROM app.catalog_version
      WHERE entry_id = ${entryId} AND state = 'published'
      ORDER BY number DESC LIMIT 1`;
    await tx`
      UPDATE app.catalog_version SET state = 'published', published_at = now(), published_by = ${admin.id}
      WHERE entry_id = ${entryId} AND state = 'draft'`;
  });
}

const lines = (variantId: string) =>
  kit.sql<{ branch_id: string; condition: string; on_hand: number }[]>`
    SELECT branch_id, condition, on_hand FROM app.branch_stock
    WHERE variant_id = ${variantId} AND version >= 1 ORDER BY branch_id COLLATE "C", condition`;

describe("stock in a condition (ADR-052)", () => {
  it("records a used receipt on a used line, read with its condition and filtered by it", async () => {
    const tv = await variant(["new", "used"]);
    const branch = await addBranch(kit, boutique, zone.id, `Occasion ${tag}`);
    const answer = await receive(branch, idOf(tv), 3, "used");
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()["condition"]).toBe("used");
    expect(await lines(idOf(tv))).toEqual([{ branch_id: branch, condition: "used", on_hand: 3 }]);
    const read = (query: string) => call(kit, "GET", `/v1/branches/${branch}/stock${query}`, boutique.owner.access);
    const used = (await read("?condition=used")).json<Json>()["items"] as Json[];
    expect(used.map((line) => line["condition"])).toEqual(["used"]);
    expect((await read("?condition=new")).json<Json>()["items"]).toEqual([]);
    const history = (
      await call(kit, "GET", `/v1/branches/${branch}/stock-movements?condition=used`, boutique.owner.access)
    ).json<Json>()["items"] as Json[];
    expect(history.map((move) => move["condition"])).toEqual(["used"]);
    // A branch holds a variant new and used, each its own line (ADR-052's contract step, 0019).
    const beside = await receive(branch, idOf(tv), 1, "new");
    expect([beside.statusCode, beside.json<Json>()["condition"]]).toEqual([201, "new"]);
    expect(await lines(idOf(tv))).toEqual([
      { branch_id: branch, condition: "new", on_hand: 1 },
      { branch_id: branch, condition: "used", on_hand: 3 },
    ]);
  });

  it("refuses a condition the variant's latest published version doesn't allow, and makes no line", async () => {
    const newOnly = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Neuf ${tag}`);
    const refused = await receive(branch, idOf(newOnly), 2, "used");
    expect([refused.statusCode, codeOf(refused), refused.json<Json>()["param"]]).toEqual([
      422,
      "INVALID_REQUEST",
      "condition",
    ]);
    expect(await lines(idOf(newOnly))).toEqual([]);
    const [made] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.branch_stock WHERE variant_id = ${idOf(newOnly)}`;
    expect(made?.n).toBe(0);
    // New, named or not, still moves.
    expect((await receive(branch, idOf(newOnly), 2, "new")).statusCode).toBe(201);
    expect((await receive(branch, idOf(newOnly), 1)).statusCode).toBe(201);
  });

  it("reads a movement naming no condition as new, which a variant allowing only used refuses", async () => {
    const usedOnly = await variant(["used"]);
    const branch = await addBranch(kit, boutique, zone.id, `Occasion seule ${tag}`);
    const refused = await receive(branch, idOf(usedOnly), 2);
    expect([refused.statusCode, codeOf(refused), refused.json<Json>()["param"]]).toEqual([
      422,
      "INVALID_REQUEST",
      "condition",
    ]);
    expect(await lines(idOf(usedOnly))).toEqual([]);
    expect((await receive(branch, idOf(usedOnly), 2, "used")).statusCode).toBe(201);
  });
});

describe("a merge moves registrations and lines condition by condition (ADR-052, ADR-053)", () => {
  it("moves the duplicate's registrations to the target, removing one the branch already has there", async () => {
    const duplicate = await variant(["new", "used"]);
    const target = await variant(["new", "used"]);
    const first = await addBranch(kit, boutique, zone.id, `Merge one ${tag}`);
    const second = await addBranch(kit, boutique, zone.id, `Merge two ${tag}`);
    const moving = await registered(first, idOf(duplicate), "used");
    const colliding = await registered(second, idOf(duplicate), "new");
    const kept = await registered(second, idOf(target), "new");
    results(
      await change(boutique.owner.access, second, [
        { action: "pause", registration_id: kept["id"], expected_version: 1 },
      ]),
    );
    expect((await receive(first, idOf(duplicate), 4, "used")).statusCode).toBe(201);
    const previewed = await preview(idOf(duplicate), idOf(target));
    expect(previewed.statusCode).toBe(200);
    expect(previewed.json<Json>()["affected"]).toEqual({
      branches: 1,
      stock_lines: 1,
      units: 4,
      registrations: 2,
      registrations_doubled: 1,
      registrations_ended: 0,
      open_requests: 0,
      open_buying_plans: 0,
      open_offers: 0,
    });
    const merged = await merge(previewed.json<Json>()["preview_id"] as string);
    expect(merged.statusCode).toBe(201);
    expect(await registrationRow(moving["id"] as string)).toEqual({
      state: "active",
      availability: "unknown",
      variant_id: idOf(target),
      version: 2,
    });
    expect(await registrationRow(colliding["id"] as string)).toMatchObject({
      state: "removed",
      variant_id: idOf(duplicate),
      version: 2,
    });
    expect(await registrationRow(kept["id"] as string)).toMatchObject({ state: "paused", version: 2 });
    expect(await lines(idOf(target))).toEqual([{ branch_id: first, condition: "used", on_hand: 4 }]);
    const [row] = await kit.sql<{ registrations: number }[]>`
      SELECT registrations FROM app.variant_merge WHERE source_variant_id = ${idOf(duplicate)}`;
    expect(row?.registrations).toBe(2);
    const events = await kit.sql<{ aggregate_id: string; payload: Json }[]>`
      SELECT aggregate_id, payload FROM app.outbox_event
      WHERE event_type = 'branch_product.changed' AND aggregate_id = ANY(${[moving["id"], colliding["id"]] as string[]})
      ORDER BY aggregate_id`;
    expect(
      events.map((event) => [event.aggregate_id, event.payload["variant_id"], event.payload["state"]]).sort(),
    ).toEqual(
      [
        [moving["id"], idOf(target), "active"],
        [colliding["id"], idOf(duplicate), "removed"],
      ].sort(),
    );
    // The target's list at the first branch shows the moved registration under the target's card.
    const listed = (await list(boutique.owner.access, first)).json<Json>()["items"] as Json[];
    expect(listed.map((item) => [(item["variant"] as Json)["id"], item["condition"]])).toEqual([
      [idOf(target), "used"],
    ]);
  });

  it("answers PREVIEW_STALE when a duplicate's registration changed since the preview", async () => {
    const duplicate = await variant();
    const target = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Stale ${tag}`);
    const made = await registered(branch, idOf(duplicate));
    const previewed = (await preview(idOf(duplicate), idOf(target))).json<Json>();
    results(
      await change(boutique.owner.access, branch, [
        { action: "confirm", registration_id: made["id"], expected_version: 1 },
      ]),
    );
    const stale = await merge(previewed["preview_id"] as string);
    expect([stale.statusCode, codeOf(stale)]).toEqual([409, "PREVIEW_STALE"]);
    const late = await registered(branch, idOf(duplicate), "new");
    expect(late["version"]).toBe(2);
  });

  it("moves used units into the target's used line, leaving the target's new line as it was", async () => {
    const duplicate = await variant(["new", "used"]);
    const target = await variant(["new", "used"]);
    const branch = await addBranch(kit, boutique, zone.id, `Room ${tag}`);
    expect((await receive(branch, idOf(duplicate), 2, "used")).statusCode).toBe(201);
    expect((await receive(branch, idOf(target), 1)).statusCode).toBe(201);
    const previewed = await preview(idOf(duplicate), idOf(target));
    expect(previewed.statusCode).toBe(200);
    expect((await merge(previewed.json<Json>()["preview_id"] as string)).statusCode).toBe(201);
    expect(await lines(idOf(target))).toEqual([
      { branch_id: branch, condition: "new", on_hand: 1 },
      { branch_id: branch, condition: "used", on_hand: 2 },
    ]);
  });

  it("refuses to leave units in a condition the target doesn't allow, at the preview and after it", async () => {
    const duplicate = await variant(["new", "used"]);
    const newOnly = await variant(["new"]);
    const branch = await addBranch(kit, boutique, zone.id, `Coince ${tag}`);
    expect((await receive(branch, idOf(duplicate), 2, "used")).statusCode).toBe(201);
    const refused = await preview(idOf(duplicate), idOf(newOnly));
    expect([refused.statusCode, codeOf(refused), refused.json<Json>()["param"]]).toEqual([
      422,
      "INVALID_REQUEST",
      "source_variant_id",
    ]);
    // A target that allowed used at the preview, whose next version dropped it before the merge.
    const both = await variant(["new", "used"]);
    const previewed = await preview(idOf(duplicate), idOf(both));
    expect(previewed.statusCode).toBe(200);
    await publishConditions(idOf(both), ["new"]);
    const stale = await merge(previewed.json<Json>()["preview_id"] as string);
    expect([stale.statusCode, codeOf(stale)]).toEqual([409, "PREVIEW_STALE"]);
    expect(await lines(idOf(duplicate))).toEqual([{ branch_id: branch, condition: "used", on_hand: 2 }]);
    expect(await lines(idOf(both))).toEqual([]);
  });

  it("removes a duplicate's registration in a condition the target's catalog version doesn't allow", async () => {
    const duplicate = await variant(["new", "used"]);
    const target = await variant(["new"]);
    const branch = await addBranch(kit, boutique, zone.id, `Etat ${tag}`);
    const used = await registered(branch, idOf(duplicate), "used");
    const fresh = await registered(branch, idOf(duplicate), "new");
    const previewed = await preview(idOf(duplicate), idOf(target));
    expect(previewed.json<Json>()["affected"]).toMatchObject({
      registrations: 2,
      registrations_doubled: 0,
      registrations_ended: 1,
    });
    expect((await merge(previewed.json<Json>()["preview_id"] as string)).statusCode).toBe(201);
    expect(await registrationRow(used["id"] as string)).toMatchObject({
      state: "removed",
      variant_id: idOf(duplicate),
      version: 2,
    });
    expect(await registrationRow(fresh["id"] as string)).toMatchObject({
      state: "active",
      variant_id: idOf(target),
      version: 2,
    });
  });

  it("makes a batch wait for a real merge, then answers its rows archived and its changes stale (ADR-053)", async () => {
    const duplicate = await variant();
    const target = await variant();
    const [first, second] = [
      await addBranch(kit, boutique, zone.id, `Fusion A ${tag}`),
      await addBranch(kit, boutique, zone.id, `Fusion B ${tag}`),
    ];
    const standing = await registered(first, idOf(duplicate));
    const previewId = (await preview(idOf(duplicate), idOf(target))).json<Json>()["preview_id"] as string;
    // The merge takes the variants, the registrations and the lines, then waits on the duplicate's entry,
    // held here; the batches wait on the merge's variant locks.
    const [merged, registering, changing] = await behind(
      (tx) => tx`SELECT 1 FROM app.catalog_entry WHERE id = ${idOf(duplicate)} FOR UPDATE`,
      () => merge(previewId),
      [
        () => register(boutique.owner.access, second, [{ variant_id: idOf(duplicate), condition: "new" }]),
        () =>
          change(boutique.owner.access, first, [
            { action: "pause", registration_id: standing["id"], expected_version: 1 },
          ]),
      ],
    );
    expect(merged?.statusCode).toBe(201);
    expect(results(registering as LightMyRequestResponse)[0]).toMatchObject({
      outcome: "rejected",
      reason: "archived",
    });
    expect(results(changing as LightMyRequestResponse)[0]).toMatchObject({
      outcome: "rejected",
      reason: "version_conflict",
    });
    expect(await countAt(second)).toBe(0);
    expect(await registrationRow(standing["id"] as string)).toMatchObject({
      state: "active",
      variant_id: idOf(target),
      version: 2,
    });
  });

  it("makes batches wait for a real archive, then answers their rows archived (ADR-053)", async () => {
    const tv = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Archive ${tag}`);
    const paused = await registered(annexe, idOf(tv));
    results(
      await change(boutique.owner.access, annexe, [
        { action: "pause", registration_id: paused["id"], expected_version: 1 },
      ]),
    );
    const archivePreview = await catalog.send("POST", "/v1/studio/catalog-archive-previews", { entry_id: idOf(tv) });
    const previewId = archivePreview.json<Json>()["preview_id"] as string;
    const [archived, registering, resuming] = await behind(
      (tx) => tx`SELECT 1 FROM app.catalog_entry WHERE id = ${idOf(tv)} FOR UPDATE`,
      () =>
        catalog.send(
          "POST",
          "/v1/studio/catalog-archives",
          { preview_id: previewId, reason: "Retiré du catalogue" },
          { "idempotency-key": randomUUID() },
        ),
      [
        () => register(boutique.owner.access, branch, [{ variant_id: idOf(tv), condition: "new" }]),
        () =>
          change(boutique.owner.access, annexe, [
            { action: "resume", registration_id: paused["id"], expected_version: 2 },
          ]),
      ],
    );
    expect(archived?.statusCode).toBe(201);
    for (const answer of [registering, resuming]) {
      expect(results(answer as LightMyRequestResponse)[0]).toMatchObject({ outcome: "rejected", reason: "archived" });
    }
    expect(await countAt(branch)).toBe(0);
    expect(await registrationRow(paused["id"] as string)).toMatchObject({ state: "paused", version: 2 });
  });

  it("makes a batch wait while the variant is held, then reads its Stage 1 row archived", async () => {
    const duplicate = await variant();
    const target = await variant();
    const branch = await addBranch(kit, boutique, zone.id, `Race ${tag}`);
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.variant WHERE id = ${idOf(duplicate)} FOR UPDATE`,
      () => register(boutique.owner.access, branch, [{ variant_id: idOf(duplicate), condition: "new" }]),
      async (tx) => {
        await tx`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${idOf(duplicate)}`;
      },
    );
    expect(results(answer)[0]).toMatchObject({ outcome: "rejected", reason: "archived" });
    expect(await countAt(branch)).toBe(0);
    // The target, untouched, registers.
    expect((await registered(branch, idOf(target)))["state"]).toBe("active");
  });
});

/** The backends waiting on a lock `pid` holds. */
async function waitingOn(pid: number): Promise<number[]> {
  const rows = await kit.sql<{ pid: number }[]>`
    SELECT pid FROM pg_catalog.pg_stat_activity WHERE ${pid}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
  return rows.map((row) => row.pid);
}

/** Looks until `look` finds a backend, for about five seconds. */
async function seen(look: () => Promise<number[]>, what: string): Promise<number[]> {
  for (let tries = 0; ; tries += 1) {
    const found = await look();
    if (found.length > 0) return found;
    if (tries === 250) throw new Error(`branch-products: ${what} never waited`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/**
 * Holds `lock` while `first` starts and waits on it; then each of `others` starts and waits on
 * `first`'s locks; then commits, and answers all of them, in that order.
 */
async function behind(
  lock: (tx: TransactionSql) => Promise<unknown>,
  first: () => Promise<LightMyRequestResponse>,
  others: (() => Promise<LightMyRequestResponse>)[],
): Promise<LightMyRequestResponse[]> {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(first());
    const [leader = 0] = await seen(() => waitingOn(me?.pid ?? 0), "the first request");
    for (const other of others) {
      const before = new Set(await waitingOn(leader));
      started.push(other());
      await seen(async () => (await waitingOn(leader)).filter((pid) => !before.has(pid)), "a request behind the first");
    }
  });
  return Promise.all(started);
}

/** An approved representative image in the photo library, its squares made, as the worker leaves one: its id. */
async function approvedImage(): Promise<string> {
  const [upload, image] = [uid("upl"), uid("img")];
  const at = now();
  await kit.sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, checksum, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${upload}, NULL, ${admin.id}, 'catalog_image', 'image/jpeg', 120000, 'ready', 54321, 1200, 900,
            ${"a".repeat(64)}, ${at}::timestamptz + interval '15 minutes', ${at}, ${at}, ${at})`;
  await kit.sql`
    INSERT INTO app.catalog_image (id, upload_id, derivatives, sides, uploaded_by, version, created_at, updated_at)
    VALUES (${image}, ${upload}, 0, '{}', ${admin.id}, 1, ${at}, ${at})`;
  await kit.sql`
    UPDATE app.catalog_image
    SET decision = 'approved', kind = 'representative', rights_basis = 'owned', source = 'Photographie du fondateur',
        alt_text = 'Téléviseur, vu de face', approved_by = ${admin.id}, approved_at = ${at}, decided_by = ${admin.id},
        decided_at = ${at}, version = 2, updated_at = ${at}
    WHERE id = ${image}`;
  await kit.sql`UPDATE app.catalog_image SET derivatives = 1, sides = '{160,320,640,1200}' WHERE id = ${image}`;
  return image;
}

/**
 * Runs `request` while another transaction holds `lock`: once the request is seen waiting on it,
 * `during` writes in that transaction, which then commits. A request that never waits fails here.
 */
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
      if (look === 250) throw new Error("branch-products: the request never waited on the lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("branch-products: the request didn't start");
  return answer;
}
