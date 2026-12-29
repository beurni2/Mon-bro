// "Ajouter un produit" on Studio's server (app/(studio)/catalogue/produits/nouveau/steps.ts), against a small server
// kept here: one press waits for the photo's file, creates the general product when it's new and the product, puts the
// photo on each and publishes them, the general product first; a press after a stop or a lost answer takes up where it
// stopped and makes nothing twice; nothing is made for a photo refused; once the product is made, what's left to decide
// is on its own page (ADR-083; cat §2.1, §2.2, §4.1; FQ53; T54, T64, T71).
import { beforeEach, describe, expect, it, vi } from "vitest";

import { add, addStateOf, type AddOutcome, type AddState } from "../app/(studio)/catalogue/produits/nouveau/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { EMPTY } from "./entry-form.ts";
import type { NewProduct } from "./new-product.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const STORAGE = "https://storage.monbro.test";
const KEYS = { family: "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70", product: "2f7d4c1a-9b3e-4f60-8a57-6c1d0e9b2a34" };
const AT = "2026-12-28T09:00:00Z";

const ok = (data: unknown): ApiResult<never> => ({ ok: true, status: 200, data: data as never });
const refusal = (status: number, code: string, param?: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "…", request_id: "req_x", ...(param === undefined ? {} : { param }) } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };

type Fields = Record<string, unknown>;
interface Entry extends Fields {
  readonly id: string;
  version: number;
  state: string;
  draft?: Fields | undefined;
  published?: Fields | undefined;
}

/** The server: its photos, its entries, and the receipts of its creations, by key. `on` answers an operation in its
 * place, before it's done or, with `after`, once it's done and its answer lost: the first time, or the second. */
class Server {
  images = new Map<string, Fields>();
  entries = new Map<string, Entry>();
  receipts = new Map<string, { readonly body: string; readonly id: string }>();
  on = new Map<string, { readonly result: ApiResult<never>; readonly after?: boolean; readonly nth?: number }>();
  /** What was published, in order. */
  published: string[] = [];

