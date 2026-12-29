// A product's photo on Studio's server (app/(studio)/catalogue/produits/[id]/photo/steps.ts), with the API client and
// the viewer's roles replaced: the file's ticket (app/(studio)/upload-steps.ts: one key per file kept across retries,
// the replay after the file arrived, nothing asked or sent without the storage origin or to a URL elsewhere; T15, T54);
// and one to five photos put on their product (cat §4.1; ADR-082, ADR-084): the new ones approved with what the operator
// said of each, waited for until their public sizes are made, the whole list saved in order on the draft and published
// when it's all that changes, each step read first and never done twice (T54), someone else's photos never replaced
// unread, each refusal the contract allows, and what the browser sent, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  PHOTO_DOOR,
  place,
  placeStateOf,
  placingOf,
  type PlaceOutcome,
  type PlaceState,
  type Placing,
} from "../app/(studio)/catalogue/produits/[id]/photo/steps.ts";
import { askTicket, uploadStateOf, type TicketOutcome, type UploadState } from "../app/(studio)/upload-steps.ts";
import { call, type ApiResult } from "./api.ts";
import { CONTENT_TYPES, type PhotoWords } from "./photos.ts";
import { factsOf, type FileFacts } from "./upload.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const STORAGE = "https://storage.monbro.test";
const UPLOAD_URL = `${STORAGE}/storage/v1/object/upload/sign/monbro-private/pending/upl_new?token=t`;

const ok = (data: unknown, status = 201): ApiResult<never> => ({ ok: true, status, data: data as never });
const refusal = (status: number, code: string, param?: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: {
    code,
    message: "refused",
    request_id: `req_${code.toLowerCase()}`,
    ...(param === undefined ? {} : { param }),
  } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };
const sentWith = (index = 0) => called.mock.calls[index]?.[1];

beforeEach(() => {
  called.mockReset();
  vi.stubEnv("SUPABASE_URL", STORAGE);
});

