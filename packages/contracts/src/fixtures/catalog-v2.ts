// Catalog v2's examples (Stage 2, slice 2, part 1): Studio's catalog and photo library, the catalog's
// public reads and Mes produits, in the specs' world. The television entries follow cat §8.2's table
// with synthetic brands: a 43-inch with Wi-Fi, a 43-inch whose Wi-Fi isn't stated, and a 32-inch.
// Every image is synthetic and its URL points nowhere (FQ56; T60).
import type { Examples } from "./examples.ts";
import { branches, categories, people, SERVER_TIME } from "./world.ts";

const founder = { user_id: people.founder.id };
const storage = "https://storage.example.invalid/object/public/monbro-public/catalog";
const sizes = (image: string, version: number, type = "jpg") =>
  [160, 320, 640, 1200].map((width) => ({
    width,
    url: `${storage}/${image}/${String(version)}/${String(width)}.${type}`,
  }));

export const televiseurs = { id: "cat_televiseurs", name: "Téléviseurs" };

const ecran = {
  key: "ecran_pouces",
  label: "Écran",
  type: "number",
  required: true,
  comparison: "equal",
  on_card: true,
  unit: "pouces",
};
const wifi = { key: "wifi", label: "Wi-Fi", type: "boolean", required: false, comparison: "equal", on_card: true };
const resolution = {
  key: "resolution",
  label: "Résolution",
  type: "choice",
  required: false,
  comparison: "equal",
  on_card: false,
  choices: [
    { value: "hd", label: "HD" },
    { value: "full_hd", label: "Full HD" },
    { value: "uhd_4k", label: "4K" },
  ],
};
const hdr = { key: "hdr", label: "HDR", type: "boolean", required: false, comparison: "equal", on_card: false };

const schemaV1 = {
  number: 1,
  state: "published",
  attributes: [ecran, wifi, resolution],
  saved_at: "2026-12-01T09:00:00Z",
  saved_by: founder,
  published_at: "2026-12-01T09:05:00Z",
  published_by: founder,
};
const schemaV2Draft = {
  number: 2,
  state: "draft",
  attributes: [ecran, wifi, resolution, hdr],
  saved_at: "2026-12-02T08:30:00Z",
  saved_by: founder,
};

const studioTelevisions = {
  id: televiseurs.id,
  name: televiseurs.name,
  parent_id: categories.electronique.id,
  depth: 2,
  schema: schemaV1,
  entries: 5,
  version: 3,
  updated_at: "2026-12-01T09:05:00Z",
};
const studioElectronique = {
  id: categories.electronique.id,
  name: categories.electronique.name,
  depth: 1,
  entries: 1,
  version: 1,
  updated_at: "2026-11-30T10:00:00Z",
};

const value43 = { type: "number", key: "ecran_pouces", label: "Écran", value: 43, display: "43 pouces", on_card: true };
const value32 = { type: "number", key: "ecran_pouces", label: "Écran", value: 32, display: "32 pouces", on_card: true };
const wifiYes = { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true };
const fullHd = {
  type: "choice",
  key: "resolution",
  label: "Résolution",
  value: "full_hd",
  display: "Full HD",
  on_card: false,
};

/** An exact photograph, its four squares made. */
export const exactImage = (id: string, altText: string) => ({
  id,
  kind: "exact",
  alt_text: altText,
  sizes: sizes(id, 1),
});
const imageEcranor = {
  id: "img_ecranor_43ex1",
  kind: "exact",
  alt_text: "Téléviseur Écranor 43EX1, vu de face",
  sizes: sizes("img_ecranor_43ex1", 1),
};
const imageTv43 = {
  id: "img_tv_43_representative",
  kind: "representative",
  alt_text: "Téléviseur de 43 pouces, vu de face",
  sizes: sizes("img_tv_43_representative", 1),
};

/** Écranor 43EX1's photographs after its main one (ADR-084). */
const imageEcranorBack = exactImage("img_ecranor_43ex1_dos", "Téléviseur Écranor 43EX1, vu de dos");
const imageEcranorRemote = exactImage(
  "img_ecranor_43ex1_telecommande",
  "Téléviseur Écranor 43EX1, avec sa télécommande",
);
const threePhotos = [imageEcranor, imageEcranorBack, imageEcranorRemote];
const imageRef = ({ id, kind }: { id: string; kind: string }) => ({ id, kind });