  constructor() {
    this.photo("img_new");
    this.photo("img_copy");
    this.entry("prd_smart_tv_43", "family", { title: "Smart TV 43 pouces", attributes: [screen(43)] }, true);
  }
  photo(id: string, state = "to_review") {
    this.images.set(id, {
      id,
      state,
      content_type: "image/jpeg",
      used_by: [],
      uploaded_by: {},
      uploaded_at: AT,
      version: 1,
    });
  }
  entry(id: string, kind: string, fields: Fields, published = false): Entry {
    const version = { number: 1, pack: { count: 1 }, attributes: [], conditions: ["new"], aliases: [], ...fields };
    const entry: Entry = {
      id,
      kind,
      state: published ? "published" : "draft",
      category_id: "cat_televiseurs",
      ...(published ? { published: version } : { draft: version }),
      version: 1,
    };
    this.entries.set(id, entry);
    return entry;
  }
  answer = (operation: string, asked: Fields): ApiResult<never> => {
    const planned = this.on.get(operation);
    if (planned?.nth === 2) {
      this.on.set(operation, { ...planned, nth: 1 });
      return this.done(operation, asked);
    }
    this.on.delete(operation);
    if (planned !== undefined && planned.after !== true) return planned.result;
    const result = this.done(operation, asked);
    return planned?.result ?? result;
  };
  /** The checks of a draft: its photo, its general product published, and no other one like it in the category. */
  private checks({ id, kind, draft }: Entry) {
    const parent = this.entries.get(String(draft?.["family_id"]));
    const like = [...this.entries.values()].some(
      (one) => one.id !== id && one.published !== undefined && one.published["model"] === draft?.["model"],
    );
    return [
      { check: "image", passed: draft?.["image"] !== undefined },
      { check: "duplicates", passed: kind !== "variant" || !like },
      { check: "family", passed: kind !== "variant" || parent?.published !== undefined },
    ];
  }
  private done(operation: string, asked: Fields): ApiResult<never> {
    const body = (asked["body"] ?? {}) as Fields;
    const id = String(asked["path"]).split("/")[4] ?? "";
    const image = this.images.get(id);
    const entry = this.entries.get(id);
    switch (operation) {
      case "listStudioCategories":
        return ok(CATEGORIES);
      case "getStudioCatalogImage":
        return image === undefined ? refusal(404, "NOT_FOUND") : ok(image);
      case "decideCatalogImage": {
        if (image === undefined) return refusal(404, "NOT_FOUND");
        const shows = body["shows"] as Fields;
        // As the server has it: a photo of one exact product fits that one alone (cat §4.1).
        this.images.set(id, {
          ...image,
          state: "approved",
          kind: shows["kind"],
          ...(shows["kind"] === "exact" ? { exact_for: { id: shows["variant_id"], kind: "variant", title: "x" } } : {}),
          rights_basis: body["rights_basis"],
          source: body["source"],
          alt_text: body["alt_text"],
          decided_by: {},
          decided_at: AT,
          sizes: [{ width: 640, url: `${STORAGE}/storage/v1/object/public/monbro-public/catalog/${id}.webp` }],
          version: 2,
        });
        return ok({});
      }
      case "getStudioCatalogEntry":
        return entry === undefined ? refusal(404, "NOT_FOUND") : ok(entry);
      case "createCatalogFamily":
      case "createCatalogVariant": {
        const key = String(asked["idempotencyKey"]);
        const said = JSON.stringify(body);
        const before = this.receipts.get(key);
        if (before !== undefined) {
          return before.body === said ? ok(this.entries.get(before.id)) : refusal(409, "IDEMPOTENCY_MISMATCH");
        }
        const kind = operation === "createCatalogFamily" ? "family" : "variant";
        // Without a brand, what the category requires is what it is (FQ53).
        if (body["generic"] === true && (body["attributes"] as readonly unknown[]).length === 0)
          return refusal(422, "INVALID_REQUEST", "attributes");
        const made = this.entry(`${kind === "family" ? "prd" : "var"}_new_${String(this.receipts.size + 1)}`, kind, {
          ...body,
        });
        this.receipts.set(key, { body: said, id: made.id });
        return ok(made);
      }
      case "saveCatalogVersion": {
        if (entry === undefined) return refusal(404, "NOT_FOUND");
        const images: { readonly id: unknown; readonly kind: unknown }[] = [];
        for (const one of body["image_ids"] as readonly string[]) {
          const photo = this.images.get(one);
          const exact = (photo?.["exact_for"] as Fields | undefined)?.["id"];
          if (photo === undefined || (exact !== undefined && exact !== id))
            return refusal(422, "INVALID_REQUEST", "image_ids");
          images.push({ id: photo["id"], kind: photo["kind"] });
        }
        entry.draft = { ...entry.draft, number: 2, image: images[0], images };
        entry.version += 1;
        return ok({ ...entry });
      }
      case "previewCatalogPublish":
        if (entry?.draft === undefined) return refusal(409, "STATE_CONFLICT");
        return ok({ entry_id: id, checks: this.checks(entry) });
      case "publishCatalogEntry": {
        if (entry?.draft === undefined) return refusal(409, "STATE_CONFLICT");
        if (this.checks(entry).some(({ passed }) => !passed)) return refusal(409, "CATALOG_CHECKS_FAILED");
        entry.published = entry.draft;
        delete entry.draft;
        entry.state = "published";
        entry.version += 1;
        this.published.push(id);
        return ok({});
      }
      default:
        throw new Error(operation);
    }
  }
}

const screen = (value: number) => ({
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  value,
  display: `${String(value)} pouces`,
  on_card: true,
});
const CATEGORIES = {
  items: [
    {
      id: "cat_televiseurs",
      name: "Téléviseurs",
      depth: 2,
      schema: {
        number: 1,
        state: "published",
        attributes: [
          {
            type: "number",
            key: "ecran_pouces",
            label: "Écran",
            required: true,
            on_card: true,
            comparison: "at_least",
            unit: "pouces",
          },
        ],
        saved_at: AT,
        saved_by: {},
      },
      entries: 4,
      version: 3,
      updated_at: AT,
    },
  ],
};

