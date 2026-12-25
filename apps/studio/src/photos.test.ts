// S02 / Photothèque's reads and words on Studio's server (src/photos.ts; cat §4.1, §4.2; ADR-046; T9,
// T14, T15, T71): each field of an image picked and checked against its state; a URL kept only under
// the project's storage origin and the path the contract gives it; the library's filter and pages;
// the upload's file hints; and the decision's body.
import { describe, expect, it } from "vitest";

import {
  CONTENT_TYPES,
  ALT_MAX,
  APPROVED_QUERY,
  cardEntry,
  cardSquare,
  choiceOf,
  choicesFor,
  currentImageOf,
  decisionBody,
  decisionTypedOf,
  foundVariants,
  moreVariants,
  kindWords,
  libraryHref,
  libraryQuery,
  photoFilterOf,
  photoHref,
  photoIdOf,
  photoPlaceOf,
  pickPhoto,
  pickPhotoPage,
  pickReadUrl,
  refusalWords,
  matchingChoices,
  replacementsFor,
  rightsWords,
  SOURCE_MAX,
  stateWords,
  variantSearchQuery,
  variantWordsOf,
  PHOTO_STATES,
  type DecisionTyped,
  type Photo,
  type PhotoChoice,
} from "./photos.ts";
import { PUBLIC_PATH, READ_PATH, underStorage, UPLOAD_PATH } from "./storage.ts";
import { fileProblem, MAX_BYTES, pickTicket } from "./upload.ts";

const STORAGE = "https://storage.monbro.test";
const PUBLIC = `${STORAGE}/storage/v1/object/public/monbro-public/catalog`;
const founder = { user_id: "usr_founder", display_name: "Ben" };
const telesahel = { id: "cat_telesahel_43ts", kind: "variant", title: "Télésahel 43TS" };

const sizes = (image: string) =>
  [1200, 160, 640, 320].map((width) => ({ width, url: `${PUBLIC}/${image}/1/${String(width)}.jpg` }));

const toReview = {
  id: "img_telesahel_43ts",
  state: "to_review",
  content_type: "image/jpeg",
  width: 1400,
  height: 1400,
  checksum: "9b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3f0a9c1e5b7d2f4a6c8e",
  used_by: [],
  uploaded_by: founder,
  uploaded_at: "2026-12-02T08:10:00Z",
  version: 2,
};
const approved = {
  ...toReview,
  state: "approved",
  kind: "exact",
  exact_for: telesahel,
  rights_basis: "owned",
  source: "Photographie Mon Bro, prise en boutique le 1er décembre 2026",
  alt_text: "Téléviseur Télésahel 43TS, vu de face",
  sizes: sizes("img_telesahel_43ts"),
  used_by: [telesahel],
  decided_by: founder,
  decided_at: "2026-12-02T08:40:00Z",
  version: 3,
};

describe("an image's URLs", () => {
  it("are kept only under the storage origin and the contract's path", () => {
    expect(underStorage(`${STORAGE}/storage/v1/object/public/x/1.jpg`, STORAGE, PUBLIC_PATH)).toBe(
      `${STORAGE}/storage/v1/object/public/x/1.jpg`,
    );
    expect(underStorage(`${STORAGE}/storage/v1/object/sign/x?token=a`, STORAGE, READ_PATH)).toBe(
      `${STORAGE}/storage/v1/object/sign/x?token=a`,
    );
    expect(underStorage(`${STORAGE}/storage/v1/object/upload/sign/x?token=a`, STORAGE, UPLOAD_PATH)).toBe(
      `${STORAGE}/storage/v1/object/upload/sign/x?token=a`,
    );
    for (const [url, path] of [
      // Another origin, a look-alike host, plain HTTP, a user in the address, another port.
      ["https://storage.example.invalid/storage/v1/object/public/x.jpg", PUBLIC_PATH],
      ["https://storage.monbro.test.evil.example/storage/v1/object/public/x.jpg", PUBLIC_PATH],
      ["http://storage.monbro.test/storage/v1/object/public/x.jpg", PUBLIC_PATH],
      ["https://me@storage.monbro.test/storage/v1/object/public/x.jpg", PUBLIC_PATH],
      ["https://storage.monbro.test:8443/storage/v1/object/public/x.jpg", PUBLIC_PATH],
      // The right origin, the wrong path: a public derivative never reads a private object.
      [`${STORAGE}/storage/v1/object/sign/x`, PUBLIC_PATH],
      [`${STORAGE}/storage/v1/object/public/x`, READ_PATH],
      [`${STORAGE}/storage/v1/object/sign/x`, UPLOAD_PATH],
      ["not a url", PUBLIC_PATH],
    ] as const) {
      expect(underStorage(url, STORAGE, path), url).toBeNull();
    }
    expect(underStorage(`${STORAGE}/storage/v1/object/public/x.jpg`, null, PUBLIC_PATH)).toBeNull();
    expect(underStorage(42, STORAGE, PUBLIC_PATH)).toBeNull();
  });
});

