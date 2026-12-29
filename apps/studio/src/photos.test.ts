// The products' photos on Studio's server (src/photos.ts; cat §4.1, §4.2; ADR-046, ADR-082, ADR-084; T9, T14, T15, T71): each
// field of an image picked and checked against its state; a URL kept only under the project's storage origin and the
// path the contract gives it; the approved photos a product may take; the upload's file hints; and the approval the
// operator's words make.
import { describe, expect, it } from "vitest";

import {
  altsOf,
  ALT_MAX,
  approvalBody,
  APPROVED_QUERY,
  choicesFor,
  CONTENT_TYPES,
  matchingChoices,
  photoIdOf,
  photoIdsOf,
  PHOTOS_MAX,
  photoWordsOf,
  pickPhoto,
  pickPhotoPage,
  placedOf,
  shownPhoto,
  SOURCE_MAX,
  type Photo,
  type PhotoChoice,
  type PhotoWords,
} from "./photos.ts";
import { PUBLIC_PATH, underStorage, UPLOAD_PATH } from "./storage.ts";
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
      [`${STORAGE}/storage/v1/object/public/x`, UPLOAD_PATH],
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

/** `value` read as an image, or the test ends. */
const read = (value: unknown): Photo => {
  const photo = pickPhoto(value, STORAGE);
  if (photo === null) throw new Error("unread");
  return photo;
};

describe("a product's photo as its page shows it (cat §4.2)", () => {
  it("is the 320 px derivative with its description, or the largest there is", () => {
    expect(shownPhoto(read(approved))).toEqual({
      square: {
        url: `${PUBLIC}/img_telesahel_43ts/1/320.jpg`,
        side: 320,
        alt: "Téléviseur Télésahel 43TS, vu de face",
      },
      preparing: false,
    });
    const small = read({ ...approved, sizes: sizes("img_x").filter((size) => size.width === 160) });
    expect(shownPhoto(small).square?.side).toBe(160);
  });

  it("is being made while an approved one has no derivative, and unavailable off the storage origin", () => {
    expect(shownPhoto(read({ ...approved, sizes: undefined }))).toEqual({ square: null, preparing: true });
    const elsewhere = sizes("img_x").map((size) => ({ ...size, url: "https://cdn.example.invalid/x.jpg" }));
    expect(shownPhoto(read({ ...approved, sizes: elsewhere }))).toEqual({ square: null, preparing: false });
  });

  it("shows nothing before an approval, nor once withdrawn", () => {
    expect(shownPhoto(read(toReview))).toEqual({ square: null, preparing: false });
    const withdrawn = read({ ...approved, state: "revoked", used_by: [], reason: "Droits à vérifier." });
    expect(shownPhoto(withdrawn)).toEqual({ square: null, preparing: false });
  });
});

describe("the approved photos a product may choose from (cat §4.1)", () => {
  const ecranor = { id: "cat_ecranor_43ex1", kind: "variant", title: "Écranor 43EX1" };
  const exactEcranor = read({ ...approved, id: "img_ecranor", exact_for: ecranor, used_by: [ecranor] });
  const representative = read({
    ...approved,
    id: "img_tv_43",
    kind: "representative",
    exact_for: undefined,
    alt_text: "Une Smart TV 43 pouces",
    sizes: undefined,
  });
  const all = [read(approved), exactEcranor, representative, read(toReview)];

  it("are the representative ones, and the exact ones of that very variant", () => {
    expect(choicesFor("cat_telesahel_43ts", all).map((c) => c.id)).toEqual(["img_telesahel_43ts", "img_tv_43"]);
    expect(choicesFor("cat_tv_43", all).map((c) => c.id)).toEqual(["img_tv_43"]);
    expect(APPROVED_QUERY).toBe("?state=approved&limit=100");
  });

  it("are shown by their description and smallest derivative, or none", () => {
    expect(choicesFor("cat_telesahel_43ts", all)).toEqual([
      {
        id: "img_telesahel_43ts",
        kind: "exact",
        alt: "Téléviseur Télésahel 43TS, vu de face",
        thumb: `${PUBLIC}/img_telesahel_43ts/1/160.jpg`,
      },
      { id: "img_tv_43", kind: "representative", alt: "Une Smart TV 43 pouces", thumb: null },
    ]);
  });
});

describe("the search over a long list of approved photos", () => {
  const choice = (id: string, alt: string): PhotoChoice => ({ id, kind: "representative", alt, thumb: null });
  const all = [choice("img_1", "Une Smart TV, 43 pouces"), choice("img_2", "Réfrigérateur de 150 litres")];
  const found = (words: string, chosen: string | null = null) =>
    matchingChoices(all, words, chosen).map((item) => item.id);

  it("finds a photo by its description, whatever the accents, case or punctuation", () => {
    expect(found("smart tv 43")).toEqual(["img_1"]);
    expect(found("REFRIGERATEUR")).toEqual(["img_2"]);
    expect(found("ventilateur")).toEqual([]);
  });

  it("shows every photo with no words, and always the one chosen", () => {
    expect(found("  ")).toEqual(["img_1", "img_2"]);
    expect(found("smart", "img_2")).toEqual(["img_1", "img_2"]);
  });
});