/** A photo approved already, as a product of the same kind. */
const APPROVED = {
  kind: "representative",
  rights_basis: "owned",
  source: "Mon Bro",
  alt_text: "Un téléviseur",
  decided_by: {},
  decided_at: AT,
  sizes: [{ width: 640, url: `${STORAGE}/storage/v1/object/public/monbro-public/catalog/img_own.webp` }],
};
const EXACT = { kind: "exact", rights: "owned", source: "", alt: "Téléviseur Écranor 32EX1, vu de face" } as const;
/** A first product of a new general product, with its own photo. */
const ASKED: NewProduct = {
  category: "cat_televiseurs",
  family: { title: "Smart TV 32 pouces", attributes: { ecran_pouces: "32" } },
  values: {
    ...EMPTY,
    title: "Écranor 32EX1 · 32 pouces",
    brand: "Écranor",
    model: "32EX1",
    attributes: { ecran_pouces: "32" },
  },
  photos: [{ id: "img_new", words: EXACT }],
  copy: "img_copy",
  publish: true,
};
/** The same one in the general product there is. */
const IN_ONE: NewProduct = {
  ...ASKED,
  family: { id: "prd_smart_tv_43" },
  copy: null,
};

let server: Server;
const run = (asked: NewProduct = ASKED, from: AddState = { keys: KEYS }) =>
  add(from, asked, { token: "tok", mock: undefined });
/** The state a press left, as the browser sends it back. */
const after = (outcome: AddOutcome): AddState => {
  if (outcome.kind === "ended") throw new Error("the session ended");
  const state = addStateOf(JSON.parse(JSON.stringify(outcome.state)));
  if (state === null) throw new Error("no state");
  return state;
};
/** Pressed again until it's no longer waiting for the photo's sizes. */
const whole = async (asked: NewProduct = ASKED, from: AddState = { keys: KEYS }): Promise<AddOutcome> => {
  let outcome = await run(asked, from);
  for (let looks = 0; outcome.kind === "waiting" && looks < 5; looks += 1) outcome = await run(asked, after(outcome));
  return outcome;
};
const sent = () => called.mock.calls.map(([operation]) => operation as string);
const count = (operation: string) => sent().filter((one) => one === operation).length;

beforeEach(() => {
  server = new Server();
  called.mockReset();
  called.mockImplementation(((operation: string, asked: Fields) =>
    Promise.resolve(server.answer(operation, asked))) as never);
  vi.stubEnv("SUPABASE_URL", STORAGE);
});