describe("an image as the contract answers it", () => {
  it("is read field by field, its derivatives smallest first", () => {
    const photo = pickPhoto(approved, STORAGE);
    expect(photo).toMatchObject({
      id: "img_telesahel_43ts",
      state: "approved",
      kind: "exact",
      exactFor: { id: "cat_telesahel_43ts", kind: "variant", title: "Télésahel 43TS" },
      rights: "owned",
      uploadedBy: "Ben",
      decidedBy: "Ben",
      version: 3,
    });
    expect(photo?.sizes.map((size) => size.side)).toEqual([160, 320, 640, 1200]);
    expect(photo?.usedBy).toEqual([telesahel]);
  });

  it("keeps only the fields it shows, never an operator's id (T9)", () => {
    const photo = pickPhoto({ ...approved, uploaded_by: { ...founder, phone: "+22670000000" }, extra: "x" }, STORAGE);
    expect(JSON.stringify(photo)).not.toContain("usr_founder");
    expect(JSON.stringify(photo)).not.toContain("+22670000000");
    expect(photo).not.toHaveProperty("extra");
    // Each field the image's pages show, and nothing else.
    expect(Object.keys(photo ?? {}).sort()).toEqual(
      [
        "alt",
        "checksum",
        "contentType",
        "decidedAt",
        "decidedBy",
        "exactFor",
        "height",
        "id",
        "kind",
        "reason",
        "refusal",
        "rights",
        "sizes",
        "source",
        "state",
        "uploadedAt",
        "uploadedBy",
        "usedBy",
        "version",
        "width",
        "withheld",
      ].sort(),
    );
  });

  it("shows no derivative off the storage origin, and none before approval", () => {
    const elsewhere = sizes("img_telesahel_43ts").map((size, index) =>
      index === 2 ? { ...size, url: "https://cdn.example.invalid/x.jpg" } : size,
    );
    expect(pickPhoto({ ...approved, sizes: elsewhere }, STORAGE)).toMatchObject({ sizes: [], withheld: true });
    expect(pickPhoto(approved, null)).toMatchObject({ sizes: [], withheld: true });
    expect(pickPhoto(approved, STORAGE)?.withheld).toBe(false);
    // An approval whose derivatives aren't made yet: being made, not withheld.
    expect(pickPhoto({ ...approved, sizes: undefined }, STORAGE)).toMatchObject({ sizes: [], withheld: false });
    expect(pickPhoto({ ...toReview, sizes: sizes("img_telesahel_43ts") }, STORAGE)?.sizes).toEqual([]);
  });

  it("refuses an image whose state and fields disagree", () => {
    const refusedBad = [
      { ...toReview, state: "refused" }, // refused without why
      { ...toReview, refusal: "type" }, // why without refused
      { ...approved, rights_basis: undefined }, // approved without its rights
      { ...approved, alt_text: undefined },
      { ...approved, kind: "exact", exact_for: undefined }, // exact for nothing
      { ...toReview, state: "rejected", decided_by: founder, decided_at: "2026-12-02T08:40:00Z" }, // no reason
      { ...toReview, decided_at: "2026-12-02T08:40:00Z", decided_by: founder }, // decided, not in a decided state
      { ...approved, decided_at: undefined }, // decided by someone, at no time
      { ...toReview, state: "lost" },
      { ...toReview, content_type: "image/gif" },
      { ...toReview, version: 0 },
      { ...toReview, uploaded_at: "yesterday" },
      { ...toReview, width: 0 },
      { ...toReview, checksum: "ABC" },
      { ...toReview, used_by: [{ id: "x y", kind: "variant", title: "?" }] },
      { ...approved, sizes: [{ width: 300, url: `${PUBLIC}/x.jpg` }] },
    ];
    for (const value of refusedBad) expect(pickPhoto(value, STORAGE), JSON.stringify(value)).toBeNull();
  });

  it("reads each state the library names", () => {
    const rejected = {
      ...toReview,
      state: "rejected",
      reason: "Un numéro de téléphone est visible sur le carton.",
      decided_by: founder,
      decided_at: "2026-12-02T08:40:00Z",
      version: 3,
    };
    const revoked = { ...approved, state: "revoked", sizes: undefined, used_by: [], reason: "Droits à vérifier." };
    const refused = { ...toReview, state: "refused", refusal: "dimensions", width: undefined, height: undefined };
    const uploading = { ...toReview, state: "uploading", width: undefined, height: undefined, checksum: undefined };
    for (const value of [
      toReview,
      approved,
      rejected,
      revoked,
      refused,
      uploading,
      { ...uploading, state: "checking" },
    ]) {
      expect(pickPhoto(value, STORAGE)?.state, value.state).toBe(value.state);
    }
    expect(pickPhoto(refused, STORAGE)?.refusal).toBe("dimensions");
  });

  it("shortens a long entry title, never an id", () => {
    const long = "Téléviseur ".repeat(20).trim();
    const photo = pickPhoto({ ...approved, exact_for: { ...telesahel, title: long } }, STORAGE);
    expect(Array.from(photo?.exactFor?.title ?? "")).toHaveLength(100);
    expect(photo?.exactFor?.title.endsWith("…")).toBe(true);
  });

  it("reads a page only when every image on it reads", () => {
    expect(pickPhotoPage({ items: [toReview, approved], next_cursor: "c2" }, STORAGE)).toMatchObject({
      next: "c2",
      items: [{ id: "img_telesahel_43ts" }, { state: "approved" }],
    });
    expect(pickPhotoPage({ items: [] }, STORAGE)).toEqual({ items: [], next: null });
    expect(pickPhotoPage({ items: [toReview, { ...toReview, state: "x" }] }, STORAGE)).toBeNull();
    expect(pickPhotoPage({ items: [], next_cursor: "" }, STORAGE)).toBeNull();
    expect(pickPhotoPage({}, STORAGE)).toBeNull();
  });
});

