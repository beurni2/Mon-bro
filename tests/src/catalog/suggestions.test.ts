// Buyers' missing products, slice 2d's second part (suggestCatalogProduct, listMyCatalogSuggestions,
// getMyCatalogSuggestion, answerCatalogSuggestion, getStudioCatalogSuggestion, decideCatalogSuggestion,
// and the suggestions in Studio's queue, its duplicate groups and its overview; cat §6.2, §6.3; FQ55;
// ADR-055; T7, T13, T14, T24, T54, T55; docs/plans/stage-2-submissions.md section 7): each state's moves
// and refusals, the version and the replay, who may read, an email address or a messaging link refused
// and a number kept as written (FQ80), the resolution to a published entry (a merged variant to the one it
// became), the groups across both sources, following the buyer's corrections, and a decision racing
// another, an archive and a merge on real connections.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { approvedImage } from "../pro/campaign-rows.ts";
import { shop, staff, type Person, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "./published.ts";

const kit = makeKit();
const places = new Places(kit);
let tag: string;
let admin: { access: string; id: string };
let support: { access: string; id: string };
let catalog: Catalog;
let screens: string;
let family: Json;
let awa: { access: string; id: string; phone: string };
let ben: { access: string; id: string; phone: string };
let boutique: Shop;
let clerk: Person;

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  catalog = new Catalog(kit, places, () => admin);
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Pissy ${tag}`);
  screens = await catalog.category(`Ventilation ${tag}`);
  family = await catalog.family(screens, `Ventilateur ${word("f")} ${tag}`);
  awa = await buyer(kit);
  ben = await buyer(kit);
  boutique = await shop(kit, zone.id, [screens]);
  clerk = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const idOf = (value: Json) => value["id"] as string;
const quoted = (version: number) => `"${String(version)}"`;

/** A suggestion's description, in the test's category, with a name of its own unless `overrides` say otherwise. */
const described = (overrides: Json = {}): Json => ({
  category_id: screens,
  product_name: `Ventilateur sur pied ${word("p")}`,
  brand: "Sahel Froid",
  details: "Trois vitesses, avec télécommande.",
  attributes: [size(16)],
  ...overrides,
});

function suggest(token: string, payload: Json, key: string | null = randomUUID()): Promise<LightMyRequestResponse> {
  return call(kit, "POST", "/v1/catalog/suggestions", token, {
    payload,
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

/** A suggestion by `who` (Awa unless told), its answer. */
async function made(overrides: Json = {}, who = awa): Promise<Json> {
  const answer = await suggest(who.access, described(overrides));
  if (answer.statusCode !== 201) throw new Error(`suggestions: suggesting answered ${answer.body}`);
  return answer.json<Json>();
}

function read(token: string, suggestionId: string): Promise<LightMyRequestResponse> {
  return call(kit, "GET", `/v1/catalog/suggestions/${suggestionId}`, token);
}

function answerIt(
  token: string,
  suggestionId: string,
  payload: Json,
  version: number | null,
  key: string | null = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/catalog/suggestions/${suggestionId}/answers`, token, {
    payload,
    headers: {
      ...(key === null ? {} : { "idempotency-key": key }),
      ...(version === null ? {} : { "if-match": quoted(version) }),
    },
  });
}