describe("a product added in one press", () => {
  it("creates the general product and the product, each with its photo, and publishes both, the general one first", async () => {
    expect(await whole()).toMatchObject({ kind: "made", id: "var_new_2" });
    expect(server.entries.get("prd_new_1")).toMatchObject({
      state: "published",
      published: {
        title: "Smart TV 32 pouces",
        attributes: [{ type: "number", key: "ecran_pouces", value: 32 }],
        image: { id: "img_copy", kind: "representative" },
      },
    });
    expect(server.entries.get("var_new_2")).toMatchObject({
      state: "published",
      published: {
        family_id: "prd_new_1",
        title: "Écranor 32EX1 · 32 pouces",
        attributes: [{ type: "number", key: "ecran_pouces", value: 32 }],
        image: { id: "img_new", kind: "exact" },
      },
    });
    // The general product's photo is described as what it shows there: a product like it, not this one.
    expect(server.images.get("img_copy")).toMatchObject({ alt_text: "Smart TV 32 pouces" });
    expect(server.images.get("img_new")).toMatchObject({ alt_text: "Téléviseur Écranor 32EX1, vu de face" });
    const published = called.mock.calls.filter(([operation]) => operation === "publishCatalogEntry");
    expect(published.map(([, asked]) => asked.path)).toEqual([
      "/v1/studio/catalog-entries/prd_new_1/publications",
      "/v1/studio/catalog-entries/var_new_2/publications",
    ]);
    expect(
      called.mock.calls.filter(([operation]) => operation.startsWith("create")).map(([, a]) => a.idempotencyKey),
    ).toEqual([KEYS.family, KEYS.product]);
  });

  it("puts the same photo on both when it shows a product like it", async () => {
    const like = { id: "img_new", words: { ...EXACT, kind: "representative" } } as const;
    expect(await whole({ ...ASKED, photos: [like], copy: null })).toMatchObject({ kind: "made" });
    expect(server.entries.get("prd_new_1")?.published).toMatchObject({
      image: { id: "img_new", kind: "representative" },
    });
    expect(server.entries.get("var_new_2")?.published).toMatchObject({
      image: { id: "img_new", kind: "representative" },
    });
    expect(count("decideCatalogImage")).toBe(1);
  });

  it("puts up to five photos on the product, the first its main one, and the main one alone on its general product (ADR-084)", async () => {
    const others = [2, 3, 4, 5].map((number) => ({
      id: `img_${String(number)}`,
      words: { ...EXACT, alt: `Téléviseur Écranor 32EX1, photo ${String(number)}` },
    }));
    for (const { id } of others) server.photo(id);
    expect(await whole({ ...ASKED, photos: [...ASKED.photos, ...others] })).toMatchObject({
      kind: "made",
      id: "var_new_2",
    });
    expect(server.entries.get("var_new_2")?.published).toMatchObject({
      images: [{ id: "img_new" }, { id: "img_2" }, { id: "img_3" }, { id: "img_4" }, { id: "img_5" }],
    });
    expect(server.images.get("img_5")).toMatchObject({ alt_text: "Téléviseur Écranor 32EX1, photo 5" });
    expect(server.entries.get("prd_new_1")?.published).toMatchObject({
      images: [{ id: "img_copy", kind: "representative" }],
    });
  });

  it("adds it to a general product there is, whose values it states, and leaves that one as it was", async () => {
    const before = JSON.stringify(server.entries.get("prd_smart_tv_43"));
    expect(await whole(IN_ONE)).toMatchObject({ kind: "made", id: "var_new_1" });
    // 43 inches, the general product's, whatever the browser sent.
    expect(server.entries.get("var_new_1")).toMatchObject({
      state: "published",
      published: { family_id: "prd_smart_tv_43", attributes: [{ key: "ecran_pouces", value: 43 }] },
    });
    expect(JSON.stringify(server.entries.get("prd_smart_tv_43"))).toBe(before);
    expect(sent()).not.toContain("createCatalogFamily");
  });

  it("publishes a general product still in draft with it, with its own photo or this one's, and leaves it alone for later", async () => {
    const inDraft = { ...ASKED, family: { id: "prd_en_attente", draft: 1 } };
    const bare = { title: "Smart TV 32 pouces", attributes: [screen(32)] };
    server.entry("prd_en_attente", "family", bare);
    expect(await whole(inDraft)).toMatchObject({ kind: "made", id: "var_new_1" });
    expect(server.entries.get("prd_en_attente")).toMatchObject({
      state: "published",
      published: { title: "Smart TV 32 pouces", image: { id: "img_copy", kind: "representative" } },
    });
    expect(server.images.get("img_copy")).toMatchObject({ alt_text: "Smart TV 32 pouces" });
    expect(server.entries.get("var_new_1")).toMatchObject({ state: "published" });

    server = new Server();
    server.photo("img_own", "approved");
    server.images.set("img_own", { ...server.images.get("img_own"), ...APPROVED });
    server.entry("prd_en_attente", "family", {
      ...bare,
      image: { id: "img_own", kind: "representative" },
      images: [{ id: "img_own", kind: "representative" }],
    });
    expect(await whole(inDraft)).toMatchObject({ kind: "made" });
    expect(server.entries.get("prd_en_attente")).toMatchObject({
      state: "published",
      published: { image: { id: "img_own" } },
    });
    expect(server.entries.get("var_new_1")).toMatchObject({ state: "published" });

    server = new Server();
    server.entry("prd_en_attente", "family", bare);
    const before = JSON.stringify(server.entries.get("prd_en_attente"));
    expect(await whole({ ...inDraft, publish: false })).toMatchObject({ kind: "made" });
    expect(JSON.stringify(server.entries.get("prd_en_attente"))).toBe(before);

    server = new Server();
    server.entry("prd_en_attente", "family", bare);
    // A page that read it with a photo sent none for it: the product waits in draft, its own page says for what.
    expect(await whole({ ...inDraft, copy: null, values: { ...inDraft.values, model: "32EX2" } })).toMatchObject({
      kind: "made",
    });
    expect(server.entries.get("prd_en_attente")).toMatchObject({ state: "draft" });
  });

  it("publishes neither when the catalog has the product already: what its general product says would be fixed for nothing (T64)", async () => {
    const known = { title: "Écranor 32EX1", brand: "Écranor", model: "32EX1", family_id: "prd_smart_tv_43" };
    server.entry("var_known", "variant", known, true);
    expect(await whole()).toMatchObject({ kind: "made", id: "var_new_2" });
    // Both wait in draft with their photo: the product's page says what's to check.
    expect(server.entries.get("prd_new_1")).toMatchObject({ state: "draft", draft: { image: { id: "img_copy" } } });
    expect(server.entries.get("var_new_2")).toMatchObject({ state: "draft", draft: { image: { id: "img_new" } } });
    expect(sent()).not.toContain("publishCatalogEntry");

    server = new Server();
    called.mockClear();
    server.entry("var_known", "variant", known, true);
    server.entry("prd_en_attente", "family", { title: "Smart TV 32 pouces", attributes: [screen(32)] });
    expect(await whole({ ...ASKED, family: { id: "prd_en_attente", draft: 1 } })).toMatchObject({ kind: "made" });
    expect(server.entries.get("prd_en_attente")).toMatchObject({ state: "draft" });
    expect(sent()).not.toContain("publishCatalogEntry");
  });

  it("makes nothing in a general product that isn't as the page showed it (T64)", async () => {
    const waiting = server.entry("prd_en_attente", "family", {
      title: "Smart TV 32 pouces",
      attributes: [screen(32)],
    });
    waiting.draft = { ...waiting.draft, attributes: [screen(40)] };
    waiting.version = 2;
    const asked = { ...ASKED, family: { id: "prd_en_attente", draft: 1 } };
    const stopped = await run(asked);
    expect(stopped).toMatchObject({ kind: "changed" });
    expect(sent().filter((operation) => operation.startsWith("create"))).toEqual([]);
    // Nor in one the page didn't say was a draft, or published since it said so.
    expect(await run({ ...asked, family: { id: "prd_en_attente" } })).toMatchObject({ kind: "changed" });
    expect(await run({ ...IN_ONE, family: { id: "prd_smart_tv_43", draft: 1 } })).toMatchObject({ kind: "changed" });
    expect(sent().filter((operation) => operation.startsWith("create"))).toEqual([]);
    // Read again by the page, it's the one asked for.
    const read = { ...asked, family: { id: "prd_en_attente", draft: 2 } };
    expect(await whole(read, after(stopped))).toMatchObject({ kind: "made" });
    expect(server.entries.get("var_new_1")).toMatchObject({
      state: "published",
      published: { attributes: [{ key: "ecran_pouces", value: 40 }] },
    });
  });

  it("publishes neither when the general product was changed after the product was made in it (T64)", async () => {
    server.entry("prd_en_attente", "family", { title: "Smart TV 32 pouces", attributes: [screen(32)] });
    for (const [asked, general, product] of [
      [{ ...ASKED, family: { id: "prd_en_attente", draft: 1 } }, "prd_en_attente", "var_new_1"],
      [{ ...ASKED, family: { ...ASKED.family } }, "prd_new_2", "var_new_3"],
    ] as const) {
      server.photo("img_new");
      server.photo("img_copy");
      const keys = { family: `${KEYS.family.slice(0, -1)}${product.slice(-1)}`, product: KEYS.product };
      if (product === "var_new_3") keys.product = `${KEYS.product.slice(0, -1)}9`;
      // Made, and waiting for its photo's sizes.
      const waiting = await run(asked, { keys });
      expect(waiting).toMatchObject({ kind: "waiting", state: { product } });
      const made = server.entries.get(general);
      if (made === undefined) throw new Error(general);
      made.draft = { ...made.draft, attributes: [screen(40)] };
      made.version += 1;
      expect(await whole(asked, after(waiting))).toMatchObject({ kind: "made", id: product });
      expect(server.published).toEqual([]);
      expect(server.entries.get(product)).toMatchObject({ state: "draft", draft: { image: { id: "img_new" } } });
    }
  });

  it("is in doubt when what it created comes back under an id Studio wouldn't open, and the same press asks again", async () => {
    server.on.set("createCatalogFamily", { result: ok({ id: "../x" }), after: true });
    const lost = await run();
    expect(lost).toMatchObject({ kind: "maybe" });
    expect(lost).not.toHaveProperty("state.family");
    expect(await whole(ASKED, after(lost))).toMatchObject({ kind: "made", id: "var_new_2" });
    expect(count("createCatalogFamily")).toBe(2);
    expect([...server.entries.keys()]).toEqual(["prd_smart_tv_43", "prd_new_1", "var_new_2"]);
  });

  it("keeps both as drafts for later, with their photo or without one", async () => {
    expect(await whole({ ...ASKED, publish: false })).toMatchObject({ kind: "made" });
    expect(server.entries.get("var_new_2")).toMatchObject({ state: "draft", draft: { image: { id: "img_new" } } });
    server = new Server();
    called.mockClear();
    expect(await run({ ...ASKED, photos: [], copy: null, publish: false })).toMatchObject({
      kind: "made",
      id: "var_new_2",
    });
    expect(sent()).toEqual(["listStudioCategories", "createCatalogFamily", "createCatalogVariant"]);
  });
});