describe("the upload's ticket", () => {
  const ticket = {
    image_id: "img_new",
    upload: {
      upload_id: "upl_new",
      upload_url: `${STORAGE}/storage/v1/object/upload/sign/monbro-private/pending/upl_new?token=t`,
      headers: [
        { name: "Content-Type", value: "image/jpeg" },
        { name: "Cache-Control", value: "no-store" },
      ],
      expires_at: "2026-12-02T08:50:00Z",
      server_time: "2026-12-02T08:40:00Z",
    },
  };

  const pick = (one: { readonly image_id: string; readonly upload: unknown }, storage: string | null) =>
    pickTicket(one.image_id, one.upload, storage);

  it("is kept with its URL and its headers exactly", () => {
    expect(pick(ticket, STORAGE)).toEqual({
      id: "img_new",
      url: ticket.upload.upload_url,
      headers: ticket.upload.headers,
      expiresAt: "2026-12-02T08:50:00Z",
      serverTime: "2026-12-02T08:40:00Z",
    });
  });

  it("is refused anywhere but the storage origin's upload path, so nothing is sent (T15)", () => {
    const at = (upload_url: string) => ({ ...ticket, upload: { ...ticket.upload, upload_url } });
    expect(pick(at("https://storage.example.invalid/upload/sign/pending/upl_new?token=mock"), STORAGE)).toBeNull();
    expect(pick(at(`${STORAGE}/storage/v1/object/public/x`), STORAGE)).toBeNull();
    expect(pick(ticket, null)).toBeNull();
  });

  it("is refused with a header Studio couldn't send as it is", () => {
    const withHeader = (name: string, value: string) => ({
      ...ticket,
      upload: { ...ticket.upload, headers: [{ name, value }] },
    });
    expect(pick(withHeader("Content Type", "image/jpeg"), STORAGE)).toBeNull();
    expect(pick(withHeader("X-Extra", "a\r\nInjected: 1"), STORAGE)).toBeNull();
    expect(pick({ ...ticket, image_id: "../x" }, STORAGE)).toBeNull();
  });
});