describe("the upload's ticket", () => {
  const JPEG: FileFacts = { type: "image/jpeg", size: 482_113, sha256: "a".repeat(64) };
  const ticket = (contentType = "image/jpeg", url = UPLOAD_URL) => ({
    image_id: "img_new",
    upload: {
      upload_id: "upl_new",
      upload_url: url,
      headers: [
        { name: "Content-Type", value: contentType },
        { name: "Cache-Control", value: "no-store" },
      ],
      expires_at: "2026-12-02T08:50:00Z",
      server_time: "2026-12-02T08:40:00Z",
    },
  });
  const ask = (from: UploadState, facts = JPEG, storage: string | null = STORAGE): Promise<TicketOutcome> =>
    askTicket(PHOTO_DOOR, from, facts, "tok", undefined, storage);
  const stateIn = (outcome: TicketOutcome): UploadState => {
    if (outcome.kind === "ended") throw new Error("the session ended");
    return outcome.state;
  };

  it("asks with the file's type and exact size under a new key, and keeps the ticket for the page", async () => {
    called.mockResolvedValueOnce(ok(ticket()));
    const outcome = await ask({});
    expect(called.mock.calls[0]?.[0]).toBe("createStudioCatalogUpload");
    expect(sentWith()).toMatchObject({
      method: "post",
      path: "/v1/studio/catalog-images",
      body: { content_type: "image/jpeg", byte_size: 482_113 },
      token: "tok",
    });
    expect(sentWith()?.idempotencyKey).toMatch(UUID);
    expect(outcome).toMatchObject({
      kind: "ticket",
      state: { made: "img_new", command: { key: sentWith()?.idempotencyKey } },
      ticket: { id: "img_new", url: UPLOAD_URL },
    });
  });

  it("asks again under the same key for the same file, and gets the same image with a fresh URL", async () => {
    called.mockResolvedValueOnce(ok(ticket())).mockResolvedValueOnce(ok(ticket()));
    const first = stateIn(await ask({}));
    await ask(first);
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
  });

  it("takes a new key for another file, and forgets the image the last one made", async () => {
    called.mockResolvedValueOnce(ok(ticket())).mockResolvedValueOnce(unreachable);
    const first = stateIn(await ask({}));
    const second = await ask(first, { ...JPEG, sha256: "b".repeat(64) });
    expect(sentWith(1)?.idempotencyKey).not.toBe(sentWith(0)?.idempotencyKey);
    // The new file's send got no answer: it stays in doubt, under its own key.
    expect(second).toEqual({
      kind: "unknown",
      state: { command: stateIn(second).command, unanswered: sentWith(1)?.idempotencyKey },
    });
  });

  it("keeps a send that got no answer in doubt through another file's refusal, which settles nothing of it", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(422, "INVALID_REQUEST"));
    const lost = stateIn(await ask({}));
    expect(lost.unanswered).toBe(sentWith(0)?.idempotencyKey);
    const refused = await ask(lost, { ...JPEG, sha256: "b".repeat(64) });
    expect(refused).toMatchObject({ kind: "refused", state: { unanswered: sentWith(0)?.idempotencyKey } });
    expect(sentWith(1)?.idempotencyKey).not.toBe(sentWith(0)?.idempotencyKey);
  });

  it("is settled by its own key's answer, and puts a first send throttled in no doubt", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(422, "INVALID_REQUEST"));
    const lost = stateIn(await ask({}));
    expect(stateIn(await ask(lost))).not.toHaveProperty("unanswered");
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(stateIn(await ask({}))).not.toHaveProperty("unanswered");
  });

  it("sends under the page's own key, unsent yet, so a send whose answer never came back to the page goes again under it", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(ok(ticket()));
    const page: UploadState = { command: { key: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", sentFor: null } };
    // Studio's own answer was lost: the page still holds the state it had, and sends it again.
    await ask(page);
    await ask(page);
    expect(sentWith(0)?.idempotencyKey).toBe(page.command?.key);
    expect(sentWith(1)?.idempotencyKey).toBe(page.command?.key);
  });

  it("keeps the key after no answer, so the retry makes no second image", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(ok(ticket()));
    const lost = await ask({});
    expect(lost.kind).toBe("unknown");
    await ask(stateIn(lost));
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
  });

  it("goes to the image once its file arrived (STATE_CONFLICT on the same key)", async () => {
    called.mockResolvedValueOnce(ok(ticket())).mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const first = stateIn(await ask({}));
    expect(await ask(first)).toMatchObject({ kind: "arrived", made: "img_new" });
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(await ask({})).toMatchObject({ kind: "arrived", made: null });
  });

  it("asks nothing without the storage origin", async () => {
    expect(await ask({}, JPEG, null)).toEqual({ kind: "unconfigured", state: {} });
    expect(called).not.toHaveBeenCalled();
  });

  it("sends nothing to a URL elsewhere, or one declaring another type (T15)", async () => {
    called.mockResolvedValueOnce(ok(ticket("image/jpeg", "https://storage.example.invalid/upload/sign/x?token=mock")));
    // The image was made: the page names it, and says nothing was sent rather than a missing setting.
    expect(await ask({})).toMatchObject({ kind: "mismatch", made: "img_new" });
    called.mockResolvedValueOnce(ok(ticket("image/png")));
    const outcome = await ask({});
    expect(outcome).toMatchObject({ kind: "mismatch", made: "img_new" });
    // The image made is known, so a retry under the same key names it.
    expect(stateIn(outcome).made).toBe("img_new");
  });

  it("says the API's refusal of the file at the file, and each other refusal", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "content_type"));
    expect(await ask({})).toMatchObject({ kind: "file", problem: "type" });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "byte_size"));
    expect(await ask({})).toMatchObject({ kind: "file", problem: "size" });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(await ask({})).toMatchObject({ kind: "forbidden", roles: ["support"], reference: "req_forbidden" });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await ask({})).toEqual({ kind: "ended" });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "Idempotency-Key"));
    expect(await ask({})).toMatchObject({ kind: "refused", reference: "req_invalid_request" });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    // A new key is the way out; the conflicting one stays in doubt, since the API keeps a key only
    // for a command it made.
    const mismatch = await ask({ command: { key: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", sentFor: null } });
    expect(mismatch).toMatchObject({
      kind: "refused",
      state: { unanswered: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", command: { sentFor: null } },
      reference: "req_idempotency_mismatch",
    });
    expect(stateIn(mismatch).command?.key).toMatch(UUID);
    expect(stateIn(mismatch).command?.key).not.toBe("0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a");
  });

  it("reads the file's facts and the state the browser sent back, refusing what it wouldn't send", () => {
    expect(factsOf({ type: "image/webp", size: 10, sha256: "f".repeat(64) }, CONTENT_TYPES)).toEqual({
      type: "image/webp",
      size: 10,
      sha256: "f".repeat(64),
    });
    for (const value of [
      { type: "image/gif", size: 10, sha256: "f".repeat(64) },
      { type: "image/png", size: 0, sha256: "f".repeat(64) },
      { type: "image/png", size: 10_000_001, sha256: "f".repeat(64) },
      { type: "image/png", size: 1.5, sha256: "f".repeat(64) },
      { type: "image/png", size: 10, sha256: "F".repeat(64) },
      null,
    ]) {
      expect(factsOf(value, CONTENT_TYPES)).toBeNull();
    }
    const command = { key: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", sentFor: null };
    expect(uploadStateOf({ command, made: "img_new" })).toEqual({ command, made: "img_new" });
    expect(uploadStateOf({ command, made: "../x" })).toEqual({ command });
    expect(uploadStateOf({ command: { key: "x" }, made: "img_new" })).toEqual({});
    expect(uploadStateOf("x")).toEqual({});
    expect(uploadStateOf({ command, unanswered: command.key })).toEqual({ command, unanswered: command.key });
    expect(uploadStateOf({ command, unanswered: "*" })).toEqual({ command, unanswered: "*" });
    expect(uploadStateOf({ command, unanswered: "../x" })).toEqual({ command });
  });
});

describe("a product's photos put on it", () => {
  const PRODUCT = "var_telesahel_43ts";
  const PHOTO = "img_new";
  const founder = { display_name: "Ben" };
  const decidedNow = { decided_by: founder, decided_at: "2026-12-02T08:41:00Z" };
  const image = (state: string, fields: object = {}) => ({
    id: PHOTO as string,
    state,
    content_type: "image/jpeg",
    used_by: [],
    uploaded_by: founder,
    uploaded_at: "2026-12-02T08:40:00Z",
    version: 2,
    ...fields,
  });
  const approved = image("approved", {
    ...decidedNow,
    kind: "exact",
    exact_for: { id: PRODUCT, kind: "variant", title: "Télésahel 43TS" },
    rights_basis: "owned",
    source: "Mon Bro",
    alt_text: "Téléviseur Télésahel 43TS, vu de face",
    version: 3,
  });
  // Its public sizes, made by the worker after the approval.
  const inSizes = {
    ...approved,
    sizes: [{ width: 640, url: `${STORAGE}/storage/v1/object/public/monbro-public/catalog/640.webp` }],
    version: 4,
  };
  const version = (number: number, fields: object = {}) => ({
    number,
    title: "Télésahel 43TS",
    brand: "Télésahel",
    model: "43TS",
    pack: { count: 1 },
    attributes: [],
    conditions: ["new"],
    aliases: [],
    schema_version: 1,
    ready_for_review: false,
    saved_at: "2026-12-02T08:35:00Z",
    saved_by: {},
    ...fields,
  });
  /** What a version says of the photos it shows, the first its main one. */
  const shows = (...ids: readonly string[]) => ({
    image: { id: ids[0], kind: "exact" },
    images: ids.map((id) => ({ id, kind: "exact" })),
  });
  const entry = (fields: object = {}) => ({
    id: PRODUCT,
    kind: "variant",
    state: "published",
    published: version(1, shows("img_old")),
    aliases: [],
    version: 7,
    ...fields,
  });
  const drafted = (fields: object = {}) => entry({ draft: version(2, shows(PHOTO)), version: 8, ...fields });

  const WORDS: PhotoWords = {
    kind: "exact",
    rights: "owned",
    source: "",
    alt: "Téléviseur Télésahel 43TS, vu de face",
  };
  const ASKED: Placing = { entryId: PRODUCT, shown: ["img_old"], photos: [{ id: PHOTO, words: WORDS }] };
  const run = (from: PlaceState = {}, asked: Placing = ASKED) => place(from, asked, { token: "tok", mock: undefined });
  const stateIn = (outcome: PlaceOutcome): PlaceState => {
    if (outcome.kind === "ended") throw new Error("the session ended");
    return outcome.state;
  };
  const answers = (...results: readonly ApiResult<never>[]) => {
    called.mockReset();
    for (const result of results) called.mockResolvedValueOnce(result);
  };
  const asked = () => called.mock.calls.map(([operation]) => operation);

  it("approves it, then waits for its public sizes before the product names it", async () => {
    answers(ok(image("to_review")), ok({}));
    const first = await run();
    expect(first).toMatchObject({ kind: "waiting", state: { approved: [PHOTO] } });
    expect(asked()).toEqual(["getStudioCatalogImage", "decideCatalogImage"]);
    expect(sentWith(1)).toMatchObject({
      method: "post",
      path: "/v1/studio/catalog-images/img_new/decisions",
      ifMatch: 2,
      token: "tok",
      body: {
        outcome: "approve",
        shows: { kind: "exact", variant_id: PRODUCT },
        rights_basis: "owned",
        source: "Mon Bro",
        alt_text: "Téléviseur Télésahel 43TS, vu de face",
        identity_checked: true,
      },
    });
    expect(sentWith(1)?.idempotencyKey).toMatch(UUID);
    // Not made yet: nobody could see it, so the product keeps the one it has.
    answers(ok(approved));
    expect(await run(stateIn(first))).toMatchObject({ kind: "waiting", state: { approved: [PHOTO] } });
    expect(asked()).toEqual(["getStudioCatalogImage"]);
  });

  it("saves it on the draft once its sizes are made and publishes it, each at the version just read", async () => {
    answers(ok(inSizes), ok(entry()), ok(drafted()), ok({}));
    expect(await run()).toMatchObject({ kind: "done", published: true, state: { approved: [PHOTO], saved: [PHOTO] } });
    expect(asked()).toEqual([
      "getStudioCatalogImage",
      "getStudioCatalogEntry",
      "saveCatalogVersion",
      "publishCatalogEntry",
    ]);
    // Nothing of the product changes but its photos.
    expect(sentWith(2)).toMatchObject({
      method: "put",
      path: "/v1/studio/catalog-entries/var_telesahel_43ts/draft",
      ifMatch: 7,
      body: { image_ids: [PHOTO] },
    });
    expect(Object.keys(sentWith(2)?.body ?? {})).toEqual(["image_ids"]);
    expect(sentWith(3)).toMatchObject({
      path: "/v1/studio/catalog-entries/var_telesahel_43ts/publications",
      ifMatch: 8,
      body: { draft_number: 2 },
    });
    expect(sentWith(3)?.idempotencyKey).toMatch(UUID);
  });

  it("goes on with a photo whose sizes are at an address Studio doesn't show (T15)", async () => {
    const elsewhere = { ...inSizes, sizes: [{ width: 640, url: "https://elsewhere.example/640.webp" }] };
    answers(ok(elsewhere), ok(entry()), ok(drafted()), ok({}));
    expect(await run()).toMatchObject({ kind: "done", published: true });
  });

  it("leaves a product never published in its draft, and one whose draft holds other changes", async () => {
    const neverPublished = { state: "draft", published: undefined };
    answers(ok(inSizes), ok(entry({ ...neverPublished, draft: version(1) })), ok(drafted(neverPublished)));
    const first = await run({}, { ...ASKED, shown: [] });
    expect(first).toMatchObject({ kind: "done", published: false });
    expect(asked()).not.toContain("publishCatalogEntry");
    const other = version(2, { ...shows("img_old"), title: "Télésahel 43TS (corrigé)" });
    answers(
      ok(inSizes),
      ok(entry({ draft: other })),
      ok(drafted({ draft: version(2, { ...shows(PHOTO), title: "Télésahel 43TS (corrigé)" }) })),
    );
    expect(await run()).toMatchObject({ kind: "done", published: false });
    expect(asked()).not.toContain("publishCatalogEntry");
  });

  it("publishes with its photo a product only just made, whose draft holds nothing but what was sent (ADR-083)", async () => {
    const made = { state: "draft", published: undefined };
    answers(
      ok(inSizes),
      ok(entry({ ...made, draft: version(1), version: 1 })),
      ok(drafted({ ...made, version: 2 })),
      ok({}),
    );
    expect(await run({}, { ...ASKED, shown: [], first: true })).toMatchObject({ kind: "done", published: true });
    expect(sentWith(3)).toMatchObject({ ifMatch: 2, body: { draft_number: 2 } });
    // The browser never asks it of a product already there: only the page that adds one does.
    expect(placingOf({ ...ASKED, first: true })).not.toHaveProperty("first");
  });

  it("takes « prêt à publier » off a draft it changes, as any save does (ADR-073)", async () => {
    const ready = version(1, { ready_for_review: true });
    answers(
      ok(inSizes),
      ok(entry({ state: "draft", published: undefined, draft: ready })),
      ok(drafted({ state: "draft", published: undefined })),
    );
    await run({}, { ...ASKED, shown: [] });
    expect(sentWith(2)?.body).toEqual({ image_ids: [PHOTO], ready_for_review: false });
  });

  it("puts a photo already approved with nothing said of it", async () => {
    answers(ok(inSizes), ok(entry()), ok(drafted()), ok({}));
    expect(await run({}, { ...ASKED, photos: [{ id: PHOTO, words: null }] })).toMatchObject({
      kind: "done",
      published: true,
    });
    expect(asked()).not.toContain("decideCatalogImage");
  });

  /** Answers each photo's own reads and decisions, in turn, then the product's. */
  const byPhoto = (
    photos: Readonly<Record<string, readonly ApiResult<never>[]>>,
    ...product: readonly ApiResult<never>[]
  ) => {
    called.mockReset();
    const [turns, rest] = [new Map(Object.entries(photos).map(([id, all]) => [id, [...all]])), [...product]];
    called.mockImplementation((_operation, { path }) => {
      const id = /catalog-images\/([^/]+)/u.exec(path)?.[1];
      const next = (id === undefined ? rest : turns.get(id))?.shift();
      if (next === undefined) throw new Error(`nothing left to answer ${path}`);
      return Promise.resolve(next);
    });
  };
  const own = (id: string, one: object) => ({ ...one, id });

  it("puts several at once in the order asked, the first the main one, and looks only at those the product didn't show (ADR-084)", async () => {
    const photos = [
      { id: "img_a", words: WORDS },
      { id: "img_old", words: null },
      { id: "img_b", words: { ...WORDS, alt: "Téléviseur Télésahel 43TS, vu de côté" } },
    ];
    const several: Placing = { ...ASKED, photos };
    byPhoto({
      img_a: [ok(own("img_a", image("to_review"))), ok({})],
      img_b: [ok(own("img_b", image("to_review"))), ok({})],
    });
    const first = await run({}, several);
    expect(first).toMatchObject({ kind: "waiting", state: { approved: ["img_a", "img_b"] } });
    const decisions = called.mock.calls.filter(([operation]) => operation === "decideCatalogImage");
    // Sent at once, in either order: each photo with its own words.
    const said = decisions.map(([, { path, body }]) => [
      /catalog-images\/([^/]+)/u.exec(path)?.[1],
      (body as { alt_text: string }).alt_text,
    ]);
    expect(Object.fromEntries(said)).toEqual({
      img_a: "Téléviseur Télésahel 43TS, vu de face",
      img_b: "Téléviseur Télésahel 43TS, vu de côté",
    });
    // Each approval goes under its own key.
    expect(new Set(decisions.map(([, sent]) => sent.idempotencyKey)).size).toBe(2);
    const listed = entry({ draft: version(2, shows("img_a", "img_old", "img_b")), version: 8 });
    byPhoto(
      { img_a: [ok(own("img_a", inSizes))], img_b: [ok(own("img_b", inSizes))] },
      ok(entry()),
      ok(listed),
      ok({}),
    );
    expect(await run(stateIn(first), several)).toMatchObject({ kind: "done", published: true });
    const [, saved] = called.mock.calls.find(([operation]) => operation === "saveCatalogVersion") ?? [];
    expect(saved?.body).toEqual({ image_ids: ["img_a", "img_old", "img_b"] });
  });

  it("puts another first, or takes one off, without looking at any photo again", async () => {
    const both = entry({ published: version(1, shows("img_old", "img_side")) });
    const turned: Placing = {
      entryId: PRODUCT,
      shown: ["img_old", "img_side"],
      photos: [
        { id: "img_side", words: null },
        { id: "img_old", words: null },
      ],
    };
    answers(ok(both), ok(entry({ draft: version(2, shows("img_side", "img_old")), version: 8 })), ok({}));
    expect(await run({}, turned)).toMatchObject({ kind: "done", published: true });
    expect(asked()).toEqual(["getStudioCatalogEntry", "saveCatalogVersion", "publishCatalogEntry"]);
    expect(sentWith(1)?.body).toEqual({ image_ids: ["img_side", "img_old"] });
    answers(ok(both), ok(entry({ draft: version(2, shows("img_side")), version: 8 })), ok({}));
    const less = { ...turned, photos: turned.photos.slice(0, 1) };
    expect(await run({}, less)).toMatchObject({ kind: "done", published: true });
    expect(sentWith(1)?.body).toEqual({ image_ids: ["img_side"] });
  });

  it("says which photo stopped it, what's to put right before what only waits, and what's in doubt before both", async () => {
    const several: Placing = {
      ...ASKED,
      photos: ["img_a", "img_b", "img_c"].map((id) => ({ id, words: WORDS })),
    };
    const checking = (id: string) => [ok(own(id, image("checking")))];
    byPhoto({
      img_a: checking("img_a"),
      img_b: [ok(own("img_b", image("refused", { refusal: "dimensions" })))],
      img_c: checking("img_c"),
    });
    expect(await run({}, several)).toMatchObject({ kind: "file", photo: "img_b", refusal: "dimensions" });
    byPhoto({
      img_a: checking("img_a"),
      img_b: [ok(own("img_b", image("refused", { refusal: "dimensions" })))],
      img_c: [ok(own("img_c", image("to_review"))), unreachable],
    });
    const lost = await run({}, several);
    expect(lost.kind).toBe("maybe");
    // The one in doubt goes again under its key.
    const decided = () => called.mock.calls.find(([operation]) => operation === "decideCatalogImage")?.[1];
    const key = decided()?.idempotencyKey;
    byPhoto({
      img_a: checking("img_a"),
      img_b: checking("img_b"),
      img_c: [ok(own("img_c", image("to_review"))), ok({})],
    });
    expect(await run(stateIn(lost), several)).toMatchObject({ kind: "waiting", state: { approved: ["img_c"] } });
    expect(decided()?.idempotencyKey).toBe(key);
  });

  it("does nothing twice: what's already done is read, and the press goes on from there (T54)", async () => {
    // Everything done, its last answer lost.
    answers(ok(inSizes), ok(entry({ published: version(2, shows(PHOTO)), version: 9 })));
    expect(await run()).toMatchObject({ kind: "done", published: true });
    expect(asked()).toEqual(["getStudioCatalogImage", "getStudioCatalogEntry"]);
    // On the draft, not published yet.
    answers(ok(inSizes), ok(drafted()), ok({}));
    expect(await run()).toMatchObject({ kind: "done", published: true });
    expect(asked()).toEqual(["getStudioCatalogImage", "getStudioCatalogEntry", "publishCatalogEntry"]);
  });

  it("keeps each command's key across a retry after no answer", async () => {
    answers(ok(image("to_review")), unreachable);
    const lost = await run();
    expect(lost.kind).toBe("maybe");
    const key = sentWith(1)?.idempotencyKey;
    answers(ok(image("to_review")), ok({}));
    const approval = await run(stateIn(lost));
    expect(sentWith(1)?.idempotencyKey).toBe(key);
    expect(approval).toMatchObject({ kind: "waiting", state: { approved: [PHOTO] } });
    answers(ok(inSizes), ok(entry()), ok(drafted()), unreachable);
    const later = await run(stateIn(approval));
    expect(later).toMatchObject({ kind: "maybe", state: { approved: [PHOTO], saved: [PHOTO] } });
    const publication = sentWith(3)?.idempotencyKey;
    answers(ok(inSizes), ok(drafted()), ok({}));
    expect(await run(stateIn(later))).toMatchObject({ kind: "done" });
    expect(sentWith(2)?.idempotencyKey).toBe(publication);
  });

  it("reads twice more what moved between a read and its write, and stops when it moves again", async () => {
    const moved = refusal(409, "VERSION_CONFLICT");
    answers(
      ok(image("to_review")),
      refusal(409, "STATE_CONFLICT"),
      ok(inSizes),
      ok(entry()),
      moved,
      ok(entry()),
      moved,
      ok(entry()),
      moved,
    );
    expect(await run()).toMatchObject({ kind: "moved", state: { approved: [PHOTO] } });
    expect(asked().filter((operation) => operation === "saveCatalogVersion")).toHaveLength(3);
    answers(ok(inSizes), ok(drafted()), moved, ok(drafted()), ok({}));
    expect(await run()).toMatchObject({ kind: "done", published: true });
    // Overtaking a press whose answer was lost: its save, then its publication, each met once.
    answers(
      ok(inSizes),
      ok(entry()),
      moved,
      ok(drafted()),
      moved,
      ok(entry({ published: version(2, shows(PHOTO)), version: 9 })),
    );
    expect(await run()).toMatchObject({ kind: "done", published: true });
  });

  it("never replaces unread a photo someone else put on the product meanwhile", async () => {
    answers(ok(inSizes), ok(entry({ published: version(2, shows("img_other")) })));
    expect(await run()).toMatchObject({ kind: "changed" });
    expect(asked()).not.toContain("saveCatalogVersion");
    // Nor one put on its draft between the save and the publication: the page no longer says the draft holds this one.
    const theirs = entry({ draft: version(3, shows("img_other")), version: 9 });
    answers(ok(inSizes), ok(entry()), ok(drafted()), refusal(409, "VERSION_CONFLICT"), ok(theirs));
    const outcome = await run();
    expect(outcome).toMatchObject({ kind: "changed", state: { approved: [PHOTO] } });
    expect(stateIn(outcome).saved).toBeUndefined();
    expect(asked().filter((operation) => operation === "publishCatalogEntry")).toHaveLength(1);
  });

  it("keeps a photo approved when a later look at it gets no answer: what was said of it no longer changes", async () => {
    answers(ok(image("to_review")), ok({}));
    const first = await run();
    answers(unreachable);
    const second = await run(stateIn(first));
    expect(second).toMatchObject({ kind: "unread", state: { approved: [PHOTO] } });
    // Taken off the list meanwhile, it's no longer said to be on its way.
    byPhoto({ img_b: [ok(own("img_b", image("checking")))] });
    const other: Placing = { ...ASKED, photos: [{ id: "img_b", words: WORDS }] };
    expect(await run(stateIn(second), other)).toMatchObject({ kind: "waiting", state: { approved: [] } });
  });

  it("goes on from the list it saved itself, changed since on the page, and still not over someone else's", async () => {
    // Saved, its publication without an answer.
    answers(ok(inSizes), ok(entry()), ok(drafted()), unreachable);
    const lost = stateIn(await run());
    const more: Placing = { ...ASKED, photos: [...ASKED.photos, { id: "img_old", words: null }] };
    const both = entry({ draft: version(2, shows(PHOTO, "img_old")), version: 9 });
    answers(ok(inSizes), ok(drafted()), ok(both), ok({}));
    expect(await run(lost, more)).toMatchObject({ kind: "done", published: true });
    expect(sentWith(2)).toMatchObject({ ifMatch: 8, body: { image_ids: [PHOTO, "img_old"] } });
    answers(ok(inSizes), ok(entry({ draft: version(3, shows("img_other")), version: 9 })));
    const outcome = await run(lost, more);
    expect(outcome).toMatchObject({ kind: "changed" });
    expect(stateIn(outcome).saved).toBeUndefined();
  });

  it("saves a draft's photos once more though none was changed, which takes one withdrawn off it, then publishes it", async () => {
    // Its main photo was withdrawn: it still names it, and shows the one left.
    const left = { image: { id: "img_gone", kind: "exact" }, images: [{ id: PHOTO, kind: "exact" }] };
    const kept: Placing = { entryId: PRODUCT, shown: [PHOTO], photos: [{ id: PHOTO, words: null }], again: true };
    answers(ok(drafted({ draft: version(2, left) })), ok(drafted({ version: 9 })), unreachable);
    const lost = await run({}, kept);
    expect(lost).toMatchObject({ kind: "maybe", state: { saved: [PHOTO] } });
    expect(asked()).toEqual(["getStudioCatalogEntry", "saveCatalogVersion", "publishCatalogEntry"]);
    expect(sentWith(1)).toMatchObject({ ifMatch: 8, body: { image_ids: [PHOTO] } });
    // Once is enough: the next press goes on from there.
    answers(ok(drafted({ version: 9 })), ok({}));
    expect(await run(stateIn(lost), kept)).toMatchObject({ kind: "done", published: true });
    expect(asked()).toEqual(["getStudioCatalogEntry", "publishCatalogEntry"]);
    // Published meanwhile, there's no draft left to save.
    answers(ok(entry({ published: version(2, shows(PHOTO)), version: 10 })));
    expect(await run({}, kept)).toMatchObject({ kind: "done", published: true });
    expect(asked()).toEqual(["getStudioCatalogEntry"]);
  });

  it("waits for the file's check, and says why the check refused it", async () => {
    for (const state of ["uploading", "checking"]) {
      answers(ok(image(state)));
      expect(await run()).toMatchObject({ kind: "waiting" });
    }
    answers(ok(image("refused", { refusal: "dimensions" })));
    expect(await run()).toMatchObject({ kind: "file", photo: PHOTO, refusal: "dimensions" });
    expect(asked()).toEqual(["getStudioCatalogImage"]);
  });

  it("puts no photo refused, withdrawn, gone, or another product's own", async () => {
    answers(ok(image("rejected", { ...decidedNow, reason: "Floue." })));
    expect(await run()).toMatchObject({ kind: "unfit" });
    answers(ok({ ...inSizes, state: "revoked", reason: "Droits à vérifier." }));
    expect(await run()).toMatchObject({ kind: "unfit" });
    answers(refusal(404, "NOT_FOUND"));
    expect(await run()).toMatchObject({ kind: "unfit" });
    answers(ok(inSizes), ok(entry()), refusal(422, "INVALID_REQUEST", "image_ids"));
    expect(await run()).toMatchObject({ kind: "unfit", photo: null });
  });

  it("asks for what the operator's words lack, sending nothing, and says a field the API refused", async () => {
    answers(ok(image("to_review")));
    expect(await run({}, { ...ASKED, photos: [{ id: PHOTO, words: null }] })).toMatchObject({
      kind: "words",
      photo: PHOTO,
      fields: ["kind", "rights", "alt"],
    });
    expect(asked()).toEqual(["getStudioCatalogImage"]);
    for (const [param, field] of [
      ["shows", "kind"],
      ["shows.variant_id", "kind"],
      ["rights_basis", "rights"],
      ["source", "source"],
      ["alt_text", "alt"],
    ] as const) {
      answers(ok(image("to_review")), refusal(422, "INVALID_REQUEST", param), ok(entry()));
      expect(await run(), param).toMatchObject({ kind: "words", fields: [field] });
    }
    answers(ok(image("to_review")), refusal(422, "INVALID_REQUEST", "If-Match"));
    expect(await run()).toMatchObject({ kind: "refused", reference: "req_invalid_request" });
  });

  it("keeps a photo in the draft when the publication's checks no longer pass", async () => {
    answers(ok(inSizes), ok(entry()), ok(drafted()), refusal(409, "CATALOG_CHECKS_FAILED"));
    expect(await run()).toMatchObject({ kind: "done", published: false, state: { saved: [PHOTO] } });
  });

  it("changes nothing on an archived product, and says one that's gone", async () => {
    answers(ok(inSizes), ok(entry({ state: "archived" })));
    expect(await run()).toMatchObject({ kind: "archived" });
    answers(ok(inSizes), ok(entry()), refusal(409, "STATE_CONFLICT"));
    expect(await run()).toMatchObject({ kind: "archived" });
    answers(ok(inSizes), refusal(404, "NOT_FOUND"));
    expect(await run()).toMatchObject({ kind: "gone" });
    // Archived before the approval: the API then refuses what the photo shows, and the product says why.
    answers(
      ok(image("to_review")),
      refusal(422, "INVALID_REQUEST", "shows.variant_id"),
      ok(entry({ state: "archived" })),
    );
    expect(await run()).toMatchObject({ kind: "archived" });
    // An archive discards the draft: nothing says the photo is still in it.
    answers(ok(inSizes), ok(entry({ state: "archived" })));
    expect(stateIn(await run({ approved: [PHOTO], saved: [PHOTO] })).saved).toBeUndefined();
  });

  it("names the operation a role can't do, and ends the session on 401", async () => {
    answers(ok(image("to_review")), refusal(403, "FORBIDDEN"));
    expect(await run()).toMatchObject({
      kind: "forbidden",
      operation: "decideCatalogImage",
      roles: ["support"],
      reference: "req_forbidden",
    });
    answers(ok(inSizes), ok(entry()), refusal(401, "UNAUTHENTICATED"));
    expect(await run()).toEqual({ kind: "ended" });
  });

  it("takes a new key after a key conflict", async () => {
    answers(ok(image("to_review")), refusal(409, "IDEMPOTENCY_MISMATCH"));
    const outcome = await run();
    expect(outcome).toMatchObject({ kind: "refused", reference: "req_idempotency_mismatch" });
    expect(stateIn(outcome).decide?.[PHOTO]?.key).not.toBe(sentWith(1)?.idempotencyKey);
  });

  it("reads another photo's or another product's answer as none, and leaves nothing in doubt after a read with none", async () => {
    answers(ok({ ...inSizes, id: "img_other" }));
    expect(await run()).toMatchObject({ kind: "unread" });
    answers(ok(inSizes), ok(entry({ id: "var_other" })));
    expect(await run()).toMatchObject({ kind: "unread" });
    for (const read of [[unreachable], [ok(inSizes), unreachable]]) {
      answers(...read);
      expect(await run()).toMatchObject({ kind: "unread" });
      expect(asked().every((operation) => operation.startsWith("get"))).toBe(true);
    }
  });

  it("reads what the browser sent, refusing what the page wouldn't send", () => {
    const command = { key: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", sentFor: null };
    expect(
      placeStateOf({
        decide: { [PHOTO]: command, "../x": command, img_b: { key: "x" } },
        publish: { key: "x" },
        approved: [PHOTO],
        saved: true,
      }),
    ).toEqual({ decide: { [PHOTO]: command }, approved: [PHOTO] });
    expect(placeStateOf({ saved: ["img_old", PHOTO] })).toEqual({ saved: ["img_old", PHOTO] });
    expect(placingOf({ ...ASKED, again: true })).toEqual({ ...ASKED, again: true });
    expect(placingOf({ ...ASKED, again: "yes" })).toEqual(ASKED);
    expect(placeStateOf({ approved: [PHOTO, "../x"] })).toEqual({});
    expect(placeStateOf("x")).toEqual({});
    expect(placingOf(ASKED)).toEqual(ASKED);
    const [photo] = ASKED.photos;
    const six = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, words: null }));
    expect(placingOf({ ...ASKED, shown: [], photos: six.slice(0, 5) })).toEqual({
      ...ASKED,
      shown: [],
      photos: six.slice(0, 5),
    });
    for (const sent of [
      null,
      { ...ASKED, entryId: "../x" },
      { ...ASKED, shown: null },
      { ...ASKED, shown: ["../x"] },
      { ...ASKED, photos: [] },
      { ...ASKED, photos: six },
      { ...ASKED, photos: [photo, photo] },
      { ...ASKED, photos: [{ ...photo, id: "../x" }] },
      { ...ASKED, photos: ["img_new"] },
    ]) {
      expect(placingOf(sent)).toBeNull();
    }
  });
});
