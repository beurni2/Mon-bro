// The photo library through the API (createStudioCatalogUpload, listStudioCatalogImages,
// getStudioCatalogImage, createCatalogImageReadUrl, decideCatalogImage, revokeCatalogImage, and the
// entries and public cards that name its images; cat §4.1 to §4.3; S02 / Photothèque; ADR-046,
// ADR-054; T6, T7, T14, T54, T64, T71; docs/plans/stage-2-catalog-photos.md section 5), against
// Postgres as `monbro_app`, with the fake clock, the fake Storage and the worker run by hand: Studio's
// admin alone uploads, reads and decides; an image's state is its upload's and Studio's decision; its
// original is read through a URL signed for minutes; an approved image is public only by its squares,
// once made; an entry names an approved image, an exact one on its own variant alone; a revocation
// changes no version, and every read shows the replacement or the placeholder from its commit.
import { createHash, randomUUID } from "node:crypto";
import {
  fakeEmbedding,
  derivativePath,
  FAKE_STORAGE_BASE,
  plantedPhoto,
  SQUARE_SIDES,
  workOnce,
  type WorkerDeps,
} from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { Catalog, word } from "./published.ts";

const kit = makeKit();
const places = new Places(kit);
const logs: string[] = [];
const deps: WorkerDeps = {
  sql: kit.sql,
  clock: kit.clock,
  storage: kit.storage,
  embedding: fakeEmbedding(),
};
let admin: { access: string; id: string };
let support: { access: string; id: string };
let shopper: { access: string };
let catalog: Catalog;
let tag: string;
let screens: string;

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  shopper = await buyer(kit);
  catalog = new Catalog(kit, places, () => admin);
  screens = await catalog.category(`Écrans ${tag}`);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});
beforeEach(async () => {
  // Other files' jobs share the database: this file's worker runs meet only its own.
  await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
});

const PRIVATE = "monbro-private";
const PUBLIC = "monbro-public";
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const paramOf = (answer: LightMyRequestResponse) => answer.json<Json>()["param"];
const idOf = (value: Json) => value["id"] as string;

interface Ticket {
  image_id: string;
  upload: { upload_id: string; upload_url: string; headers: { name: string; value: string }[]; expires_at: string };
}

function send(
  method: "GET" | "POST" | "PUT",
  url: string,
  options: { payload?: Json; headers?: Record<string, string>; token?: string } = {},
) {
  kit.clock.advance(1_000);
  return call(kit, method, url, options.token ?? admin.access, options);
}

function ask(body: Json, key: string = randomUUID(), token = admin.access) {
  return send("POST", "/v1/studio/catalog-images", { payload: body, headers: { "idempotency-key": key }, token });
}

/** Works every due job until none is due at the clock's time (at most 50). */
async function drain(): Promise<void> {
  for (let index = 0; index < 50; index += 1) {
    if ((await workOnce(deps, { log: { write: (line) => void logs.push(line) }, random: () => 0 })) === "idle") return;
  }
  throw new Error("images: the worker still had jobs after 50");
}

/** A new image whose file arrived, as Studio puts it, and that the worker then checked. */
async function uploaded(bytes: Uint8Array, contentType = "image/jpeg"): Promise<Ticket> {
  const answer = await ask({ content_type: contentType, byte_size: bytes.length });
  expect(answer.statusCode).toBe(201);
  const ticket = answer.json<Ticket>();
  expect(kit.storage.arrive(ticket.upload.upload_url, bytes, contentType)).toBe(true);
  await drain();
  return ticket;
}

const read = (id: string, token = admin.access) => send("GET", `/v1/studio/catalog-images/${id}`, { token });

async function image(id: string): Promise<Json> {
  const answer = await read(id);
  expect(answer.statusCode).toBe(200);
  return answer.json<Json>();
}

/** A checked image, waiting for Studio. */
async function toReview(width = 800, height = 600): Promise<Json> {
  const ticket = await uploaded(await plantedPhoto(width, height, "jpeg"));
  const made = await image(ticket.image_id);
  expect(made["state"]).toBe("to_review");
  return made;
}

function decide(subject: Json, body: Json, options: { version?: number | null; key?: string; token?: string } = {}) {
  const version = options.version === undefined ? (subject["version"] as number) : options.version;
  return send("POST", `/v1/studio/catalog-images/${idOf(subject)}/decisions`, {
    payload: body,
    headers: {
      "idempotency-key": options.key ?? randomUUID(),
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
    },
    ...(options.token === undefined ? {} : { token: options.token }),
  });
}

const approval = (shows: Json, alt = "Téléviseur Écranor, vu de face"): Json => ({
  outcome: "approve",
  shows,
  rights_basis: "owned",
  source: "Photographie du fondateur",
  alt_text: alt,
  identity_checked: true,
});

/** An approved image, its squares made, as Studio reads it. */
async function approved(shows: Json = { kind: "representative" }, width?: number, height?: number): Promise<Json> {
  const subject = await toReview(width, height);
  const answer = await decide(subject, approval(shows));
  expect(answer.statusCode).toBe(201);
  await drain();
  return image(idOf(subject));
}

function revoke(subject: Json, body: Json, version = subject["version"] as number, key: string = randomUUID()) {
  return send("POST", `/v1/studio/catalog-images/${idOf(subject)}/revocations`, {
    payload: body,
    headers: { "idempotency-key": key, "if-match": `"${String(version)}"` },
  });
}

const publicEntry = async (id: string): Promise<Json> =>
  (await kit.app.inject({ method: "GET", url: `/v1/catalog/entries/${id}` })).json<Json>();
const studioEntry = async (id: string): Promise<Json> =>
  (await send("GET", `/v1/studio/catalog-entries/${id}`)).json<Json>();