describe("an original's read", () => {
  it("is kept only under the storage origin's signed path", () => {
    const read = {
      url: `${STORAGE}/storage/v1/object/sign/monbro-private/catalog/img_x?token=t`,
      expires_at: "2026-12-02T08:44:30Z",
      server_time: "2026-12-02T08:40:00Z",
    };
    expect(pickReadUrl(read, STORAGE)).toEqual({
      url: read.url,
      expiresAt: read.expires_at,
      serverTime: read.server_time,
    });
    expect(pickReadUrl({ ...read, url: `${STORAGE}/storage/v1/object/public/x` }, STORAGE)).toBeNull();
    expect(pickReadUrl({ ...read, url: "https://storage.example.invalid/object/sign/x" }, STORAGE)).toBeNull();
    expect(pickReadUrl({ ...read, server_time: undefined }, STORAGE)).toBeNull();
  });
});

describe("the library's address", () => {
  it("carries one state, or every one", () => {
    expect(photoFilterOf({ etat: "to_review" })).toEqual({ state: "to_review" });
    expect(photoFilterOf({ etat: "tous" })).toEqual({ state: null });
    expect(photoFilterOf({ etat: ["to_review", "approved"] })).toEqual({ state: null });
    expect(photoFilterOf({})).toEqual({ state: null });
  });

  it("names its filter and page for Studio, and the contract's for the API", () => {
    expect(libraryHref({ state: null })).toBe("/catalogue/photos");
    expect(libraryHref({ state: "approved" }, "c2")).toBe("/catalogue/photos?etat=approved&curseur=c2");
    expect(libraryQuery({ state: null }, null)).toBe("");
    expect(libraryQuery({ state: "to_review" }, "a/b")).toBe("?state=to_review&cursor=a%2Fb");
  });

  it("a photo's address keeps the place it was opened from, and nothing that isn't one", () => {
    const place = photoPlaceOf({ etat: "to_review", curseur: "c2", variante: "télésahel" });
    expect(place).toEqual({ filter: { state: "to_review" }, cursor: "c2" });
    expect(photoHref("img_a", place)).toBe("/catalogue/photos/img_a?etat=to_review&curseur=c2");
    expect(photoHref("img_a", place, { below: "retirer" })).toBe(
      "/catalogue/photos/img_a/retirer?etat=to_review&curseur=c2",
    );
    expect(photoHref("img_a", place, { words: "télésahel 43" })).toBe(
      "/catalogue/photos/img_a?etat=to_review&curseur=c2&variante=t%C3%A9l%C3%A9sahel+43",
    );
    for (const params of [
      {},
      { etat: "tous", curseur: "" },
      { curseur: ["c2", "c3"] },
      { curseur: "c".repeat(5000) },
    ]) {
      const none = photoPlaceOf(params);
      expect(none).toEqual({ filter: { state: null }, cursor: null });
      expect(photoHref("img_a", none)).toBe("/catalogue/photos/img_a");
    }
  });

  it("takes an image's id only as the contract writes one", () => {
    expect(photoIdOf("img_telesahel_43ts")).toBe("img_telesahel_43ts");
    for (const value of ["", "img x", "../img", "a".repeat(65), 7, null]) expect(photoIdOf(value)).toBeNull();
  });
});