function decideIt(
  suggestionId: string,
  payload: Json,
  version: number | null,
  key: string = randomUUID(),
  token = admin.access,
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/studio/catalog-suggestions/${suggestionId}/decisions`, token, {
    payload,
    headers: { "idempotency-key": key, ...(version === null ? {} : { "if-match": quoted(version) }) },
  });
}

function studioRead(suggestionId: string, token = admin.access): Promise<LightMyRequestResponse> {
  return call(kit, "GET", `/v1/studio/catalog-suggestions/${suggestionId}`, token);
}

/** A published variant of the test's family; its id. */
async function variant(): Promise<string> {
  return idOf(await catalog.variant(idOf(family), `Sahel Froid ${word("v")} ${tag}`));
}

/** Runs `request` while another transaction holds `lock`, then writes `during` there and commits (as submissions.test.ts's). */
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
      if (look === 250) throw new Error("suggestions: the request never waited on the lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("suggestions: the request didn't start");
  return answer;
}

describe("a buyer's suggestion (suggestCatalogProduct)", () => {
  it("is kept as the buyer described it, waiting for Studio, its attributes labelled by their schema", async () => {
    const payload = described();
    const key = randomUUID();
    const first = await suggest(awa.access, payload, key);
    expect(first.statusCode).toBe(201);
    const suggestion = first.json<Json>();
    expect(suggestion).toMatchObject({
      status: "submitted",
      version: 1,
      exchanges: [],
      suggested: {
        category_id: screens,
        product_name: payload["product_name"],
        brand: "Sahel Froid",
        details: "Trois vitesses, avec télécommande.",
        attributes: [{ type: "number", key: "ecran_pouces", value: 16, on_card: true }],
      },
    });
    for (const absent of ["entry", "reason", "decided_at", "current", "buyer_id", "duplicates"]) {
      expect(suggestion).not.toHaveProperty(absent);
    }
    // The same key and body: the same answer, one suggestion; another body: refused.
    const again = await suggest(awa.access, payload, key);
    expect(again.json<Json>()).toEqual(suggestion);
    const [count] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.catalog_suggestion WHERE request_id IN (
        SELECT request_id FROM app.catalog_suggestion WHERE id = ${idOf(suggestion)})`;
    expect(count?.n).toBe(1);
    const changed = await suggest(awa.access, { ...payload, brand: "Autre" }, key);
    expect(changed.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    // Without a category, the name alone.
    const bare = await suggest(awa.access, { product_name: "Moustiquaire imprégnée" });
    expect(bare.statusCode).toBe(201);
    expect(bare.json<Json>()["suggested"]).toEqual({ product_name: "Moustiquaire imprégnée" });
  });

  it("keeps the feature it was made in when that isn't Trouve-moi ça, for its buyer and Studio (FQ68; T66)", async () => {
    const suggestion = await made({ feature: "daily_prices" });
    expect(suggestion["feature"]).toBe("daily_prices");
    expect(suggestion["suggested"]).not.toHaveProperty("feature");
    // Studio asks, and the buyer's correction describes the product alone: the feature stays, and can't be sent.
    const asked = await decideIt(idOf(suggestion), { outcome: "request_information", message: "Quelle taille ?" }, 1);
    expect(asked.json<Json>()["feature"]).toBe("daily_prices");
    const corrected = described({ product_name: "Riz parfumé, sac de 25 kg", attributes: undefined });
    const again = await answerIt(
      awa.access,
      idOf(suggestion),
      { message: "25 kg", suggested: { ...corrected, feature: "daily_prices" } },
      2,
    );
    expect([again.statusCode, again.json<Json>()["code"]]).toEqual([422, "INVALID_REQUEST"]);
    const answered = await answerIt(awa.access, idOf(suggestion), { message: "25 kg", suggested: corrected }, 2);
    expect(answered.json<Json>()).toMatchObject({ status: "submitted", feature: "daily_prices" });
    expect((await studioRead(idOf(suggestion))).json<Json>()["feature"]).toBe("daily_prices");
    // One made while starting a Plan d'achat says so too.
    const planned = await made({ feature: "buying_plans" });
    expect(planned["feature"]).toBe("buying_plans");
    expect((await studioRead(idOf(planned))).json<Json>()["feature"]).toBe("buying_plans");
    // Trouve-moi ça's says nothing, and no other feature is one.
    const plain = await made();
    expect(plain).not.toHaveProperty("feature");
    expect((await studioRead(idOf(plain))).json<Json>()).not.toHaveProperty("feature");
    expect((await suggest(awa.access, described({ feature: "requests" }))).statusCode).toBe(422);
  });

  it("refuses an email address or a messaging link in any of its text, naming the field (FQ80), and what the category refuses", async () => {
    for (const [payload, param] of [
      [described({ product_name: "Ventilateur awa@example.com" }), "product_name"],
      [described({ brand: "wa.me/22670123456" }), "brand"],
      [described({ details: "Écrivez à awa@example.com" }), "details"],
      [described({ product_name: "!!!" }), "product_name"],
      // Eighty characters that fold to six each: more than the folded name kept.
      [described({ product_name: "\u33af".repeat(80) }), "product_name"],
      [{ product_name: "Ventilateur", attributes: [size(16)] }, "attributes"],
      [described({ attributes: [{ type: "number", key: "poids", value: 3 }] }), "attributes"],
    ] as const) {
      const answer = await suggest(awa.access, payload);
      expect(answer.statusCode, param).toBe(422);
      expect(answer.json<Json>()["param"], JSON.stringify(payload)).toBe(param);
    }
    const unknown = await suggest(awa.access, described({ category_id: "cat_nothing_here", attributes: undefined }));
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json<Json>()["param"]).toBe("category_id");
    const [none] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.catalog_suggestion
      WHERE buyer_id = ${awa.id} AND (product_name LIKE '%@%' OR brand LIKE 'wa.me%')`;
    expect(none?.n).toBe(0);
  });

  it("keeps a number the buyer sends after the app's warning, as written, for Studio alone (FQ80, T14)", async () => {
    const sizes = await made({ details: "Pointures 39 40 41 42, ou appelez le 70 12 34 56" });
    expect((sizes["suggested"] as Json)["details"]).toBe("Pointures 39 40 41 42, ou appelez le 70 12 34 56");
    const studio = (await studioRead(idOf(sizes))).json<Json>();
    expect((studio["suggested"] as Json)["details"]).toBe("Pointures 39 40 41 42, ou appelez le 70 12 34 56");
    expect(JSON.stringify(studio)).not.toContain(awa.phone);
  });

  it("asks for an Idempotency-Key", async () => {
    const answer = await suggest(awa.access, described(), null);
    expect(answer.statusCode).toBe(422);
    expect(answer.json<Json>()["param"]).toBe("Idempotency-Key");
  });
});

describe("reading one's suggestions (getMyCatalogSuggestion, listMyCatalogSuggestions)", () => {
  it("is the buyer's alone: another buyer, a shop's staff and a guessed id all find nothing (T7)", async () => {
    const suggestion = await made();
    expect((await read(awa.access, idOf(suggestion))).json<Json>()).toEqual(suggestion);
    const missing = await read(awa.access, "csg_nothing_here");
    expect(missing.statusCode).toBe(404);
    for (const token of [ben.access, clerk.access, boutique.owner.access]) {
      expect(comparable(await read(token, idOf(suggestion)))).toBe(comparable(missing));
    }
    // A Studio session reads it through Studio's operations only.
    expect((await read(admin.access, idOf(suggestion))).statusCode).toBe(401);
  });

  it("lists the buyer's own, newest first, by status, a page at a time", async () => {
    const older = await made({}, ben);
    kit.clock.advance(1_000);
    const newer = await made({}, ben);
    kit.clock.advance(1_000);
    const asked = await made({}, ben);
    await decideIt(idOf(asked), { outcome: "request_information", message: "Quelle taille ?" }, 1);
    await made({}, awa);
    const all = await call(kit, "GET", "/v1/me/catalog-suggestions", ben.access);
    expect(all.json<Json>()["items"]).toHaveLength(3);
    expect((all.json<Json>()["items"] as Json[]).map(idOf)).toEqual([idOf(asked), idOf(newer), idOf(older)]);
    const first = await call(kit, "GET", "/v1/me/catalog-suggestions?status=submitted&limit=1", ben.access);
    expect((first.json<Json>()["items"] as Json[]).map(idOf)).toEqual([idOf(newer)]);
    const cursor = first.json<Json>()["next_cursor"] as string;
    const second = await call(
      kit,
      "GET",
      `/v1/me/catalog-suggestions?status=submitted&limit=1&cursor=${cursor}`,
      ben.access,
    );
    expect((second.json<Json>()["items"] as Json[]).map(idOf)).toEqual([idOf(older)]);
    expect(second.json<Json>()).not.toHaveProperty("next_cursor");
    // Another buyer's id is no cursor.
    const foreign = await call(kit, "GET", `/v1/me/catalog-suggestions?cursor=${idOf(older)}`, awa.access);
    expect(foreign.json<Json>()["param"]).toBe("cursor");
  });
});

describe("Studio's requests and the buyer's answers (decideCatalogSuggestion, answerCatalogSuggestion)", () => {
  it("asks; the buyer reads the message alone, answers with a correction, and it waits for Studio again", async () => {
    const suggestion = await made({ category_id: undefined, attributes: undefined, brand: undefined });
    const asked = await decideIt(
      idOf(suggestion),
      { outcome: "request_information", message: "Quelle marque, et quelle taille ?", reason: "Note : doublon ?" },
      1,
    );
    expect(asked.statusCode).toBe(201);
    expect(asked.json<Json>()).toMatchObject({
      status: "needs_information",
      version: 2,
      exchanges: [{ kind: "request", message: "Quelle marque, et quelle taille ?", reason: "Note : doublon ?" }],
    });
    expect((asked.json<Json>()["exchanges"] as Json[])[0]?.["by"]).toMatchObject({ user_id: admin.id });
    const seen = (await read(awa.access, idOf(suggestion))).json<Json>();
    expect(seen["exchanges"]).toEqual([
      { kind: "request", message: "Quelle marque, et quelle taille ?", at: expect.any(String) as unknown },
    ]);
    expect(JSON.stringify(seen)).not.toContain("doublon");
    expect(JSON.stringify(seen)).not.toContain(admin.id);
    const corrected = described({ product_name: `Ventilateur SF16 ${word("c")}` });
    const answer = await answerIt(
      awa.access,
      idOf(suggestion),
      { message: "Sahel Froid, 16 pouces.", suggested: corrected },
      2,
    );
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()).toMatchObject({
      status: "submitted",
      version: 3,
      suggested: { product_name: suggestion["suggested"] && (suggestion["suggested"] as Json)["product_name"] },
      current: { category_id: screens, product_name: corrected["product_name"], brand: "Sahel Froid" },
    });
    expect((answer.json<Json>()["exchanges"] as Json[])[1]).toMatchObject({
      kind: "answer",
      message: "Sahel Froid, 16 pouces.",
      corrected: { product_name: corrected["product_name"] },
    });
    const studio = (await studioRead(idOf(suggestion))).json<Json>();
    expect(studio).toMatchObject({
      status: "submitted",
      version: 3,
      current: { product_name: corrected["product_name"] },
    });
    expect(JSON.stringify(studio)).not.toContain(awa.id);
    expect(JSON.stringify(studio)).not.toContain(awa.phone.slice(-8));
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${idOf(suggestion)}
      ORDER BY occurred_at, aggregate_version`;
    expect(events.map((event) => event.event_type)).toEqual([
      "catalog_suggestion.information_requested",
      "catalog_suggestion.answered",
    ]);
    expect(JSON.stringify(events)).not.toContain("Sahel");
  });

  it("refuses an answer out of turn, stale, without its version or key, or holding contact details", async () => {
    const suggestion = await made();
    const notAsked = await answerIt(awa.access, idOf(suggestion), { message: "Bonjour" }, 1);
    expect(notAsked.json<Json>()["code"]).toBe("STATE_CONFLICT");
    await decideIt(idOf(suggestion), { outcome: "request_information", message: "Quelle taille ?" }, 1);
    expect((await answerIt(awa.access, idOf(suggestion), { message: "16" }, 1)).json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 2,
    });
    expect((await answerIt(awa.access, idOf(suggestion), { message: "16" }, null)).json<Json>()["param"]).toBe(
      "If-Match",
    );
    const keyless = await answerIt(awa.access, idOf(suggestion), { message: "16" }, 2, null);
    expect(keyless.json<Json>()["param"]).toBe("Idempotency-Key");
    for (const [payload, param] of [
      [{ message: "Écris-moi sur wa.me/22670123456" }, "message"],
      [{ message: "16", suggested: described({ details: "t.me/awa_boutique" }) }, "suggested.details"],
      [{ message: "16", suggested: { product_name: "Ventilateur", attributes: [size(16)] } }, "suggested.attributes"],
    ] as const) {
      const refused = await answerIt(awa.access, idOf(suggestion), payload, 2);
      expect(refused.statusCode, param).toBe(422);
      expect(refused.json<Json>()["param"]).toBe(param);
    }
    // Another buyer, with or without a key: as if it didn't exist (T7).
    for (const key of [randomUUID(), null]) {
      const other = await answerIt(ben.access, idOf(suggestion), { message: "16" }, 2, key);
      expect(other.statusCode).toBe(404);
    }
    expect((await read(awa.access, idOf(suggestion))).json<Json>()).toMatchObject({
      status: "needs_information",
      version: 2,
    });
  });
});