const familyTv43 = { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" };
const familyTv32 = { id: "prd_smart_tv_32", title: "Smart TV 32 pouces" };

const pack1 = { count: 1 };
const ecranorCard = {
  id: "var_ecranor_43ex1",
  title: "Écranor 43EX1 · 43 pouces",
  brand: "Écranor",
  model: "43EX1",
  generic: false,
  pack: pack1,
  attributes: [value43, wifiYes, fullHd],
  image: imageEcranor,
};
const telesahelCard = {
  id: "var_telesahel_43ts",
  title: "Télésahel 43TS · 43 pouces",
  brand: "Télésahel",
  model: "43TS",
  generic: false,
  pack: pack1,
  attributes: [value43],
};
const telesahel32Card = {
  id: "var_telesahel_32ts",
  title: "Télésahel 32TS · 32 pouces",
  brand: "Télésahel",
  model: "32TS",
  generic: false,
  pack: pack1,
  attributes: [value32],
};

const variantEntry = (card: object, family: object, extra: object = {}) => ({
  ...card,
  kind: "variant",
  status: "published",
  version: 1,
  category_id: televiseurs.id,
  schema_version: 1,
  family,
  conditions: ["new", "used"],
  ...extra,
});
const ecranorEntry = variantEntry(ecranorCard, familyTv43);
const telesahelEntry = variantEntry(telesahelCard, familyTv43);
const familyTv43Entry = {
  id: familyTv43.id,
  title: familyTv43.title,
  kind: "family",
  status: "published",
  version: 2,
  category_id: televiseurs.id,
  schema_version: 1,
  attributes: [value43],
  required_attribute_keys: ["ecran_pouces"],
  image: imageTv43,
};

const version1 = (fields: object) => ({
  number: 1,
  aliases: [],
  schema_version: 1,
  ready_for_review: false,
  saved_at: "2026-12-01T10:00:00Z",
  saved_by: founder,
  published_at: "2026-12-01T10:10:00Z",
  published_by: founder,
  ...fields,
});

const studioEcranor = {
  id: ecranorCard.id,
  kind: "variant",
  state: "published",
  category_id: televiseurs.id,
  family: familyTv43,
  published: version1({
    title: ecranorCard.title,
    brand: "Écranor",
    model: "43EX1",
    pack: pack1,
    generic: false,
    attributes: [value43, wifiYes, fullHd],
    conditions: ["new", "used"],
    aliases: ["télé 43 écranor"],
    image: imageRef(imageEcranor),
    images: [imageRef(imageEcranor)],
  }),
  equivalence_key: "televiseurs|ecranor|43ex1|1",
  registrations: 2,
  version: 4,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:10:00Z",
};
const studioEcranorWithDraft = {
  ...studioEcranor,
  draft: {
    number: 2,
    title: ecranorCard.title,
    brand: "Écranor",
    model: "43EX1",
    pack: pack1,
    generic: false,
    attributes: [value43, wifiYes, fullHd],
    conditions: ["new", "used"],
    aliases: ["télé 43 écranor", "ecranor 43"],
    image: imageRef(imageEcranor),
    images: [imageRef(imageEcranor)],
    schema_version: 1,
    ready_for_review: false,
    saved_at: "2026-12-02T08:20:00Z",
    saved_by: founder,
  },
  version: 5,
  updated_at: "2026-12-02T08:20:00Z",
};

const telesahelPublishedV1 = version1({
  title: telesahelCard.title,
  brand: "Télésahel",
  model: "43TS",
  pack: pack1,
  generic: false,
  attributes: [value43],
  conditions: ["new", "used"],
  placeholder: true,
});
const studioTelesahel = {
  id: telesahelCard.id,
  kind: "variant",
  state: "published",
  category_id: televiseurs.id,
  family: familyTv43,
  published: telesahelPublishedV1,
  equivalence_key: "televiseurs|telesahel|43ts|1",
  registrations: 1,
  version: 2,
  created_at: "2026-12-01T10:20:00Z",
  updated_at: "2026-12-01T10:30:00Z",
};
const telesahelDraftV2 = {
  number: 2,
  title: telesahelCard.title,
  brand: "Télésahel",
  model: "43TS",
  pack: pack1,
  generic: false,
  attributes: [value43, wifiYes],
  conditions: ["new", "used"],
  aliases: [],
  placeholder: true,
  schema_version: 1,
  ready_for_review: true,
  saved_at: "2026-12-02T08:35:00Z",
  saved_by: founder,
};
const studioTelesahelDraft = {
  ...studioTelesahel,
  draft: telesahelDraftV2,
  version: 3,
  updated_at: "2026-12-02T08:35:00Z",
};
const studioTelesahelV2 = {
  ...studioTelesahel,
  published: { ...telesahelDraftV2, published_at: SERVER_TIME, published_by: founder },
  version: 4,
  updated_at: SERVER_TIME,
};

const studioTelesahel32Draft = {
  id: telesahel32Card.id,
  kind: "variant",
  state: "draft",
  category_id: televiseurs.id,
  family: familyTv32,
  draft: {
    number: 1,
    title: telesahel32Card.title,
    brand: "Télésahel",
    model: "32TS",
    pack: pack1,
    generic: false,
    attributes: [value32],
    conditions: ["new"],
    aliases: [],
    schema_version: 1,
    ready_for_review: false,
    saved_at: SERVER_TIME,
    saved_by: founder,
  },
  registrations: 0,
  version: 1,
  created_at: SERVER_TIME,
  updated_at: SERVER_TIME,
};
const studioFamilyTv32Draft = {
  id: familyTv32.id,
  kind: "family",
  state: "draft",
  category_id: televiseurs.id,
  draft: {
    number: 1,
    title: familyTv32.title,
    attributes: [value32],
    required_attribute_keys: ["ecran_pouces"],
    aliases: ["télé 32"],
    schema_version: 1,
    ready_for_review: false,
    saved_at: SERVER_TIME,
    saved_by: founder,
  },
  registrations: 0,
  version: 1,
  created_at: SERVER_TIME,
  updated_at: SERVER_TIME,
};
const studioFamilyTv43 = {
  id: familyTv43.id,
  kind: "family",
  state: "published",
  category_id: televiseurs.id,
  published: {
    number: 2,
    title: familyTv43.title,
    attributes: [value43],
    required_attribute_keys: ["ecran_pouces"],
    aliases: ["télé 43", "tv 43"],
    image: imageRef(imageTv43),
    images: [imageRef(imageTv43)],
    schema_version: 1,
    ready_for_review: false,
    saved_at: "2026-12-01T09:40:00Z",
    saved_by: founder,
    published_at: "2026-12-01T09:45:00Z",
    published_by: founder,
  },
  registrations: 3,
  version: 3,
  created_at: "2026-12-01T09:30:00Z",
  updated_at: "2026-12-01T09:45:00Z",
};

const ref = (entry: { id: string; kind: string }, title: string) => ({ id: entry.id, kind: entry.kind, title });

const shopTypeTv = {
  id: "sht_electronique_tv",
  name: "Électronique et télévision",
  category_ids: [categories.electronique.id, televiseurs.id],
  family_ids: [familyTv43.id],
};
/** Studio's shop type: its families by name, where the public one has their ids. */
const studio = (shopType: typeof shopTypeTv, families: { id: string; title: string }[]) => ({
  id: shopType.id,
  name: shopType.name,
  category_ids: shopType.category_ids,
  families,
});
const studioShopTypeTv = { ...studio(shopTypeTv, [familyTv43]), version: 2, updated_at: "2026-12-01T11:00:00Z" };
const shopTypeAlimentation = {
  id: "sht_alimentation",
  name: "Alimentation générale",
  category_ids: [categories.alimentation.id],
  family_ids: [],
};

const libraryImage = <T extends object>(fields: T) => ({
  content_type: "image/jpeg",
  used_by: [],
  uploaded_by: founder,
  uploaded_at: "2026-12-01T09:50:00Z",
  version: 1,
  ...fields,
});
const ecranorImageRecord = {
  id: imageEcranor.id,
  width: 1600,
  height: 1600,
  checksum: "3f0a9c1e5b7d2f4a6c8e0b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a",
  kind: "exact",
  exact_for: ref(studioEcranor, ecranorCard.title),
  rights_basis: "owned",
  source: "Photographie Mon Bro, prise en boutique le 30 novembre 2026",
  alt_text: imageEcranor.alt_text,
  decided_by: founder,
};
const approvedEcranorImage = libraryImage({
  ...ecranorImageRecord,
  state: "approved",
  sizes: imageEcranor.sizes,
  used_by: [ref(studioEcranor, ecranorCard.title)],
  decided_at: "2026-12-01T10:05:00Z",
  version: 3,
});
const revokedEcranorImage = libraryImage({
  ...ecranorImageRecord,
  state: "revoked",
  reason: "Droits de la photographie à vérifier.",
  decided_at: SERVER_TIME,
  version: 4,
});
const toReviewImage = libraryImage({
  id: "img_telesahel_43ts",
  state: "to_review",
  width: 1400,
  height: 1400,
  checksum: "9b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3f0a9c1e5b7d2f4a6c8e",
  uploaded_at: "2026-12-02T08:10:00Z",
  version: 2,
});

const registration = <T extends object>(fields: T) => ({
  branch: branches.boutiqueAGounghin,
  variant_status: "published",
  condition: "new",
  state: "active",
  availability: "available",
  confirmed_at: "2026-12-01T16:00:00Z",
  version: 1,
  registered_at: "2026-12-01T16:00:00Z",
  updated_at: "2026-12-01T16:00:00Z",
  ...fields,
});
const regEcranorNew = registration({ id: "bpr_boutique_a_ecranor_new", variant: ecranorCard });
const regTelesahelUsed = registration({
  id: "bpr_boutique_a_telesahel_used",
  variant: telesahelCard,
  condition: "used",
  availability: "unknown",
});

/** What rests on the 43-inch Écranor once Le Prix du Jour follows it (Stage 3). */
const ecranorUse = { registrations: 2, prices: 2, price_inquiries: 1, price_alerts: 3 };

export const CATALOG_V2_EXAMPLES: Record<string, Examples> = {
  listStudioCategories: {
    all: {
      summary: "Électronique, and Téléviseurs with its published schema and the draft of its next",
      value: { items: [studioElectronique, { ...studioTelevisions, draft_schema: schemaV2Draft }] },
    },
  },
  createStudioCategory: {
    created: {
      summary: "Réfrigérateurs, under Électroménager, its schema an empty draft",
      value: {
        id: "cat_refrigerateurs",
        name: "Réfrigérateurs",
        parent_id: categories.electromenager.id,
        depth: 2,
        draft_schema: { number: 1, state: "draft", attributes: [], saved_at: SERVER_TIME, saved_by: founder },
        entries: 0,
        version: 1,
        updated_at: SERVER_TIME,
      },
    },
  },
  getStudioCategory: {
    televisions: { summary: "Téléviseurs, its schema version 1 published", value: studioTelevisions },
  },
  saveCategorySchemaDraft: {
    saved: {
      summary: "Version 2's draft adds HDR",
      value: { ...studioTelevisions, draft_schema: schemaV2Draft, version: 4, updated_at: "2026-12-02T08:30:00Z" },
    },
  },
  publishCategorySchema: {
    published: {
      summary: "Version 2 published",
      value: {
        ...studioTelevisions,
        schema: { ...schemaV2Draft, state: "published", published_at: SERVER_TIME, published_by: founder },
        version: 5,
        updated_at: SERVER_TIME,
      },
    },
  },
  listStudioShopTypes: {
    all: {
      summary: "Two shop types",
      value: {
        items: [
          { ...studio(shopTypeAlimentation, []), version: 1, updated_at: "2026-12-01T11:00:00Z" },
          studioShopTypeTv,
        ],
      },
    },
  },
  createShopType: {
    created: {
      summary: "Électronique et télévision",
      value: { ...studioShopTypeTv, version: 1, updated_at: SERVER_TIME },
    },
  },
  updateShopType: {
    updated: {
      summary: "Smart TV 32 pouces added",
      value: { ...studioShopTypeTv, families: [familyTv32, familyTv43], version: 3, updated_at: SERVER_TIME },
    },
  },
  previewShopType: {
    preview: {
      summary: "What a shop choosing Électronique et télévision would browse",
      value: {
        shop_type: studioShopTypeTv,
        categories: [categories.electronique, { ...televiseurs, parent_id: categories.electronique.id }],
        families: 1,
        variants: 2,
        server_time: SERVER_TIME,
      },
    },
  },
  listStudioCatalog: {
    all: {
      summary: "The televisions, drafts included",
      value: { items: [studioEcranor, studioFamilyTv43, studioTelesahel, studioTelesahel32Draft] },
    },
    drafts: { summary: "Drafts only", value: { items: [studioTelesahel32Draft] } },
    nothing: { summary: "No match", value: { items: [] } },
  },
  getStudioCatalogEntry: {
    with_draft: { summary: "Écranor 43EX1, with a draft adding an alias", value: studioEcranorWithDraft },
    family: { summary: "The family Smart TV 43 pouces", value: studioFamilyTv43 },
    indexed: {
      summary: "Écranor 43EX1, its published version indexed for retrieval by meaning (Stage 2A)",
      value: { ...studioEcranorWithDraft, index_status: "current" },
    },
    followed: {
      summary: "Écranor 43EX1, followed in Le Prix du Jour (Stage 3)",
      value: { ...studioEcranor, daily_pack: { followed: true, followed_since: SERVER_TIME, gaps: [] } },
    },
    can_be_followed: {
      summary: "Écranor 43EX1, which can be followed (Stage 3)",
      value: { ...studioEcranor, daily_pack: { followed: false, gaps: [] } },
    },
    cannot_be_followed: {
      summary: "Télésahel 32TS, a draft: not published yet (Stage 3)",
      value: { ...studioTelesahel32Draft, daily_pack: { followed: false, gaps: [{ kind: "unpublished" }] } },
    },
    photos: {
      summary: "Écranor 43EX1, published with three photographs (ADR-084)",
      value: { ...studioEcranor, published: { ...studioEcranor.published, images: threePhotos.map(imageRef) } },
    },
  },
  createCatalogFamily: {
    created: { summary: "Smart TV 32 pouces, a draft", value: studioFamilyTv32Draft },
  },
  createCatalogVariant: {
    created: { summary: "Télésahel 32TS, a draft", value: studioTelesahel32Draft },
  },
  saveCatalogVersion: {
    saved: {
      summary: "Télésahel 43TS's Wi-Fi, once verified, stated in a draft ready for review (cat §8.2)",
      value: studioTelesahelDraft,
    },
    photos: {
      summary: "Écranor 43EX1's three photographs, in a draft (ADR-084)",
      value: {
        ...studioEcranorWithDraft,
        draft: { ...studioEcranorWithDraft.draft, images: threePhotos.map(imageRef) },
      },
    },
  },
  previewCatalogPublish: {
    ready: {
      summary: "Every check passes; the card as buyers will read it",
      value: {
        entry_id: telesahelCard.id,
        draft_number: 2,
        checks: [
          { check: "schema", passed: true },
          { check: "required_attributes", passed: true },
          { check: "image", passed: true },
          { check: "duplicates", passed: true },
          { check: "conditions", passed: true },
          { check: "family", passed: true },
        ],
        publishable: true,
        duplicates: [],
        card: { ...telesahelEntry, attributes: [value43, wifiYes], version: 2 },
        server_time: SERVER_TIME,
      },
    },
    photo_withdrawn: {
      summary: "One of the draft's three photographs withdrawn since: saved again, it keeps the two left (ADR-084)",
      value: {
        entry_id: ecranorCard.id,
        draft_number: 2,
        checks: [
          { check: "schema", passed: true },
          { check: "required_attributes", passed: true },
          { check: "image", passed: false },
          { check: "duplicates", passed: true },
          { check: "conditions", passed: true },
          { check: "family", passed: true },
        ],
        publishable: false,
        duplicates: [],
        card: { ...ecranorEntry, images: [imageEcranor, imageEcranorRemote], version: 2 },
        server_time: SERVER_TIME,
      },
    },
    duplicate: {
      summary: "Its family since published; no image yet, and a probable duplicate by exact attributes to check",
      value: {
        entry_id: telesahel32Card.id,
        draft_number: 1,
        checks: [
          { check: "schema", passed: true },
          { check: "required_attributes", passed: true },
          { check: "image", passed: false },
          { check: "duplicates", passed: false },
          { check: "conditions", passed: true },
          { check: "family", passed: true },
        ],
        publishable: false,
        duplicates: [{ id: "var_smart_tv_32_generique", kind: "variant", title: "Smart TV 32 pouces", nameable: true }],
        card: variantEntry(telesahel32Card, familyTv32, { status: "published", conditions: ["new"] }),
        server_time: SERVER_TIME,
      },
    },
  },
  publishCatalogEntry: {
    published: { summary: "Télésahel 43TS's version 2 published", value: studioTelesahelV2 },
  },
  discardCatalogDraft: {
    discarded: {
      summary: "Écranor 43EX1's draft discarded; its published version unchanged",
      value: { ...studioEcranor, version: 6, updated_at: SERVER_TIME },
    },
    never_published: {
      summary: "Télésahel 32TS, never published, archived as such",
      value: {
        ...studioTelesahel32Draft,
        state: "archived",
        version: 2,
        updated_at: SERVER_TIME,
        archived_at: SERVER_TIME,
      },
    },
  },
  previewCatalogArchive: {
    preview: {
      summary: "Archiving Télésahel 43TS would stop one registration",
      value: {
        preview_id: "prv_archive_telesahel_43ts",
        entry: ref(studioTelesahel, telesahelCard.title),
        affected: { variants: 0, registrations: 1, open_requests: 0, open_offers: 0, reservations: 0, units: 2 },
        expires_at: "2026-12-02T08:55:00Z",
        server_time: SERVER_TIME,
      },
    },
    followed: {
      summary: "Archiving Écranor 43EX1, followed in Le Prix du Jour, would end its prices too (Stage 3)",
      value: {
        preview_id: "prv_archive_ecranor_43ex1",
        entry: ref(studioEcranor, ecranorCard.title),
        affected: {
          variants: 0,
          registrations: 2,
          open_requests: 1,
          open_offers: 1,
          reservations: 1,
          units: 4,
          daily_pack: ecranorUse,
        },
        expires_at: "2026-12-02T08:55:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  archiveCatalogEntry: {
    archived: {
      summary: "Télésahel 43TS archived",
      value: {
        id: "car_telesahel_43ts",
        entry: ref(studioTelesahel, telesahelCard.title),
        reason: "Modèle retiré de la vente par le fabricant.",
        by: founder,
        archived_at: SERVER_TIME,
      },
    },
  },
  followDailyPack: {
    followed: {
      summary: "Écranor 43EX1 followed in Le Prix du Jour",
      value: {
        id: "dpc_ecranor_43ex1_follow",
        entry: ref(studioEcranor, ecranorCard.title),
        followed: true,
        reason: "Vendu dans plusieurs boutiques de Ouagadougou.",
        by: founder,
        changed_at: SERVER_TIME,
      },
    },
  },
  previewDailyPackStop: {
    preview: {
      summary: "Two shops list it, two prices count, one buyer asked and three watch it",
      value: {
        preview_id: "prv_daily_stop_ecranor_43ex1",
        entry: ref(studioEcranor, ecranorCard.title),
        affected: ecranorUse,
        expires_at: "2026-12-02T08:55:00Z",
        server_time: SERVER_TIME,
      },
    },
    registrations_only: {
      summary: "Before the shops' prices exist: the registrations alone",
      value: {
        preview_id: "prv_daily_stop_ecranor_43ex1_registrations",
        entry: ref(studioEcranor, ecranorCard.title),
        affected: { registrations: 2 },
        expires_at: "2026-12-02T08:55:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  stopDailyPack: {
    stopped: {
      summary: "Écranor 43EX1 followed no longer",
      value: {
        id: "dpc_ecranor_43ex1_stop",
        entry: ref(studioEcranor, ecranorCard.title),
        followed: false,
        reason: "Modèle remplacé par le fabricant.",
        by: founder,
        changed_at: SERVER_TIME,
      },
    },
  },
  createStudioCatalogUpload: {
    ticket: {
      summary: "A signed URL for one photograph",
      value: {
        image_id: "img_telesahel_43ts",
        upload: {
          upload_id: "upl_studio_img_telesahel_43ts",
          upload_url: "https://storage.example.invalid/upload/sign/pending/upl_studio_img_telesahel_43ts?token=mock",
          headers: [
            { name: "Content-Type", value: "image/jpeg" },
            { name: "Cache-Control", value: "no-store" },
          ],
          expires_at: "2026-12-02T08:50:00Z",
          server_time: SERVER_TIME,
        },
      },
    },
  },
  listStudioCatalogImages: {
    all: { summary: "One image to review, one approved", value: { items: [toReviewImage, approvedEcranorImage] } },
    to_review: { summary: "To review", value: { items: [toReviewImage] } },
  },
  getStudioCatalogImage: {
    to_review: { summary: "Checked, waiting for review", value: toReviewImage },
    approved: { summary: "Approved, with its rights and derivatives", value: approvedEcranorImage },
  },
  createCatalogImageReadUrl: {
    url: {
      summary: "The original, for ten minutes",
      value: {
        url: "https://storage.example.invalid/object/sign/private/catalog/img_telesahel_43ts?token=mock",
        expires_at: "2026-12-02T08:50:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  decideCatalogImage: {
    approved: {
      summary: "Approved as exact, with its rights",
      value: {
        ...toReviewImage,
        state: "approved",
        kind: "exact",
        exact_for: ref(studioTelesahel, telesahelCard.title),
        rights_basis: "owned",
        source: "Photographie Mon Bro, prise en boutique le 1er décembre 2026",
        alt_text: "Téléviseur Télésahel 43TS, vu de face",
        sizes: sizes("img_telesahel_43ts", 1),
        decided_by: founder,
        decided_at: SERVER_TIME,
        version: 3,
      },
    },
    rejected: {
      summary: "Rejected: a phone number on the box",
      value: {
        ...toReviewImage,
        state: "rejected",
        reason: "Un numéro de téléphone est visible sur le carton.",
        decided_by: founder,
        decided_at: SERVER_TIME,
        version: 3,
      },
    },
  },
  revokeCatalogImage: {
    placeholder: {
      summary: "Revoked; Écranor 43EX1 shows the labelled placeholder",
      value: {
        image: revokedEcranorImage,
        entries: [{ entry: ref(studioEcranor, ecranorCard.title), now_shows: "placeholder" }],
        revoked_at: SERVER_TIME,
        server_time: SERVER_TIME,
      },
    },
    replaced: {
      summary: "Revoked; Écranor 43EX1 shows the representative 43-inch photograph named",
      value: {
        image: revokedEcranorImage,
        entries: [{ entry: ref(studioEcranor, ecranorCard.title), now_shows: "image", image_id: imageTv43.id }],
        revoked_at: SERVER_TIME,
        server_time: SERVER_TIME,
      },
    },
    next_photo: {
      summary: "Revoked; Écranor 43EX1's second photograph is its main one (ADR-084)",
      value: {
        image: revokedEcranorImage,
        entries: [{ entry: ref(studioEcranor, ecranorCard.title), now_shows: "image", image_id: imageEcranorBack.id }],
        revoked_at: SERVER_TIME,
        server_time: SERVER_TIME,
      },
    },
  },
  listShopTypes: {
    all: { summary: "Two shop types", value: { items: [shopTypeAlimentation, shopTypeTv] } },
  },
  searchCatalog: {
    televisions: {
      summary: '"télé 43": the family, then its variants',
      value: { items: [familyTv43Entry, ecranorEntry, telesahelEntry], total: 3 },
    },
    first_page: {
      summary: "The first page of two: 2 of 3 matching entries, read with limit=2",
      value: { items: [familyTv43Entry, ecranorEntry], next_cursor: "cur_mock_catalog_2", total: 3 },
    },
    model: {
      summary: 'A model reference, "43EX1": the exact variant first',
      value: { items: [ecranorEntry], total: 1 },
    },
    nothing: { summary: "No match", value: { items: [], total: 0 } },
  },
  listCatalogBrands: {
    televisions: {
      summary: "The brands of the matching 43-inch televisions",
      value: {
        items: [
          { name: "Écranor", entries: 1 },
          { name: "Télésahel", entries: 1 },
        ],
      },
    },
    none: { summary: "No branded variant matches", value: { items: [] } },
  },
  getCatalogEntry: {
    family: {
      summary: "Smart TV 43 pouces, with its published variants",
      value: { ...familyTv43Entry, images: [imageTv43], variants: [ecranorCard, telesahelCard] },
    },
    variant: { summary: "Écranor 43EX1", value: { ...ecranorEntry, images: [imageEcranor] } },
    archived: { summary: "An archived variant", value: { ...telesahelEntry, status: "archived" } },
    merged: {
      summary: "A duplicate Studio merged into Écranor 43EX1",
      value: {
        ...ecranorEntry,
        images: [imageEcranor],
        id: "var_ecranor_43_ex1_doublon",
        title: "Ecranor 43 EX1",
        status: "archived",
        merged_into: { id: ecranorCard.id, title: ecranorCard.title },
      },
    },
    photos: {
      summary: "Écranor 43EX1, with three photographs (ADR-084)",
      value: { ...ecranorEntry, images: threePhotos },
    },
  },
  getCategorySchema: {
    televisions: {
      summary: "Téléviseurs' attributes",
      value: { category_id: televiseurs.id, version: 1, attributes: [ecran, wifi, resolution] },
    },
  },
  countCatalogRegistrations: {
    counts: {
      summary: "Branches that registered each, in Ben's zones",
      value: {
        items: [
          { entry_id: familyTv43.id, registrations: 3 },
          { entry_id: ecranorCard.id, registrations: 2 },
          { entry_id: telesahelCard.id, registrations: 1 },
        ],
        server_time: SERVER_TIME,
      },
    },
    none: {
      summary: "None in Mes zones and the zones added: nothing would reach a shop",
      value: { items: [{ entry_id: ecranorCard.id, registrations: 0 }], server_time: SERVER_TIME },
    },
  },
  listBranchProducts: {
    all: { summary: "Boutique A · Gounghin's products", value: { items: [regEcranorNew, regTelesahelUsed] } },
    empty: { summary: "Nothing registered yet", value: { items: [] } },
  },
  listStudioBranchProducts: {
    all: {
      summary: "Boutique A · Gounghin's products, as Studio reads them",
      value: { items: [regEcranorNew, regTelesahelUsed] },
    },
    empty: { summary: "Nothing registered yet", value: { items: [] } },
  },
  registerBranchProducts: {
    unknown: {
      summary: "Écranor 43EX1 registered new, its availability left out: unknown",
      value: {
        id: "bpb_boutique_a_0",
        branch: branches.boutiqueAGounghin,
        results: [
          {
            outcome: "registered",
            variant_id: ecranorCard.id,
            condition: "new",
            registration: { ...regEcranorNew, availability: "unknown" },
          },
        ],
        server_time: SERVER_TIME,
      },
    },
    partial: {
      summary: "One registered, one already there, a family refused",
      value: {
        id: "bpb_boutique_a_1",
        branch: branches.boutiqueAGounghin,
        results: [
          { outcome: "registered", variant_id: ecranorCard.id, condition: "new", registration: regEcranorNew },
          {
            outcome: "unchanged",
            variant_id: telesahelCard.id,
            condition: "used",
            registration: regTelesahelUsed,
          },
          { outcome: "rejected", variant_id: familyTv43.id, condition: "new", reason: "family" },
        ],
        server_time: SERVER_TIME,
      },
    },
  },
  updateBranchProducts: {
    changed: {
      summary: "Écranor 43EX1 paused; a stale row refused",
      value: {
        id: "bpb_boutique_a_2",
        branch: branches.boutiqueAGounghin,
        results: [
          {
            outcome: "changed",
            registration_id: regEcranorNew.id,
            registration: { ...regEcranorNew, state: "paused", version: 2, updated_at: SERVER_TIME },
          },
          { outcome: "rejected", registration_id: regTelesahelUsed.id, reason: "version_conflict" },
        ],
        server_time: SERVER_TIME,
      },
    },
    removed: {
      summary: "Télésahel 43TS, used, removed and kept for history",
      value: {
        id: "bpb_boutique_a_3",
        branch: branches.boutiqueAGounghin,
        results: [
          {
            outcome: "changed",
            registration_id: regTelesahelUsed.id,
            registration: { ...regTelesahelUsed, state: "removed", version: 2, updated_at: SERVER_TIME },
          },
        ],
        server_time: SERVER_TIME,
      },
    },
  },
};

// For Trouve-moi ça's examples (fixtures/intents.ts).
export { ecranorCard, familyTv43, imageTv43, regEcranorNew, value43, wifiYes };
// For Stage 2A's examples (fixtures/ai.ts).
export { ecranorEntry, familyTv43Entry, fullHd };
// For submissions v2's examples (fixtures/submissions.ts).
export { telesahelCard, telesahelEntry };