describe("the variant an exact image shows", () => {
  const variant = (id: string, fields: object) => ({
    id,
    kind: "variant",
    state: "published",
    published: { title: "Télésahel 43TS" },
    ...fields,
  });

  it("offers a published or draft variant, never an archived or merged one, nor a family", () => {
    expect(
      foundVariants({
        items: [
          variant("cat_a", { published: { title: "Télésahel 43TS", number: 2 } }),
          variant("cat_b", { state: "draft", published: undefined, draft: { title: "Écranor 43EX2", number: 1 } }),
          variant("cat_f", { published: { title: "Ventilateur sur pied", number: 1, generic: true } }),
          variant("cat_c", { state: "archived" }),
          variant("cat_d", { merged_into: { id: "cat_a" } }),
          { ...variant("cat_e", {}), kind: "family" },
        ],
      }),
    ).toEqual([
      { id: "cat_a", title: "Télésahel 43TS", draft: false },
      { id: "cat_b", title: "Écranor 43EX2", draft: true },
      { id: "cat_f", title: "Ventilateur sur pied", draft: false },
    ]);
  });

  it("reads nothing from an answer it can't read", () => {
    expect(foundVariants({ items: [variant("x y", {})] })).toBeNull();
    expect(foundVariants({ items: [variant("cat_a", { published: { title: "" } })] })).toBeNull();
    expect(foundVariants({})).toBeNull();
  });

  it("says when more variants match than the first page holds", () => {
    expect(moreVariants({ items: [], next_cursor: "c2" })).toBe(true);
    expect(moreVariants({ items: [] })).toBe(false);
    expect(moreVariants({ items: [], next_cursor: "" })).toBe(false);
    expect(moreVariants(null)).toBe(false);
  });

  it("asks for variants by their words, one page at a time", () => {
    expect(variantSearchQuery("télé 43")).toBe("?kind=variant&q=t%C3%A9l%C3%A9+43&limit=20");
    expect(variantWordsOf("  télé \n 43 ")).toBe("télé 43");
    for (const value of ["", "   ", "x".repeat(101), ["a"], undefined]) expect(variantWordsOf(value)).toBeNull();
  });
});

describe("the words", () => {
  it("name every state, refusal, basis and kind", () => {
    expect(PHOTO_STATES.map(stateWords)).toEqual([
      "Envoi en cours",
      "Vérification en cours",
      "À vérifier",
      "Fichier refusé",
      "Approuvée",
      "Refusée",
      "Retirée",
    ]);
    expect(refusalWords("size")).toBe("Le fichier dépasse 10\u00a0Mo.");
    expect(rightsWords("owned")).toBe("Photo prise par Mon Bro");
    expect(rightsWords("permission")).toBe("Autorisation du titulaire");
    expect(kindWords("representative")).toBe("représentative");
  });
});

describe("a card", () => {
  it("shows the 320 px derivative and the entry it's exact for", () => {
    const photo = pickPhoto(approved, STORAGE);
    if (photo === null) throw new Error("unread");
    expect(cardSquare(photo)?.side).toBe(320);
    expect(cardEntry(photo)?.title).toBe("Télésahel 43TS");
  });

  it("shows the largest derivative under 320 px when there's none above, and none without derivatives", () => {
    const small = pickPhoto({ ...approved, sizes: sizes("img_x").filter((size) => size.width === 160) }, STORAGE);
    if (small === null) throw new Error("unread");
    expect(cardSquare(small)?.side).toBe(160);
    const review = pickPhoto(toReview, STORAGE);
    if (review === null) throw new Error("unread");
    expect(cardSquare(review)).toBeNull();
    expect(cardEntry(review)).toBeNull();
  });
});