describe("Studio's decision on a suggestion (decideCatalogSuggestion)", () => {
  it("resolves it to a published family or variant, which the buyer reads as the catalog shows it", async () => {
    const toFamily = await made();
    const resolved = await decideIt(
      idOf(toFamily),
      { outcome: "resolve", entry_id: idOf(family), reason: "Famille déjà au catalogue." },
      1,
    );
    expect(resolved.statusCode).toBe(201);
    expect(resolved.json<Json>()).toMatchObject({
      status: "resolved",
      version: 2,
      entry: { id: idOf(family), kind: "family" },
      decided_by: { user_id: admin.id },
    });
    expect(resolved.json<Json>()).not.toHaveProperty("reason");
    const seen = (await read(awa.access, idOf(toFamily))).json<Json>();
    const card = (await call(kit, "GET", `/v1/catalog/entries/${idOf(family)}`, undefined)).json<Json>();
    expect(seen["entry"]).toEqual(card);
    expect(seen).not.toHaveProperty("reason");
    expect(JSON.stringify(seen)).not.toContain("Famille déjà");
    const toVariant = await made();
    const variantId = await variant();
    const exact = await decideIt(idOf(toVariant), { outcome: "resolve", entry_id: variantId }, 1);
    expect(exact.json<Json>()["entry"]).toMatchObject({ id: variantId, kind: "variant" });
    const [audited] = await kit.sql<{ action: string; reason: string | null }[]>`
      SELECT action, reason FROM app.audit_event WHERE target_id = ${idOf(toFamily)}`;
    expect(audited).toEqual({ action: "catalog_suggestion.resolve", reason: "Famille déjà au catalogue." });
    const [event] = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${idOf(toVariant)}`;
    expect(event).toEqual({
      event_type: "catalog_suggestion.decided",
      payload: { suggestion_id: idOf(toVariant), buyer_id: awa.id, status: "resolved", entry_id: variantId },
    });
    // Decided once.
    const again = await decideIt(idOf(toVariant), { outcome: "reject", reason: "Non." }, 2);
    expect(again.json<Json>()["code"]).toBe("STATE_CONFLICT");
  });

  it("shows its buyer the product's main photograph alone, as any card does (ADR-084)", async () => {
    const at = "2026-12-02T08:40:00Z";
    const photos = [await approvedImage(kit.sql, admin.id, at), await approvedImage(kit.sql, admin.id, at)];
    const draft = await catalog.variantDraft(idOf(family), `Sahel Froid ${word("v")} ${tag}`);
    const shown = await catalog.publish(await catalog.save(draft, { image_ids: photos }));
    const suggestion = await made();
    await decideIt(idOf(suggestion), { outcome: "resolve", entry_id: idOf(shown) }, 1);
    const alone = (await call(kit, "GET", `/v1/catalog/entries/${idOf(shown)}`, undefined)).json<Json>();
    expect((alone["images"] as Json[]).map(idOf)).toEqual(photos);
    const entry = (await read(awa.access, idOf(suggestion))).json<Json>()["entry"] as Json;
    expect(entry).not.toHaveProperty("images");
    expect({ ...entry, images: alone["images"] }).toEqual(alone);
  });

  it("resolves a merged variant to the one it became", async () => {
    const source = await variant();
    const target = await variant();
    const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: source, target_variant_id: target },
    });
    const merge = await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
      payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Doublon du même ventilateur" },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(merge.statusCode).toBe(201);
    const suggestion = await made();
    const resolved = await decideIt(idOf(suggestion), { outcome: "resolve", entry_id: source }, 1);
    expect(resolved.statusCode).toBe(201);
    expect(resolved.json<Json>()["entry"]).toMatchObject({ id: target, kind: "variant" });
  });

  it("refuses an entry that isn't published, an archived one and an unknown one, naming entry_id", async () => {
    const draft = await catalog.familyDraft(screens, `Brouillon ${word("d")} ${tag}`);
    const archived = await variant();
    await catalog.archive(archived);
    for (const entryId of [idOf(draft), archived, "ent_nothing_here"]) {
      const suggestion = await made();
      const refused = await decideIt(idOf(suggestion), { outcome: "resolve", entry_id: entryId }, 1);
      expect(refused.statusCode, entryId).toBe(422);
      expect(refused.json<Json>()["param"]).toBe("entry_id");
      expect((await read(awa.access, idOf(suggestion))).json<Json>()["status"]).toBe("submitted");
    }
  });

  it("rejects it with the reason the buyer reads", async () => {
    const suggestion = await made();
    const rejected = await decideIt(idOf(suggestion), { outcome: "reject", reason: "Ce n’est pas un produit." }, 1);
    expect(rejected.json<Json>()).toMatchObject({ status: "rejected", reason: "Ce n’est pas un produit." });
    expect((await read(awa.access, idOf(suggestion))).json<Json>()).toMatchObject({
      status: "rejected",
      reason: "Ce n’est pas un produit.",
      decided_at: expect.any(String) as unknown,
    });
  });

  it("checks the version, the state, the key's replay, and who may decide", async () => {
    const suggestion = await made();
    expect((await decideIt(idOf(suggestion), { outcome: "reject", reason: "Non." }, null)).json<Json>()["param"]).toBe(
      "If-Match",
    );
    expect((await decideIt(idOf(suggestion), { outcome: "reject", reason: "Non." }, 4)).json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 1,
    });
    const key = randomUUID();
    const asked = await decideIt(idOf(suggestion), { outcome: "request_information", message: "Taille ?" }, 1, key);
    const replay = await decideIt(idOf(suggestion), { outcome: "request_information", message: "Taille ?" }, 1, key);
    expect(replay.json<Json>()).toEqual(asked.json<Json>());
    const waiting = await decideIt(idOf(suggestion), { outcome: "resolve", entry_id: idOf(family) }, 2);
    expect(waiting.json<Json>()["code"]).toBe("STATE_CONFLICT");
    const forbidden = await decideIt(
      idOf(suggestion),
      { outcome: "reject", reason: "Non." },
      2,
      randomUUID(),
      support.access,
    );
    expect(forbidden.statusCode).toBe(403);
    expect((await studioRead(idOf(suggestion), support.access)).statusCode).toBe(403);
    expect((await studioRead("csg_nothing_here")).statusCode).toBe(404);
    expect((await decideIt("csg_nothing_here", { outcome: "reject", reason: "Non." }, 1)).statusCode).toBe(404);
  });
});

describe("Studio's queue and duplicate groups, across shops and buyers (cat §6.2)", () => {
  it("lists both sources, oldest first, a buyer's by its id alone, each with its group's count", async () => {
    const name = `Climatiseur mural ${word("g")}`;
    const proposal = await call(kit, "POST", "/v1/catalog/proposals", clerk.access, {
      payload: {
        branch_id: boutique.branchId,
        proposed: { category_id: screens, product_name: name, brand: "Sahel Froid", pack: { count: 1 }, specs: [] },
      },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(proposal.statusCode).toBe(201);
    kit.clock.advance(1_000);
    // The same name, written another way: one group. Without a category, or in no category, another.
    const same = await made({ product_name: name.toUpperCase().replace("CLIMATISEUR ", "CLIMATISEUR  ") });
    expect((same["suggested"] as Json)["product_name"]).toContain("CLIMATISEUR  MURAL");
    kit.clock.advance(1_000);
    const loose = await made({ product_name: name, category_id: undefined, attributes: undefined }, ben);
    const queue = await call(kit, "GET", "/v1/studio/catalog-submissions?status=submitted&limit=100", admin.access);
    expect(queue.statusCode).toBe(200);
    const items = queue.json<Json>()["items"] as Json[];
    const byId = new Map(items.map((item) => [idOf(item), item]));
    expect(byId.get(idOf(proposal.json<Json>()))).toMatchObject({ source: "shop", duplicates: 1 });
    expect(byId.get(idOf(same))).toEqual({
      source: "buyer",
      id: idOf(same),
      product_name: (same["suggested"] as Json)["product_name"],
      category_id: screens,
      duplicates: 1,
      created_at: same["created_at"],
      status: "submitted",
    });
    expect(byId.get(idOf(loose))).toMatchObject({ source: "buyer", duplicates: 0 });
    expect(byId.get(idOf(loose))).not.toHaveProperty("category_id");
    const order = items.map(idOf);
    expect(order.indexOf(idOf(proposal.json<Json>()))).toBeLessThan(order.indexOf(idOf(same)));
    expect(JSON.stringify(queue.json<Json>())).not.toContain(awa.id);
    // Each side's group names the other: the shop's by its branch, the buyer's by its id alone.
    const shopSide = (
      await call(kit, "GET", `/v1/studio/catalog-proposals/${idOf(proposal.json<Json>())}`, admin.access)
    ).json<Json>();
    expect(shopSide["duplicates"]).toEqual([{ id: idOf(same), source: "buyer" }]);
    const buyerSide = (await studioRead(idOf(same))).json<Json>();
    expect(buyerSide["duplicates"]).toEqual([
      expect.objectContaining({ id: idOf(proposal.json<Json>()), source: "shop" }),
    ]);
    expect(((buyerSide["duplicates"] as Json[])[0]?.["branch"] as Json)["id"]).toBe(boutique.branchId);
    // No shop learns of the buyer's (the shop's own read has no group).
    const shopRead = await call(kit, "GET", `/v1/catalog/proposals/${idOf(proposal.json<Json>())}`, clerk.access);
    expect(JSON.stringify(shopRead.json<Json>())).not.toContain(idOf(same));
    // By source and by a buyer's own status.
    const buyers = await call(kit, "GET", "/v1/studio/catalog-submissions?source=buyer&limit=100", admin.access);
    expect((buyers.json<Json>()["items"] as Json[]).every((item) => item["source"] === "buyer")).toBe(true);
    await decideIt(idOf(loose), { outcome: "resolve", entry_id: idOf(family) }, 1);
    const resolved = await call(kit, "GET", "/v1/studio/catalog-submissions?status=resolved&limit=100", admin.access);
    expect((resolved.json<Json>()["items"] as Json[]).map(idOf)).toContain(idOf(loose));
    expect((resolved.json<Json>()["items"] as Json[]).every((item) => item["source"] === "buyer")).toBe(true);
    const shopsResolved = await call(
      kit,
      "GET",
      "/v1/studio/catalog-submissions?status=resolved&source=shop",
      admin.access,
    );
    expect(shopsResolved.json<Json>()["items"]).toEqual([]);
  });

  it("groups by each one's current description, waiting for Studio or for its submitter", async () => {
    const name = `Glacière ${word("c")}`;
    const proposal = await call(kit, "POST", "/v1/catalog/proposals", clerk.access, {
      payload: {
        branch_id: boutique.branchId,
        proposed: { category_id: screens, product_name: name, pack: { count: 1 }, specs: [] },
      },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(proposal.statusCode).toBe(201);
    const shopId = idOf(proposal.json<Json>());
    // Sent without a category under another name, then corrected to the shop's product.
    const first = `Boîte froide ${word("b")}`;
    const corrected = await made({ product_name: first, category_id: undefined, attributes: undefined });
    await decideIt(idOf(corrected), { outcome: "request_information", message: "Quel produit exactement ?" }, 1);
    const answered = await answerIt(
      awa.access,
      idOf(corrected),
      { message: "Celle-ci", suggested: { category_id: screens, product_name: name } },
      2,
    );
    expect(answered.statusCode).toBe(201);
    // Another, waiting for its buyer's answer, still counts.
    const asked = await made({ product_name: name }, ben);
    await decideIt(idOf(asked), { outcome: "request_information", message: "Quelle contenance ?" }, 1);
    // One named as `corrected` was first sent: no longer its group.
    const formerly = await made({ product_name: first, category_id: undefined, attributes: undefined }, ben);
    const queue = await call(kit, "GET", "/v1/studio/catalog-submissions?limit=100", admin.access);
    const all = new Map<string, Json>();
    let page = queue.json<Json>();
    for (;;) {
      for (const item of page["items"] as Json[]) all.set(idOf(item), item);
      const cursor = page["next_cursor"] as string | undefined;
      if (cursor === undefined) break;
      page = (
        await call(kit, "GET", `/v1/studio/catalog-submissions?limit=100&cursor=${cursor}`, admin.access)
      ).json<Json>();
    }
    expect(all.get(shopId)).toMatchObject({ duplicates: 2 });
    expect(all.get(idOf(corrected))).toMatchObject({ duplicates: 2, category_id: screens, product_name: name });
    expect(all.get(idOf(asked))).toMatchObject({ duplicates: 2, status: "needs_information" });
    expect(all.get(idOf(formerly))).toMatchObject({ duplicates: 0 });
    // The detail views name the same groups.
    const shopSide = (await call(kit, "GET", `/v1/studio/catalog-proposals/${shopId}`, admin.access)).json<Json>();
    expect((shopSide["duplicates"] as Json[]).map(idOf).sort()).toEqual([idOf(corrected), idOf(asked)].sort());
    const buyerSide = (await studioRead(idOf(corrected))).json<Json>();
    expect((buyerSide["duplicates"] as Json[]).map(idOf).sort()).toEqual([shopId, idOf(asked)].sort());
    expect((await studioRead(idOf(formerly))).json<Json>()["duplicates"]).toEqual([]);
  });

  it("pages through both sources with one cursor", async () => {
    await made();
    kit.clock.advance(1_000);
    await made();
    const first = await call(kit, "GET", "/v1/studio/catalog-submissions?limit=1", admin.access);
    const seen = new Set<string>((first.json<Json>()["items"] as Json[]).map(idOf));
    let cursor = first.json<Json>()["next_cursor"] as string | undefined;
    let pages = 1;
    while (cursor !== undefined && pages < 500) {
      const next = await call(kit, "GET", `/v1/studio/catalog-submissions?limit=50&cursor=${cursor}`, admin.access);
      for (const item of next.json<Json>()["items"] as Json[]) {
        expect(seen.has(idOf(item))).toBe(false);
        seen.add(idOf(item));
      }
      cursor = next.json<Json>()["next_cursor"] as string | undefined;
      pages += 1;
    }
    const [total] = await kit.sql<{ n: number }[]>`
      SELECT (SELECT count(*) FROM app.catalog_proposal)::int + (SELECT count(*) FROM app.catalog_suggestion)::int AS n`;
    expect(seen.size).toBe(total?.n);
  });

  it("counts the suggestions waiting for Studio in the overview's queue", async () => {
    const before = await call(kit, "GET", "/v1/studio/overview", admin.access);
    const open = (answer: LightMyRequestResponse) =>
      (answer.json<Json>()["queues"] as Json[]).find((queue) => queue["queue"] === "catalog_proposals")?.["open"];
    const suggestion = await made();
    expect(open(await call(kit, "GET", "/v1/studio/overview", admin.access))).toBe((open(before) as number) + 1);
    await decideIt(idOf(suggestion), { outcome: "request_information", message: "Taille ?" }, 1);
    expect(open(await call(kit, "GET", "/v1/studio/overview", admin.access))).toBe(open(before));
  });
});

describe("a decision racing another and the catalog (T24; ADR-055)", () => {
  it("waits for another decision under way, then sees the suggestion moved", async () => {
    const suggestion = await made();
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.catalog_suggestion WHERE id = ${idOf(suggestion)} FOR UPDATE`,
      () => decideIt(idOf(suggestion), { outcome: "resolve", entry_id: idOf(family) }, 1),
      async (tx) => {
        await tx`UPDATE app.catalog_suggestion SET status = 'rejected', version = 2, reason = 'Non.',
                        decided_by = ${admin.id}, decided_at = now() WHERE id = ${idOf(suggestion)}`;
      },
    );
    expect(answer.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
  });

  it("waits for a variant's archive under way, then refuses it", async () => {
    const variantId = await variant();
    const suggestion = await made();
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.variant WHERE id = ${variantId} FOR UPDATE`,
      () => decideIt(idOf(suggestion), { outcome: "resolve", entry_id: variantId }, 1),
      async (tx) => {
        await tx`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${variantId}`;
      },
    );
    expect(answer.json<Json>()["param"]).toBe("entry_id");
    expect((await read(awa.access, idOf(suggestion))).json<Json>()["status"]).toBe("submitted");
  });

  it("waits for a merge under way, then resolves to the variant it became", async () => {
    const source = await variant();
    const target = await variant();
    const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: source, target_variant_id: target },
    });
    const suggestion = await made();
    // The merge's own writes (studio-merge.ts), under the duplicate's lock: its record, then the variant.
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.variant WHERE id = ${source} FOR UPDATE`,
      () => decideIt(idOf(suggestion), { outcome: "resolve", entry_id: source }, 1),
      async (tx) => {
        await tx`
          INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                         movements, registrations, merged_at)
          VALUES (${`vmg_${word("m")}`}, ${preview.json<Json>()["preview_id"] as string}, ${source}, ${target},
                  'Doublon du même ventilateur', ${admin.id}, 0, 0, now())`;
        await tx`UPDATE app.variant SET status = 'merged', merged_into = ${target}, version = version + 1
                 WHERE id = ${source}`;
      },
    );
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()["entry"]).toMatchObject({ id: target, kind: "variant" });
  });

  it("lets a merged variant go before waiting for the one it became (T24: one variant at a time)", async () => {
    const source = await variant();
    const target = await variant();
    const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: source, target_variant_id: target },
    });
    const merge = await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
      payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Doublon du même ventilateur" },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(merge.statusCode).toBe(201);
    const suggestion = await made();
    // As a stale preview of the same pair does: the target, then the merged source, each for update.
    // Were the resolution still holding the source while it waited for the target, this would deadlock.
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.variant WHERE id = ${target} FOR UPDATE`,
      () => decideIt(idOf(suggestion), { outcome: "resolve", entry_id: source }, 1),
      async (tx) => {
        await tx`SELECT 1 FROM app.variant WHERE id = ${source} FOR UPDATE`;
      },
    );
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()["entry"]).toMatchObject({ id: target, kind: "variant" });
  });

  it("answers an unknown suggestion at once, before waiting on the entry it names", async () => {
    const variantId = await variant();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const answer = await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.variant WHERE id = ${variantId} FOR UPDATE`;
      const late = new Promise<"waited">((resolve) => {
        timer = setTimeout(() => {
          resolve("waited");
        }, 5_000);
      });
      return Promise.race([decideIt("csg_nothing_here", { outcome: "resolve", entry_id: variantId }, 1), late]);
    });
    clearTimeout(timer);
    expect(answer === "waited" ? answer : answer.statusCode).toBe(404);
  });

  it("waits for a family's archive under way, then refuses it", async () => {
    const archived = await catalog.family(screens, `Ventilateur ${word("a")} ${tag}`);
    const suggestion = await made();
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.catalog_entry WHERE id = ${idOf(archived)} FOR NO KEY UPDATE`,
      () => decideIt(idOf(suggestion), { outcome: "resolve", entry_id: idOf(archived) }, 1),
      async (tx) => {
        await tx`UPDATE app.catalog_entry SET archived_at = now(), updated_at = now(), version = version + 1
                 WHERE id = ${idOf(archived)}`;
      },
    );
    expect(answer.json<Json>()["param"]).toBe("entry_id");
  });
});