const squaresOf = (id: string, number = 1) =>
  SQUARE_SIDES.map((side) => ({
    width: side,
    url: `${FAKE_STORAGE_BASE}/object/public/${PUBLIC}/${derivativePath(id, number, side)}`,
  }));

describe("the upload", () => {
  it("makes an image and a signed URL for Studio's admin alone, replaying a fresh URL until the file arrives", async () => {
    const body = { content_type: "image/jpeg", byte_size: 4_000 };
    expect(codeOf(await ask(body, randomUUID(), support.access))).toBe("FORBIDDEN");
    expect((await ask(body, randomUUID(), shopper.access)).statusCode).toBeGreaterThanOrEqual(401);
    const keyless = await send("POST", "/v1/studio/catalog-images", { payload: body });
    expect([keyless.statusCode, paramOf(keyless)]).toEqual([422, "Idempotency-Key"]);

    const key = randomUUID();
    const first = await ask(body, key);
    expect(first.statusCode).toBe(201);
    const ticket = first.json<Ticket>();
    expect(ticket.image_id).toMatch(/^img_/u);
    expect(ticket.upload.upload_url).toMatch(
      new RegExp(`/object/upload/sign/${PRIVATE}/pending/${ticket.upload.upload_id}\\?token=`, "u"),
    );
    expect(ticket.upload.headers).toEqual([
      { name: "Content-Type", value: "image/jpeg" },
      { name: "Cache-Control", value: "no-store" },
    ]);
    const fresh = await image(ticket.image_id);
    expect(fresh).toMatchObject({ state: "uploading", content_type: "image/jpeg", used_by: [], version: 1 });
    expect(fresh["uploaded_by"]).toMatchObject({ user_id: admin.id });
    expect(fresh).not.toHaveProperty("width");

    // The same key and body: the same image, a fresh URL to the same object; another body: 409.
    const again = await ask(body, key);
    expect(again.statusCode).toBe(201);
    const replayed = again.json<Ticket>();
    expect([replayed.image_id, replayed.upload.upload_id]).toEqual([ticket.image_id, ticket.upload.upload_id]);
    expect(replayed.upload.upload_url).not.toBe(ticket.upload.upload_url);
    expect(codeOf(await ask({ ...body, byte_size: 4_001 }, key))).toBe("IDEMPOTENCY_MISMATCH");

    // Its file arrived: a replay would make a second object nothing checks.
    expect(kit.storage.arrive(replayed.upload.upload_url, await plantedPhoto(800, 600, "jpeg"), "image/jpeg")).toBe(
      true,
    );
    await drain();
    expect(codeOf(await ask(body, key))).toBe("STATE_CONFLICT");
    const [audited] = await kit.sql<{ actor_id: string; reason: string | null }[]>`
      SELECT actor_id, reason FROM app.audit_event WHERE action = 'catalog_image.create' AND target_id = ${ticket.image_id}`;
    expect(audited).toEqual({ actor_id: admin.id, reason: null });
  });

  it("reads each image's state from its upload and Studio's decision, newest first, by state", async () => {
    const photo = await plantedPhoto(900, 700, "webp");
    const checked = await uploaded(photo, "image/webp");
    const small = await uploaded(await plantedPhoto(300, 200, "jpeg"));
    const lying = await uploaded(Buffer.from("not a picture at all"), "image/png");
    const waiting = (await ask({ content_type: "image/png", byte_size: 9_000 })).json<Ticket>();

    const ok = await image(checked.image_id);
    const copy = kit.storage.objects.get(`${PRIVATE}/checked/${checked.upload.upload_id}`);
    expect(ok).toMatchObject({ state: "to_review", content_type: "image/webp", width: 900, height: 700 });
    expect(ok["checksum"]).toBe(
      createHash("sha256")
        .update(copy?.bytes ?? new Uint8Array())
        .digest("hex"),
    );
    expect(ok).not.toHaveProperty("refusal");
    expect(await image(small.image_id)).toMatchObject({ state: "refused", refusal: "dimensions" });
    expect(await image(lying.image_id)).toMatchObject({ state: "refused", refusal: "type" });
    expect(await image(waiting.image_id)).toMatchObject({ state: "uploading" });
    expect(codeOf(await read(`img_${word("x")}`))).toBe("NOT_FOUND");
    expect(codeOf(await read(checked.image_id, support.access))).toBe("FORBIDDEN");

    // Newest first, one page at a time; by state.
    const pageOf = async (query: string) => {
      const answer = await send("GET", `/v1/studio/catalog-images?${query}`);
      expect(answer.statusCode).toBe(200);
      return answer.json<{ items: Json[]; next_cursor?: string }>();
    };
    const first = await pageOf("limit=2");
    expect(first.items.map(idOf)).toEqual([waiting.image_id, lying.image_id]);
    const second = await pageOf(`limit=2&cursor=${first.next_cursor ?? ""}`);
    expect(second.items.map(idOf)).toEqual([small.image_id, checked.image_id]);
    const refused = await pageOf("state=refused&limit=100");
    expect(refused.items.map(idOf)).toEqual(expect.arrayContaining([small.image_id, lying.image_id]));
    expect(refused.items.every((item) => item["state"] === "refused")).toBe(true);
    const cursorless = await send("GET", `/v1/studio/catalog-images?cursor=img_${word("x")}`);
    expect([cursorless.statusCode, paramOf(cursorless)]).toEqual([422, "cursor"]);
  });

  it("signs a five-minute URL to the checked original for the admin, none before the check or once refused", async () => {
    const waiting = (await ask({ content_type: "image/jpeg", byte_size: 9_000 })).json<Ticket>();
    const small = await uploaded(await plantedPhoto(300, 200, "jpeg"));
    const checked = await toReview();
    const urlOf = (id: string, token = admin.access) =>
      send("POST", `/v1/studio/catalog-images/${id}/read-urls`, { token });
    expect(codeOf(await urlOf(waiting.image_id))).toBe("STATE_CONFLICT");
    expect(codeOf(await urlOf(small.image_id))).toBe("STATE_CONFLICT");
    expect(codeOf(await urlOf(`img_${word("x")}`))).toBe("NOT_FOUND");
    expect(codeOf(await urlOf(idOf(checked), support.access))).toBe("FORBIDDEN");
    const answer = await urlOf(idOf(checked));
    expect(answer.statusCode).toBe(200);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const { url, expires_at: expires, server_time: now } = answer.json<Json>() as Record<string, string>;
    const [row] = await kit.sql<
      { upload_id: string }[]
    >`SELECT upload_id FROM app.catalog_image WHERE id = ${idOf(checked)}`;
    expect(kit.storage.readSigned(url ?? "")).toEqual({
      name: `${PRIVATE}/checked/${row?.upload_id ?? ""}`,
      seconds: 300,
    });
    expect(Date.parse(expires ?? "") - Date.parse(now ?? "")).toBe(270_000);
  });
});