describe("an approved image chosen to show (cat §4.1, §4.3)", () => {
  const read = (value: unknown): Photo => {
    const photo = pickPhoto(value, STORAGE);
    if (photo === null) throw new Error("unread");
    return photo;
  };
  const ecranor = { id: "cat_ecranor_43ex1", kind: "variant", title: "Écranor 43EX1" };
  const tv43 = { id: "cat_tv_43", kind: "family", title: "Smart TV 43 pouces" };
  const exactTelesahel = read(approved);
  const exactEcranor = read({ ...approved, id: "img_ecranor", exact_for: ecranor, used_by: [ecranor] });
  const representative = read({
    ...approved,
    id: "img_tv_43",
    kind: "representative",
    exact_for: undefined,
    used_by: [tv43],
    sizes: undefined,
  });
  const pending = read(toReview);

  it("is offered with its smallest derivative and alt text, its kind and its entry", () => {
    expect(choiceOf(exactTelesahel)).toEqual({
      id: "img_telesahel_43ts",
      kind: "exact",
      entry: "Télésahel 43TS",
      thumb: { url: `${PUBLIC}/img_telesahel_43ts/1/160.jpg`, alt: "Téléviseur Télésahel 43TS, vu de face" },
    });
    expect(choiceOf(representative)).toEqual({
      id: "img_tv_43",
      kind: "representative",
      entry: "Smart TV 43 pouces",
      thumb: null,
    });
    expect(choiceOf(pending)).toBeNull();
    expect(APPROVED_QUERY).toBe("?state=approved&limit=100");
  });

  it("goes on an entry when it's representative, or exact for that very variant", () => {
    const all = [exactTelesahel, exactEcranor, representative, pending];
    expect(choicesFor("cat_telesahel_43ts", all).map((c) => c.id)).toEqual(["img_telesahel_43ts", "img_tv_43"]);
    expect(choicesFor("cat_tv_43", all).map((c) => c.id)).toEqual(["img_tv_43"]);
  });

  it("gives the version's image its entry and a derivative large enough for its square while it's approved, else none", () => {
    const shown = currentImageOf(exactTelesahel);
    expect(shown.entry).toBe("Télésahel 43TS");
    expect(shown.square?.side).toBe(640);
    expect(shown.square?.alt).toBe(exactTelesahel.alt);
    expect(currentImageOf(read({ ...approved, sizes: [] })).square).toBeNull();
    // Withdrawn since: its entry still named, nothing of the image shown (cat §4.3).
    const withdrawn = currentImageOf({ ...exactTelesahel, state: "revoked" });
    expect(withdrawn).toEqual({ entry: "Télésahel 43TS", square: null });
  });

  it("replaces an image on every entry that shows it, never itself, and nothing when none does", () => {
    const all = [exactTelesahel, exactEcranor, representative, pending];
    const onTelesahel = read({ ...approved, id: "img_old", kind: "representative", exact_for: undefined });
    expect(replacementsFor(onTelesahel, all).map((c) => c.id)).toEqual(["img_telesahel_43ts", "img_tv_43"]);
    // Shown on a family and a variant: an exact image fits neither alone.
    const onTwo = read({ ...approved, id: "img_old", used_by: [telesahel, tv43] });
    expect(replacementsFor(onTwo, all).map((c) => c.id)).toEqual(["img_tv_43"]);
    expect(replacementsFor(exactTelesahel, all).map((c) => c.id)).toEqual(["img_tv_43"]);
    expect(replacementsFor(read({ ...approved, used_by: [] }), all)).toEqual([]);
  });
});

describe("the search over a long list of replacements", () => {
  const choice = (id: string, entry: string | null): PhotoChoice => ({
    id,
    kind: "representative",
    entry,
    thumb: null,
  });
  const all = [
    choice("img_smart_tv_43", "Smart TV 43 pouces"),
    choice("img_refrigerateur_150", "Réfrigérateur 150 litres"),
    choice("img_sans_entree", null),
  ];
  const found = (words: string, chosen: string | null = null) =>
    matchingChoices(all, words, chosen).map((item) => item.id);

  it("finds an image by its id or its product, accents and case aside", () => {
    expect(found("smart_tv")).toEqual(["img_smart_tv_43"]);
    expect(found("REFRIGERATEUR 150")).toEqual(["img_refrigerateur_150"]);
    expect(found("sans entree")).toEqual(["img_sans_entree"]);
    expect(found("ventilateur")).toEqual([]);
  });

  it("shows every image with no words, and always the one chosen", () => {
    expect(found("  ")).toEqual(all.map((item) => item.id));
    expect(found("smart", "img_refrigerateur_150")).toEqual(["img_smart_tv_43", "img_refrigerateur_150"]);
  });
});