describe("a press that stops", () => {
  it("makes nothing while the photo's file is checked, nor for one refused or gone", async () => {
    server.photo("img_new", "checking");
    expect(await run()).toMatchObject({ kind: "waiting" });
    server.images.set("img_new", { ...server.images.get("img_new"), state: "refused", refusal: "dimensions" });
    expect(await run()).toMatchObject({ kind: "file", photo: "img_new", refusal: "dimensions" });
    // Said before another that's only waited for.
    server.photo("img_side", "checking");
    const several = { ...ASKED, photos: [{ id: "img_side", words: EXACT }, ...ASKED.photos] };
    expect(await run(several)).toMatchObject({ kind: "file", photo: "img_new" });
    server.images.delete("img_new");
    expect(await run()).toMatchObject({ kind: "lost", photo: "img_new" });
    expect(new Set(sent())).toEqual(new Set(["getStudioCatalogImage"]));
  });

  it("goes on after any lost answer, and makes, approves and publishes nothing twice (T54)", async () => {
    const writes = [
      "createCatalogFamily",
      "createCatalogVariant",
      "decideCatalogImage",
      "saveCatalogVersion",
      "publishCatalogEntry",
    ];
    const inDraft: NewProduct = { ...ASKED, family: { id: "prd_en_attente", draft: 1 } };
    for (const [asked, general, product] of [
      [ASKED, "prd_new_1", "var_new_2"],
      [inDraft, "prd_en_attente", "var_new_1"],
    ] as const) {
      for (const operation of writes) {
        // One there is isn't created.
        if (asked === inDraft && operation === "createCatalogFamily") continue;
        // The first answer of its kind, the general product's, then the second, the product's.
        for (const nth of operation.startsWith("create") ? [1] : [1, 2]) {
          const which = `${general} ${operation} ${String(nth)}`;
          server = new Server();
          called.mockClear();
          if (asked === inDraft)
            server.entry("prd_en_attente", "family", { title: "Smart TV 32 pouces", attributes: [screen(32)] });
          server.on.set(operation, { result: unreachable, after: true, nth });
          const lost = await whole(asked);
          expect(lost, which).toMatchObject({ kind: "maybe" });
          expect(await whole(asked, after(lost)), which).toMatchObject({ kind: "made", id: product });
          expect([...server.entries.keys()], which).toEqual(["prd_smart_tv_43", general, product]);
          expect(server.entries.get(general), which).toMatchObject({ state: "published" });
          expect(server.entries.get(product), which).toMatchObject({ state: "published" });
          expect(server.published, which).toEqual([general, product]);
        }
      }
    }
    // Its checks read with no answer: nothing is in doubt, and nothing published.
    server = new Server();
    server.on.set("previewCatalogPublish", { result: unreachable });
    const unread = await whole();
    expect(unread).toMatchObject({ kind: "unread", state: { product: "var_new_2" } });
    expect(server.published).toEqual([]);
    expect(await whole(ASKED, after(unread))).toMatchObject({ kind: "made" });
    expect(server.published).toEqual(["prd_new_1", "var_new_2"]);
  });

  it("keeps the general product once it's made, whatever the product lacked", async () => {
    server.on.set("createCatalogVariant", { result: refusal(422, "INVALID_REQUEST", "gtin") });
    const refused = await run();
    expect(refused).toMatchObject({ kind: "fields", fields: { gtin: "format" }, state: { family: "prd_new_1" } });
    const righted = { ...ASKED, values: { ...ASKED.values, title: "Écranor 32EX1" } };
    expect(await whole(righted, after(refused))).toMatchObject({ kind: "made" });
    expect(count("createCatalogFamily")).toBe(1);
    expect(server.entries.get("var_new_2")).toMatchObject({
      published: { family_id: "prd_new_1", title: "Écranor 32EX1" },
    });
  });

  it("asks what the category requires since the page read it of a product without a reference, before it's sent (FQ158)", async () => {
    const { family } = ASKED;
    const bare = { ...ASKED, values: { ...ASKED.values, model: "", attributes: {} } };
    const asked = { ...bare, family: "title" in family ? { ...family, attributes: {} } : family };
    expect(await run(asked)).toMatchObject({ kind: "fields", fields: { attribute_ecran_pouces: "missing" } });
    expect(sent()).not.toContain("createCatalogVariant");
  });

  it("marks the new general product's name when that's what is refused", async () => {
    server.on.set("createCatalogFamily", { result: refusal(422, "INVALID_REQUEST", "title") });
    expect(await run()).toMatchObject({ kind: "fields", fields: { family_name: "format" } });
    expect(sent()).not.toContain("createCatalogVariant");
  });

  it("sends nothing in doubt when what it reads first has no answer, or says the category or general product is gone", async () => {
    server.on.set("listStudioCategories", { result: unreachable });
    expect(await run()).toMatchObject({ kind: "unread" });
    expect(await run({ ...ASKED, category: "cat_gone" })).toMatchObject({ kind: "gone" });
    expect(await run({ ...IN_ONE, family: { id: "prd_gone" } })).toMatchObject({ kind: "gone" });
    const archived = server.entries.get("prd_smart_tv_43");
    if (archived !== undefined) archived.state = "archived";
    expect(await run(IN_ONE)).toMatchObject({ kind: "gone" });
    // A product's own id is no general product's.
    server.entry("var_other", "variant", { title: "x" });
    expect(await run({ ...IN_ONE, family: { id: "var_other" } })).toMatchObject({ kind: "gone" });
    expect(sent().filter((operation) => operation.startsWith("create"))).toEqual([]);
  });

  it("says who may, what was refused, and the end of the session", async () => {
    server.on.set("createCatalogVariant", { result: refusal(403, "FORBIDDEN") });
    expect(await run(IN_ONE)).toMatchObject({
      kind: "forbidden",
      operation: "createCatalogVariant",
      roles: ["support"],
    });
    server.on.set("createCatalogVariant", { result: refusal(500, "INTERNAL") });
    expect(await run(IN_ONE)).toMatchObject({ kind: "refused", reference: "req_x" });
    server.on.set("createCatalogVariant", { result: refusal(401, "UNAUTHENTICATED") });
    expect(await run(IN_ONE)).toEqual({ kind: "ended" });
  });

  it("ends on the product's page once it's made, whatever its publication lacks", async () => {
    server.on.set("publishCatalogEntry", { result: refusal(409, "CATALOG_CHECKS_FAILED") });
    // The general product isn't published: neither is the product, which its page says.
    expect(await whole()).toMatchObject({ kind: "made", id: "var_new_2" });
    expect(server.entries.get("prd_new_1")).toMatchObject({ state: "draft" });
    expect(server.entries.get("var_new_2")).toMatchObject({ state: "draft", draft: { image: { id: "img_new" } } });
    expect(count("publishCatalogEntry")).toBe(1);
  });

  it("takes back from the browser only its own keys and ids Studio would open", () => {
    expect(addStateOf({ keys: KEYS, family: "prd_x", product: "../x", familyPhotos: 3 })).toEqual({
      keys: KEYS,
      family: "prd_x",
      familyPhotos: {},
      photos: {},
    });
    expect(addStateOf({ keys: { family: KEYS.family, product: KEYS.family } })).toBeNull();
    expect(addStateOf({ keys: { family: "x", product: KEYS.product } })).toBeNull();
    expect(addStateOf(null)).toBeNull();
  });
});