describe("a photo's id", () => {
  it("is taken only as the contract writes one", () => {
    expect(photoIdOf("img_telesahel_43ts")).toBe("img_telesahel_43ts");
    for (const value of ["../x", "", "x".repeat(65), ["img_a"], undefined]) expect(photoIdOf(value)).toBeNull();
  });
});

describe("a product's photos as the browser names them (ADR-084)", () => {
  const five = ["img_a", "img_b", "img_c", "img_d", "img_e"];
  const said = { kind: "exact", rights: "owned", source: "", alt: "Vu de face" };

  it("takes five at most, each once, in the order they're given", () => {
    expect(five).toHaveLength(PHOTOS_MAX);
    expect(photoIdsOf(five)).toEqual(five);
    expect(photoIdsOf([])).toEqual([]);
    for (const refused of [[...five, "img_f"], ["img_a", "img_a"], ["img_a", 4], ["img a"], "img_a", null]) {
      expect(photoIdsOf(refused)).toBeNull();
      expect(
        placedOf(Array.isArray(refused) ? refused.map((id: unknown) => ({ id, words: null })) : refused),
      ).toBeNull();
    }
  });

  it("keeps what's said of each new one, and nothing of those already approved", () => {
    expect(
      placedOf([
        { id: "img_a", words: null, more: "x" },
        { id: "img_b", words: { ...said, more: "x" } },
      ]),
    ).toEqual([
      { id: "img_a", words: null },
      { id: "img_b", words: said },
    ]);
    expect(placedOf([null])).toBeNull();
  });
});

describe("each photo's description until another is typed (cat §4.2)", () => {
  const nth = (at: number) =>
    at === 0 ? "Essai P61 · 61\u00a0pouces" : `Essai P61 · 61\u00a0pouces, photo ${String(at + 1)}`;

  it("is the product's name, numbered by its place past the first; the one given stays", () => {
    expect(altsOf([null, "Vu de côté", null], nth)).toEqual([nth(0), "Vu de côté", nth(2)]);
    expect(altsOf([null, null], () => "")).toEqual(["", ""]);
  });

  it("is never one another photo has, whatever its place, nor as the service keeps it, with plain spaces", () => {
    // The third put first, two are added.
    const kept = ["Essai P61 · 61 pouces, photo 3", "Essai P61 · 61 pouces"];
    expect(altsOf([...kept, null, null], nth)).toEqual([...kept, nth(3), nth(4)]);
    expect(altsOf([null, "Essai P61 · 61 pouces"], nth)).toEqual([nth(1), "Essai P61 · 61 pouces"]);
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

describe("the approval the operator's words make (T71)", () => {
  const words: PhotoWords = {
    kind: "exact",
    rights: "licensed",
    source: "  Photo de la marque,\ncatalogue 2026  ",
    alt: "Téléviseur Télésahel 43TS, vu de face",
  };

  it("says what the photo shows, its rights, source and description, on one line each", () => {
    expect(approvalBody(words, "cat_telesahel_43ts")).toEqual({
      body: {
        outcome: "approve",
        shows: { kind: "exact", variant_id: "cat_telesahel_43ts" },
        rights_basis: "licensed",
        source: "Photo de la marque, catalogue 2026",
        alt_text: "Téléviseur Télésahel 43TS, vu de face",
        identity_checked: true,
      },
    });
    expect(approvalBody({ ...words, kind: "representative" }, "cat_tv_43")).toMatchObject({
      body: { shows: { kind: "representative" } },
    });
  });

  it("names Mon Bro as the source of a photo it made, whatever was typed before", () => {
    expect(approvalBody({ ...words, rights: "owned", source: "" }, "cat_x")).toMatchObject({
      body: { rights_basis: "owned", source: "Mon Bro" },
    });
    expect(approvalBody({ ...words, rights: "owned", source: "Une agence" }, "cat_x")).toMatchObject({
      body: { source: "Mon Bro" },
    });
  });

  it("names every field that lacks something, and refuses a text too long rather than cut it", () => {
    expect(approvalBody(null, "cat_x")).toEqual({ missing: ["kind", "rights", "alt"] });
    expect(approvalBody({ ...words, source: " " }, "cat_x")).toEqual({ missing: ["source"] });
    expect(approvalBody({ ...words, source: "s".repeat(SOURCE_MAX + 1) }, "cat_x")).toEqual({ missing: ["source"] });
    expect(approvalBody({ ...words, alt: "a".repeat(ALT_MAX + 1) }, "cat_x")).toEqual({ missing: ["alt"] });
    expect(approvalBody({ ...words, alt: "a".repeat(ALT_MAX) }, "cat_x")).toHaveProperty("body");
  });

  it("reads what the browser sent, a text too long kept so it's refused, and nothing the page wouldn't send", () => {
    const sent = photoWordsOf({ kind: "exact", rights: "licensed", source: "s".repeat(1000), alt: "Vue" });
    expect(sent).toMatchObject({ kind: "exact", rights: "licensed", alt: "Vue" });
    expect(sent.source.length).toBe(SOURCE_MAX + 100);
    const nothing = { kind: null, rights: null, source: "", alt: "" };
    expect(photoWordsOf({ kind: "both", rights: "scraped", source: 3 })).toEqual(nothing);
    expect(photoWordsOf("x")).toEqual(nothing);
  });
});