describe("decisions", () => {
  it("approves a checked image with its record, and names its squares only once made", async () => {
    const subject = await toReview();
    const answer = await decide(subject, { ...approval({ kind: "representative" }), reason: "Photo nette" });
    expect(answer.statusCode).toBe(201);
    const made = answer.json<Json>();
    expect(made).toMatchObject({
      state: "approved",
      kind: "representative",
      rights_basis: "owned",
      source: "Photographie du fondateur",
      alt_text: "Téléviseur Écranor, vu de face",
      version: 2,
    });
    expect(made["decided_by"]).toMatchObject({ user_id: admin.id });
    expect(made).not.toHaveProperty("sizes");
    expect(made).not.toHaveProperty("reason");

    await drain();
    const after = await image(idOf(subject));
    expect(after["sizes"]).toEqual(squaresOf(idOf(subject)));
    // The worker's record of the squares keeps Studio's version.
    expect(after["version"]).toBe(2);
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${idOf(subject)}`;
    expect(events).toEqual([
      { event_type: "catalog_image.approved", payload: { image_id: idOf(subject), kind: "representative" } },
    ]);
    const audited = await kit.sql<{ action: string; reason: string | null }[]>`
      SELECT action, reason FROM app.audit_event WHERE target_id = ${idOf(subject)} ORDER BY occurred_at`;
    expect(audited).toEqual([
      { action: "catalog_image.create", reason: null },
      { action: "catalog_image.approve", reason: "Photo nette" },
    ]);

    // Decided: another decision is refused, whatever its version.
    expect(codeOf(await decide(after, { outcome: "reject", reason: "Mauvais produit" }))).toBe("STATE_CONFLICT");
    expect(codeOf(await decide(after, { outcome: "reject", reason: "Mauvais produit" }, { version: 1 }))).toBe(
      "VERSION_CONFLICT",
    );
    const unmatched = await decide(after, { outcome: "reject", reason: "Mauvais produit" }, { version: null });
    expect([unmatched.statusCode, paramOf(unmatched)]).toEqual([422, "If-Match"]);
    expect(
      codeOf(await decide(after, { outcome: "reject", reason: "Mauvais produit" }, { token: support.access })),
    ).toBe("FORBIDDEN");
  });

  it("refuses an exact approval of a family, an archived variant or an unknown id, naming `shows`", async () => {
    const family = await catalog.family(screens, `Téléviseur ${word("t")} ${tag}`);
    const gone = await catalog.variant(idOf(family), `Écranor ${word("t")} ${tag}`);
    await catalog.archive(idOf(gone));
    const subject = await toReview();
    for (const variant of [idOf(family), idOf(gone), `var_${word("x")}`]) {
      const answer = await decide(subject, approval({ kind: "exact", variant_id: variant }));
      expect([answer.statusCode, paramOf(answer)]).toEqual([422, "shows"]);
    }
    const live = await catalog.variant(idOf(family), `Écranor ${word("t")} ${tag}`);
    const answer = await decide(subject, approval({ kind: "exact", variant_id: idOf(live) }));
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()).toMatchObject({ kind: "exact", exact_for: { id: idOf(live), kind: "variant" } });
  });

  it("rejects an image with its reason, and decides nothing on one not waiting for review", async () => {
    const subject = await toReview();
    const answer = await decide(subject, { outcome: "reject", reason: "Logo du magasin sur la photo" });
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()).toMatchObject({
      state: "rejected",
      reason: "Logo du magasin sur la photo",
      version: 2,
    });
    expect(answer.json<Json>()).not.toHaveProperty("kind");
    const waiting = (await ask({ content_type: "image/jpeg", byte_size: 9_000 })).json<Ticket>();
    const pending = await image(waiting.image_id);
    expect(codeOf(await decide(pending, approval({ kind: "representative" })))).toBe("STATE_CONFLICT");
    expect(codeOf(await decide({ id: `img_${word("x")}`, version: 1 }, approval({ kind: "representative" })))).toBe(
      "NOT_FOUND",
    );
  });
});

describe("entries naming images", () => {
  it("takes an approved image, representative anywhere, exact on its own variant alone", async () => {
    const look = await approved(undefined, 600, 900);
    const family = await catalog.familyDraft(screens, `Téléviseur ${word("t")} ${tag}`, {
      image: { source: "library", image_id: idOf(look) },
    });
    expect((family["draft"] as Json)["image"]).toEqual({ id: idOf(look), kind: "representative" });
    const published = await catalog.publish(family);
    const variant = await catalog.variant(idOf(published), `Écranor ${word("t")} ${tag}`);
    const other = await catalog.variant(idOf(published), `Écranor ${word("t")} ${tag}`);
    const own = await approved({ kind: "exact", variant_id: idOf(variant) });

    // A new entry has no id for an exact image to show; another variant isn't its own.
    const refusedNew = await send("POST", "/v1/studio/catalog-variants", {
      payload: {
        family_id: idOf(published),
        title: `Écranor ${word("t")} ${tag}`,
        brand: "Écranor",
        model: `EX ${word("m")}`,
        generic: false,
        pack: { count: 1 },
        attributes: [{ type: "number", key: "ecran_pouces", value: 43 }],
        conditions: ["new"],
        image: { source: "library", image_id: idOf(own) },
      },
      headers: { "idempotency-key": randomUUID() },
    });
    expect([refusedNew.statusCode, paramOf(refusedNew)]).toEqual([422, "image"]);
    const saveImage = (entry: Json, imageId: string) =>
      send("PUT", `/v1/studio/catalog-entries/${idOf(entry)}/draft`, {
        payload: { image: { source: "library", image_id: imageId } },
        headers: { "if-match": `"${String(entry["version"])}"` },
      });
    const elsewhere = await saveImage(other, idOf(own));
    expect([elsewhere.statusCode, paramOf(elsewhere)]).toEqual([422, "image"]);
    // Nor one not approved, or no image at all.
    const pending = (await ask({ content_type: "image/jpeg", byte_size: 9_000 })).json<Ticket>();
    const rejected = await toReview();
    expect((await decide(rejected, { outcome: "reject", reason: "Floue" })).statusCode).toBe(201);
    for (const imageId of [pending.image_id, idOf(rejected), `img_${word("x")}`]) {
      const answer = await saveImage(variant, imageId);
      expect([answer.statusCode, paramOf(answer)]).toEqual([422, "image"]);
    }

    // Its own variant: saved, checked, published, and on every public card that shows the variant.
    const saved = await saveImage(variant, idOf(own));
    expect(saved.statusCode).toBe(200);
    const preview = await send("GET", `/v1/studio/catalog-entries/${idOf(variant)}/publish-preview`);
    expect(preview.statusCode).toBe(200);
    const previewed = preview.json<{ checks: Json[]; card: Json }>();
    expect(previewed.checks.find((check) => check["check"] === "image")).toEqual({ check: "image", passed: true });
    const card = {
      id: idOf(own),
      kind: "exact",
      alt_text: "Téléviseur Écranor, vu de face",
      // The photograph's own shape, with which the app draws it without the white of its squares.
      width: 800,
      height: 600,
      sizes: squaresOf(idOf(own)),
    };
    expect(previewed.card["image"]).toEqual(card);
    await catalog.publish(saved.json<Json>());
    expect((await publicEntry(idOf(variant)))["image"]).toEqual(card);
    const familyCard = await publicEntry(idOf(published));
    expect(familyCard["image"]).toEqual({
      ...card,
      id: idOf(look),
      kind: "representative",
      width: 600,
      height: 900,
      sizes: squaresOf(idOf(look)),
    });
    const listed = (familyCard["variants"] as Json[]).find((each) => idOf(each) === idOf(variant));
    expect(listed?.["image"]).toEqual(card);
    expect((familyCard["variants"] as Json[]).find((each) => idOf(each) === idOf(other))).not.toHaveProperty("image");
    const found = await kit.app.inject({
      method: "GET",
      url: "/v1/catalog/entries",
      query: { family_id: idOf(published) },
    });
    const searched = found.json<{ items: Json[] }>().items.find((each) => idOf(each) === idOf(variant));
    expect(searched?.["image"]).toEqual(card);
    expect((await image(idOf(own)))["used_by"]).toEqual([
      { id: idOf(variant), kind: "variant", title: ((await studioEntry(idOf(variant)))["published"] as Json)["title"] },
    ]);
  });

  it("shows an approved image on a card only once its squares are made", async () => {
    const subject = await toReview();
    expect((await decide(subject, approval({ kind: "representative" }))).statusCode).toBe(201);
    const family = await catalog.family(screens, `Téléviseur ${word("t")} ${tag}`, {
      image: { source: "library", image_id: idOf(subject) },
    });
    expect(await publicEntry(idOf(family))).not.toHaveProperty("image");
    await drain();
    expect((await publicEntry(idOf(family)))["image"]).toMatchObject({
      id: idOf(subject),
      sizes: squaresOf(idOf(subject)),
    });
  });
});

describe("a product's one to five photographs (ADR-084)", () => {
  const put = (entry: Json, payload: Json) =>
    send("PUT", `/v1/studio/catalog-entries/${idOf(entry)}/draft`, {
      payload,
      headers: { "if-match": `"${String(entry["version"])}"` },
    });
  const idsOf = (images: unknown) => (images as Json[] | undefined)?.map(idOf);
  /** The photographs `entry`'s draft, or published version, shows in Studio. */
  const listOf = (entry: Json, version: "draft" | "published") => idsOf((entry[version] as Json)["images"]);
  /** A published variant, its family, and `count` photographs: exact ones of it, then a representative one. */
  async function photographed(count: number) {
    const family = await catalog.family(screens, `Téléviseur ${word("t")} ${tag}`);
    const variant = await catalog.variant(idOf(family), `Écranor ${word("t")} ${tag}`);
    const photos: string[] = [];
    // Each of its own shape: 800 by 601, 800 by 602, and so on.
    for (let index = 1; index < count; index += 1)
      photos.push(idOf(await approved({ kind: "exact", variant_id: idOf(variant) }, 800, 600 + index)));
    photos.push(idOf(await approved()));
    return { family: idOf(family), variant: idOf(variant), photos };
  }
  const saved = async (id: string, change: Json) => catalog.save(await studioEntry(id), change);

  it("takes the whole list in order, shows it where the product is read alone, and its first on every card", async () => {
    const { family, variant, photos } = await photographed(5);
    const draft = await saved(variant, { image_ids: photos });
    expect(listOf(draft, "draft")).toEqual(photos);
    expect((draft["draft"] as Json)["image"]).toEqual({ id: photos[0], kind: "exact" });
    const preview = (await send("GET", `/v1/studio/catalog-entries/${variant}/publish-preview`)).json<Json>();
    expect(idsOf((preview["card"] as Json)["images"])).toEqual(photos);
    await catalog.publish(draft);
    const alone = await publicEntry(variant);
    expect(idsOf(alone["images"])).toEqual(photos);
    expect((alone["images"] as Json[])[0]).toEqual(alone["image"]);
    expect((alone["images"] as Json[])[1]).toEqual({
      id: photos[1],
      kind: "exact",
      alt_text: "Téléviseur Écranor, vu de face",
      width: 800,
      height: 602,
      sizes: squaresOf(photos[1] ?? ""),
    });
    // A list's card, and a family's: the first alone.
    const listed = ((await publicEntry(family))["variants"] as Json[]).find((each) => idOf(each) === variant);
    const found = await kit.app.inject({ method: "GET", url: "/v1/catalog/entries", query: { family_id: family } });
    const searched = found.json<{ items: Json[] }>().items.find((each) => idOf(each) === variant);
    for (const card of [listed, searched]) {
      expect(idOf(card?.["image"] as Json)).toBe(photos[0]);
      expect(card).not.toHaveProperty("images");
    }
    // Each one says it's used here, whatever its place.
    for (const photo of photos)
      expect((await image(photo))["used_by"]).toEqual([expect.objectContaining({ id: variant })]);

    // Another order, and one fewer: not a material change (T64); the one left out may come back.
    const [first = "", second = "", , , last = ""] = photos;
    const next = await saved(variant, { image_ids: [last, second, first] });
    expect([listOf(next, "draft"), listOf(next, "published")]).toEqual([[last, second, first], photos]);
    expect((next["draft"] as Json)["image"]).toEqual({ id: last, kind: "representative" });
    expect(listOf(await saved(variant, { image_ids: photos }), "draft")).toEqual(photos);
  });

  it("keeps them through a save that names none, and `image` or the placeholder stands alone", async () => {
    const { variant, photos } = await photographed(3);
    await saved(variant, { image_ids: photos });
    expect(listOf(await saved(variant, { aliases: ["télé"] }), "draft")).toEqual(photos);
    const [first = ""] = photos;
    const one = await saved(variant, { image: { source: "library", image_id: first } });
    expect(listOf(one, "draft")).toEqual([first]);
    await saved(variant, { image_ids: photos });
    const none = await saved(variant, { image: { source: "placeholder" } });
    expect(none["draft"]).toMatchObject({ placeholder: true });
    expect(none["draft"]).not.toHaveProperty("images");
    expect(none["draft"]).not.toHaveProperty("image");
    // A list takes the placeholder's place.
    const back = await saved(variant, { image_ids: [first] });
    expect(back["draft"]).not.toHaveProperty("placeholder");
    expect(listOf(back, "draft")).toEqual([first]);
  });

  it("refuses a list naming `image_ids`: with `image`, too long, empty, twice the same, or one it may not show", async () => {
    const { family, variant, photos } = await photographed(2);
    const [first = "", look = ""] = photos;
    const pending = idOf(await toReview());
    const entry = await studioEntry(variant);
    const refused = async (subject: Json, payload: Json) => {
      const answer = await put(subject, payload);
      return [answer.statusCode, codeOf(answer), paramOf(answer)];
    };
    const no = [422, "INVALID_REQUEST", "image_ids"];
    expect(await refused(entry, { image_ids: photos, image: { source: "library", image_id: first } })).toEqual(no);
    expect(await refused(entry, { image_ids: Array.from({ length: 6 }, (_, n) => `img_${String(n)}`) })).toEqual(no);
    expect(await refused(entry, { image_ids: [] })).toEqual(no);
    expect(await refused(entry, { image_ids: [look, look] })).toEqual(no);
    for (const wrong of [pending, `img_${word("x")}`])
      expect(await refused(entry, { image_ids: [look, wrong] })).toEqual(no);
    // Another product's own photograph: the family's, whose variant it shows.
    expect(await refused(await studioEntry(family), { image_ids: [look, first] })).toEqual(no);
    expect((await studioEntry(variant))["version"]).toBe(entry["version"]);
  });

  it("moves up when one is withdrawn, takes its replacement in its place, and shows the placeholder once none is left", async () => {
    const { variant, photos } = await photographed(4);
    const [first = "", second = "", third = "", look = ""] = photos;
    await catalog.publish(await saved(variant, { image_ids: photos }));
    const withdrawn = async (id: string, replacement?: string) => {
      const answer = await revoke(await image(id), {
        reason: "Mauvais angle",
        ...(replacement === undefined ? {} : { replacement_image_id: replacement }),
      });
      expect(answer.statusCode).toBe(201);
      const [entry, ...rest] = answer.json<{ entries: Json[] }>().entries;
      expect([rest, (entry?.["entry"] as Json)["id"]]).toEqual([[], variant]);
      return [entry?.["now_shows"], entry?.["image_id"]];
    };
    const now = async () => idsOf((await publicEntry(variant))["images"]);

    // One after the first: the card keeps its main one.
    const fresh = idOf(await approved({ kind: "exact", variant_id: variant }));
    expect(await withdrawn(second, fresh)).toEqual(["image", first]);
    expect(await now()).toEqual([first, fresh, third, look]);
    expect((await image(fresh))["used_by"]).toEqual([expect.objectContaining({ id: variant })]);
    // The first: the next is the main one. Studio's published version still names it, and shows the others (T64).
    expect(await withdrawn(first)).toEqual(["image", fresh]);
    expect(await now()).toEqual([fresh, third, look]);
    expect(idOf((await publicEntry(variant))["image"] as Json)).toBe(fresh);
    const studio = await studioEntry(variant);
    expect(((studio["published"] as Json)["image"] as Json)["id"]).toBe(first);
    expect(listOf(studio, "published")).toEqual([fresh, third, look]);
    // Replaced by one that's there already: once, at its first place.
    expect(await withdrawn(fresh, look)).toEqual(["image", look]);
    expect(await now()).toEqual([look, third]);
    // A save that names none keeps what's shown, and its publication passes.
    const kept = await saved(variant, { aliases: ["télé"] });
    expect(listOf(kept, "draft")).toEqual([look, third]);
    await catalog.publish(kept);

    expect(await withdrawn(third)).toEqual(["image", look]);
    expect(await withdrawn(look)).toEqual(["placeholder", undefined]);
    const bare = await publicEntry(variant);
    expect(bare).not.toHaveProperty("image");
    expect(bare).not.toHaveProperty("images");
    const stuck = await put(await studioEntry(variant), { aliases: ["téloche"] });
    expect([stuck.statusCode, paramOf(stuck)]).toEqual([422, "image"]);
  });

  it("stops a draft naming one withdrawn since, whatever its place, until it's saved again with those left", async () => {
    const { variant, photos } = await photographed(3);
    const [first = "", second = "", look = ""] = photos;
    const draft = await saved(variant, { image_ids: photos });
    expect((await revoke(await image(second), { reason: "Mauvais angle" })).statusCode).toBe(201);
    const checked = async () => {
      const answer = (await send("GET", `/v1/studio/catalog-entries/${variant}/publish-preview`)).json<Json>();
      const failed = (answer["checks"] as Json[]).filter((each) => each["passed"] === false);
      return [answer["publishable"], failed.map((each) => each["check"]), idsOf((answer["card"] as Json)["images"])];
    };
    expect(await checked()).toEqual([false, ["image"], [first, look]]);
    const publish = await send("POST", `/v1/studio/catalog-entries/${variant}/publications`, {
      payload: { draft_number: (draft["draft"] as Json)["number"] },
      headers: { "idempotency-key": randomUUID(), "if-match": `"${String((await studioEntry(variant))["version"])}"` },
    });
    expect([publish.statusCode, publish.json<Json>()["failed_checks"]]).toEqual([409, ["image"]]);
    // Any save keeps those left.
    const again = await saved(variant, { aliases: ["télé"] });
    expect(listOf(again, "draft")).toEqual([first, look]);
    expect(await checked()).toEqual([true, [], [first, look]]);
    await catalog.publish(again);
    expect(idsOf((await publicEntry(variant))["images"])).toEqual([first, look]);
  });

  it("answers what the card shows, its published version's, for a photograph only its draft names", async () => {
    const { variant, photos } = await photographed(2);
    const [own = "", look = ""] = photos;
    await catalog.publish(await saved(variant, { image_ids: [look] }));
    await saved(variant, { image_ids: [own, look] });
    const answer = await revoke(await image(own), { reason: "Mauvais angle" });
    expect(answer.json<{ entries: Json[] }>().entries).toEqual([
      expect.objectContaining({ now_shows: "image", image_id: look }),
    ]);
  });

  it("shows each once its squares are made, the first of those as the main one meanwhile", async () => {
    const { variant, photos } = await photographed(1);
    const [look = ""] = photos;
    const next = await toReview();
    expect((await decide(next, approval({ kind: "representative" }))).statusCode).toBe(201);
    // Approved, its derive job not run yet: Studio lists it, a buyer sees the other.
    const draft = await saved(variant, { image_ids: [idOf(next), look] });
    expect(listOf(draft, "draft")).toEqual([idOf(next), look]);
    await catalog.publish(draft);
    const before = await publicEntry(variant);
    expect([idOf(before["image"] as Json), idsOf(before["images"])]).toEqual([look, [look]]);
    await drain();
    const after = await publicEntry(variant);
    expect([idOf(after["image"] as Json), idsOf(after["images"])]).toEqual([idOf(next), [idOf(next), look]]);
  });
});

describe("revocations", () => {
  it("shows every entry that showed the image the placeholder from the commit, its versions unchanged", async () => {
    const look = await approved();
    const family = await catalog.family(screens, `Téléviseur ${word("t")} ${tag}`, {
      image: { source: "library", image_id: idOf(look) },
    });
    const draftOnly = await catalog.familyDraft(screens, `Téléviseur ${word("t")} ${tag}`, {
      image: { source: "library", image_id: idOf(look) },
    });
    expect((await image(idOf(look)))["used_by"]).toHaveLength(2);
    const answer = await revoke(await image(idOf(look)), { reason: "Droits retirés par le photographe" });
    expect(answer.statusCode).toBe(201);
    const revocation = answer.json<{ image: Json; entries: Json[] }>();
    expect(revocation.image).toMatchObject({
      state: "revoked",
      reason: "Droits retirés par le photographe",
      used_by: [],
    });
    expect(revocation.image).not.toHaveProperty("sizes");
    expect(revocation.entries.map((each) => [(each["entry"] as Json)["id"], each["now_shows"]]).sort()).toEqual(
      [
        [idOf(family), "placeholder"],
        [idOf(draftOnly), "placeholder"],
      ].sort(),
    );
    expect(await publicEntry(idOf(family))).not.toHaveProperty("image");
    // T64: the published version still names it; Studio reads the reference as written.
    expect(((await studioEntry(idOf(family)))["published"] as Json)["image"]).toEqual({
      id: idOf(look),
      kind: "representative",
    });
    // The worker withdraws its squares and keeps the original.
    await drain();
    expect(
      [...kit.storage.objects.keys()].filter((name) => name.startsWith(`${PUBLIC}/catalog/${idOf(look)}/`)),
    ).toEqual([]);
    const [row] = await kit.sql<
      { upload_id: string }[]
    >`SELECT upload_id FROM app.catalog_image WHERE id = ${idOf(look)}`;
    expect(kit.storage.objects.has(`${PRIVATE}/checked/${row?.upload_id ?? ""}`)).toBe(true);
    expect(codeOf(await revoke(await image(idOf(look)), { reason: "Encore" }))).toBe("STATE_CONFLICT");

    // A save keeps no revoked image: Studio names another; a publication of a draft naming one fails `image`.
    const title = await send("PUT", `/v1/studio/catalog-entries/${idOf(family)}/draft`, {
      payload: { aliases: ["télé"] },
      headers: { "if-match": `"${String((await studioEntry(idOf(family)))["version"])}"` },
    });
    expect([title.statusCode, paramOf(title)]).toEqual([422, "image"]);
    const stuck = await studioEntry(idOf(draftOnly));
    const publish = await send("POST", `/v1/studio/catalog-entries/${idOf(draftOnly)}/publications`, {
      payload: { draft_number: (stuck["draft"] as Json)["number"] },
      headers: { "idempotency-key": randomUUID(), "if-match": `"${String(stuck["version"])}"` },
    });
    expect([publish.statusCode, publish.json<Json>()["failed_checks"]]).toEqual([409, ["image"]]);
    const replaced = await catalog.save(await studioEntry(idOf(family)), { image: { source: "placeholder" } });
    expect((replaced["draft"] as Json)["placeholder"]).toBe(true);
  });

  it("names a replacement allowed on every entry, followed through a later revocation", async () => {
    const family = await catalog.family(screens, `Téléviseur ${word("t")} ${tag}`);
    const variant = await catalog.variant(idOf(family), `Écranor ${word("t")} ${tag}`);
    const other = await catalog.variant(idOf(family), `Écranor ${word("t")} ${tag}`);
    const first = await approved({ kind: "exact", variant_id: idOf(variant) });
    await catalog.publish(
      await catalog.save(await studioEntry(idOf(variant)), { image: { source: "library", image_id: idOf(first) } }),
    );
    const second = await approved();
    const third = await approved({ kind: "exact", variant_id: idOf(variant) });
    const wrong = await approved({ kind: "exact", variant_id: idOf(other) });
    const pending = await toReview();

    for (const replacement of [idOf(wrong), idOf(pending), idOf(first), `img_${word("x")}`]) {
      const answer = await revoke(await image(idOf(first)), {
        reason: "Mauvais angle",
        replacement_image_id: replacement,
      });
      expect([answer.statusCode, paramOf(answer)]).toEqual([422, "replacement_image_id"]);
    }
    const answer = await revoke(await image(idOf(first)), {
      reason: "Mauvais angle",
      replacement_image_id: idOf(second),
    });
    expect(answer.statusCode).toBe(201);
    expect(answer.json<{ entries: Json[] }>().entries).toEqual([
      {
        entry: { id: idOf(variant), kind: "variant", title: expect.any(String) as unknown },
        now_shows: "image",
        image_id: idOf(second),
      },
    ]);
    expect((await publicEntry(idOf(variant)))["image"]).toMatchObject({ id: idOf(second), kind: "representative" });
    expect((await image(idOf(second)))["used_by"]).toEqual([expect.objectContaining({ id: idOf(variant) })]);

    // The replacement revoked in turn: the entry that showed it shows the next one.
    const again = await revoke(await image(idOf(second)), { reason: "Droits", replacement_image_id: idOf(third) });
    expect(again.statusCode).toBe(201);
    expect((await publicEntry(idOf(variant)))["image"]).toMatchObject({ id: idOf(third), kind: "exact" });
    expect((await image(idOf(third)))["used_by"]).toEqual([expect.objectContaining({ id: idOf(variant) })]);
    expect((await image(idOf(second)))["used_by"]).toEqual([]);
  });
});

describe("replays and a replacement still being made", () => {
  it("replays a decision and a revocation under their key byte for byte, and refuses the key with another body", async () => {
    const subject = await toReview();
    const key = randomUUID();
    const first = await decide(subject, approval({ kind: "representative" }), { key });
    expect(first.statusCode).toBe(201);
    const again = await decide(subject, approval({ kind: "representative" }), { key });
    expect([again.statusCode, again.body]).toEqual([201, first.body]);
    const changed = await decide(subject, approval({ kind: "representative" }, "Un autre texte"), { key });
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    await drain();

    const approvedOne = await image(idOf(subject));
    const revocationKey = randomUUID();
    const revoked = await revoke(approvedOne, { reason: "Droits retirés" }, undefined, revocationKey);
    expect(revoked.statusCode).toBe(201);
    const replayed = await revoke(approvedOne, { reason: "Droits retirés" }, undefined, revocationKey);
    expect([replayed.statusCode, replayed.body]).toEqual([201, revoked.body]);
    const other = await revoke(approvedOne, { reason: "Mauvais produit" }, undefined, revocationKey);
    expect([other.statusCode, codeOf(other)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    // One revocation, one withdrawal.
    const audited = await kit.sql<{ action: string }[]>`
      SELECT action FROM app.audit_event WHERE target_id = ${idOf(subject)} ORDER BY occurred_at`;
    expect(audited.map((row) => row.action)).toEqual([
      "catalog_image.create",
      "catalog_image.approve",
      "catalog_image.revoke",
    ]);
  });

  it("answers the placeholder for a replacement whose squares aren't made yet, then cards show it once they are", async () => {
    const family = await catalog.family(screens, `Téléviseur ${word("t")} ${tag}`);
    const shown = await approved();
    await catalog.publish(
      await catalog.save(await studioEntry(idOf(family)), { image: { source: "library", image_id: idOf(shown) } }),
    );
    const replacement = await toReview();
    expect((await decide(replacement, approval({ kind: "representative" }))).statusCode).toBe(201);
    // Approved, its derive job not run yet.
    const answer = await revoke(await image(idOf(shown)), {
      reason: "Mauvais angle",
      replacement_image_id: idOf(replacement),
    });
    expect(answer.statusCode).toBe(201);
    expect(answer.json<{ entries: Json[] }>().entries).toEqual([
      { entry: { id: idOf(family), kind: "family", title: expect.any(String) as unknown }, now_shows: "placeholder" },
    ]);
    expect(await publicEntry(idOf(family))).not.toHaveProperty("image");
    await drain();
    expect((await publicEntry(idOf(family)))["image"]).toMatchObject({
      id: idOf(replacement),
      sizes: squaresOf(idOf(replacement)),
    });
  });
});

describe("a revocation racing a write that names its image (ADR-054)", () => {
  /** Once a request waits for another transaction, `what` it's waiting on. */
  async function waited(what: string) {
    for (let look = 0; ; look += 1) {
      const [row] = await kit.sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_catalog.pg_locks WHERE locktype = 'transactionid' AND NOT granted`;
      if ((row?.waiting ?? 0) > 0) return;
      if (look === 250) throw new Error(`images: the request never waited on ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  /**
   * Runs `request` while another transaction holds the image's lock and revokes it, as
   * revokeCatalogImage does: once the request waits on the lock (the database's trigger, after the
   * version's write), the revocation commits.
   */
  async function whileRevoking(imageId: string, request: () => Promise<LightMyRequestResponse>) {
    const started: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.catalog_image WHERE id = ${imageId} FOR NO KEY UPDATE`;
      await tx`
        UPDATE app.catalog_image SET decision = 'revoked', reason = 'Droits retirés', decided_by = ${admin.id},
               decided_at = now(), version = version + 1, updated_at = now()
        WHERE id = ${imageId}`;
      started.push(request());
      await waited("the image");
    });
    const [answer] = await Promise.all(started);
    if (answer === undefined) throw new Error("images: no answer");
    return answer;
  }

  it("refuses the save as a revoked image, and the publication's check `image`", async () => {
    const look = await approved();
    const family = await catalog.familyDraft(screens, `Téléviseur ${word("t")} ${tag}`);
    const saved = await whileRevoking(idOf(look), () =>
      send("PUT", `/v1/studio/catalog-entries/${idOf(family)}/draft`, {
        payload: { image: { source: "library", image_id: idOf(look) } },
        headers: { "if-match": `"${String(family["version"])}"` },
      }),
    );
    expect([saved.statusCode, paramOf(saved)]).toEqual([422, "image"]);
    // One of a list, whatever its place, names the list (ADR-084).
    const [kept, gone] = [await approved(), await approved()];
    const listed = await whileRevoking(idOf(gone), () =>
      send("PUT", `/v1/studio/catalog-entries/${idOf(family)}/draft`, {
        payload: { image_ids: [idOf(kept), idOf(gone)] },
        headers: { "if-match": `"${String(family["version"])}"` },
      }),
    );
    expect([listed.statusCode, paramOf(listed)]).toEqual([422, "image_ids"]);

    const next = await approved();
    const named = await catalog.save(await studioEntry(idOf(family)), {
      image: { source: "library", image_id: idOf(next) },
    });
    const published = await whileRevoking(idOf(next), () =>
      send("POST", `/v1/studio/catalog-entries/${idOf(family)}/publications`, {
        payload: { draft_number: (named["draft"] as Json)["number"] },
        headers: { "idempotency-key": randomUUID(), "if-match": `"${String(named["version"])}"` },
      }),
    );
    expect([published.statusCode, published.json<Json>()["failed_checks"]]).toEqual([409, ["image"]]);
    expect(((await studioEntry(idOf(family)))["published"] as Json | undefined) ?? null).toBeNull();
  });

  it("takes a list's locks in the order a withdrawal takes its two, whatever the list's, so neither waits for the other in a circle", async () => {
    const [low = "", high = ""] = [idOf(await approved()), idOf(await approved())].sort((a, b) => (a < b ? -1 : 1));
    const family = await catalog.familyDraft(screens, `Téléviseur ${word("t")} ${tag}`);
    const started: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      // As a withdrawal of either, replaced by the other (ADR-054): the first by its id, then the second.
      await tx`SET LOCAL lock_timeout = '3s'`;
      await tx`SELECT 1 FROM app.catalog_image WHERE id = ${low} FOR NO KEY UPDATE`;
      started.push(
        send("PUT", `/v1/studio/catalog-entries/${idOf(family)}/draft`, {
          payload: { image_ids: [high, low] },
          headers: { "if-match": `"${String(family["version"])}"` },
        }),
      );
      await waited("the first image");
      await tx`SELECT 1 FROM app.catalog_image WHERE id = ${high} FOR NO KEY UPDATE`;
    });
    const [answer] = await Promise.all(started);
    expect(answer?.statusCode).toBe(200);
    expect(((answer?.json<Json>()["draft"] as Json)["images"] as Json[]).map(idOf)).toEqual([high, low]);
  });
});