describe("the upload's file", () => {
  it("is said wrong before anything is sent", () => {
    expect(fileProblem(null, CONTENT_TYPES)).toBe("none");
    expect(fileProblem({ type: "image/gif", size: 10 }, CONTENT_TYPES)).toBe("type");
    expect(fileProblem({ type: "", size: 10 }, CONTENT_TYPES)).toBe("type");
    expect(fileProblem({ type: "image/png", size: 0 }, CONTENT_TYPES)).toBe("empty");
    expect(fileProblem({ type: "image/webp", size: MAX_BYTES + 1 }, CONTENT_TYPES)).toBe("size");
    expect(fileProblem({ type: "image/jpeg", size: MAX_BYTES }, CONTENT_TYPES)).toBeNull();
  });
});

describe("the decision's body", () => {
  const typed: DecisionTyped = {
    outcome: "approve",
    identity: true,
    kind: "exact",
    variant: "cat_telesahel_43ts",
    rights: "owned",
    source: "  Photographie Mon Bro,\nprise en boutique  ",
    alt: "Téléviseur Télésahel 43TS, vu de face",
    reason: "",
  };

  it("approves with what the image shows, its rights, source and alt text, on one line each", () => {
    expect(decisionBody(typed)).toEqual({
      body: {
        outcome: "approve",
        shows: { kind: "exact", variant_id: "cat_telesahel_43ts" },
        rights_basis: "owned",
        source: "Photographie Mon Bro, prise en boutique",
        alt_text: "Téléviseur Télésahel 43TS, vu de face",
        identity_checked: true,
      },
    });
    expect(decisionBody({ ...typed, kind: "representative", variant: null, reason: " Vue générique. " })).toEqual({
      body: {
        outcome: "approve",
        shows: { kind: "representative" },
        rights_basis: "owned",
        source: "Photographie Mon Bro, prise en boutique",
        alt_text: "Téléviseur Télésahel 43TS, vu de face",
        identity_checked: true,
        reason: "Vue générique.",
      },
    });
  });

  it("names every field an approval lacks, and refuses a text too long rather than cut it", () => {
    expect(
      decisionBody({
        ...typed,
        identity: false,
        kind: null,
        rights: null,
        source: " ",
        alt: "",
        reason: "x".repeat(501),
      }),
    ).toEqual({ missing: ["identity", "kind", "rights", "source", "alt", "reason"] });
    expect(decisionBody({ ...typed, variant: null })).toEqual({ missing: ["variant"] });
    expect(decisionBody({ ...typed, source: "s".repeat(SOURCE_MAX + 1) })).toEqual({ missing: ["source"] });
    expect(decisionBody({ ...typed, alt: "a".repeat(ALT_MAX + 1) })).toEqual({ missing: ["alt"] });
    expect(decisionBody({ ...typed, alt: "a".repeat(ALT_MAX) })).toHaveProperty("body");
  });

  it("refuses with a reason, and needs nothing else", () => {
    expect(decisionBody({ ...typed, outcome: "reject", identity: false, kind: null, reason: " Flou. " })).toEqual({
      body: { outcome: "reject", reason: "Flou." },
    });
    expect(decisionBody({ ...typed, outcome: "reject", reason: "  " })).toEqual({ missing: ["reason"] });
  });

  it("reads the form, a field too long kept so it's refused, a variant only as an id", () => {
    const read = decisionTypedOf({
      outcome: "approve",
      identity: "on",
      kind: "exact",
      variant: "cat_telesahel_43ts",
      rights: "licensed",
      source: "s".repeat(1000),
      alt: "Vue",
      reason: "",
    });
    expect(read).toMatchObject({ outcome: "approve", identity: true, kind: "exact", rights: "licensed" });
    expect(read.source.length).toBe(SOURCE_MAX + 100);
    expect(
      decisionTypedOf({ outcome: "publish", identity: "yes", kind: "both", variant: "../x", rights: "scraped" }),
    ).toEqual({
      outcome: null,
      identity: false,
      kind: null,
      variant: null,
      rights: null,
      source: "",
      alt: "",
      reason: "",
    });
  });
});
