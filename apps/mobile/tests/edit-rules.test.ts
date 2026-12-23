// "Modifier ma recherche"'s rules alone (src/requests/edit.ts; docs/plans/stage-2-app-requests.md,
// part 4f):
// - a published request reads back into B06's fields: the buyer's explicit answers (a number as
//   French writes it, "Obligatoire" on a family only), the family's own values left to the product;
// - only what changed goes, compared with the form as it opened: nothing for nothing, the
//   requirements whole when one changed, the product's version only when the catalog moved and the
//   requirements go, the budget only when changed (T8), the photo by its new upload or an empty list;
// - material or not as spec §4 and the contract say (T26); a lower budget said;
// - a requirement the catalog no longer allows is listed as dropped, never left out unsaid;
// - a request read again holds an edit only when every field sent is there, a photo checked against
//   the one the edit opened on.
import type { IntentBody } from "../src/api/shapes.ts";
import { changeOf, droppedOf, holds, isEmpty, isMaterial, lowersBudget, termsOfIntent } from "../src/requests/edit.ts";
import { openOf, requirementsOf, type ComposeProduct, type SchemaAttribute } from "../src/requests/terms.ts";

const screen43 = { type: "number" as const, key: "ecran_pouces", label: "Écran", display: "43 pouces", value: 43 };
const smart = { type: "boolean" as const, key: "smart_tv", label: "Smart TV", display: "Oui", value: true };
const family: ComposeProduct = {
  kind: "family",
  id: "fam_tv",
  title: "Téléviseur 43 pouces",
  version: 3,
  categoryId: "cat_tv",
  stated: [screen43, smart],
  required: ["ecran_pouces", "smart_tv"],
  conditions: ["new", "used"],
};
const model: ComposeProduct = { ...family, kind: "variant", id: "var_tv", brand: "Hisense", required: [] };
const schema: SchemaAttribute[] = [
  { type: "number", key: "ecran_pouces", label: "Écran", unit: "pouces", comparison: "equal" },
  { type: "boolean", key: "smart_tv", label: "Smart TV" },
  {
    type: "choice",
    key: "resolution",
    label: "Résolution",
    choices: [
      { value: "full_hd", label: "Full HD" },
      { value: "uhd_4k", label: "4K" },
    ],
  },
  { type: "number", key: "poids", label: "Poids", unit: "kg", comparison: "at_most" },
];

const intent = (more: Partial<IntentBody> = {}): IntentBody => ({
  id: "int_1",
  reference: "RCH7-K4TX",
  state: "active",
  revision: 1,
  product: { kind: "family", entry_id: "fam_tv", version: 3, title: "Téléviseur 43 pouces", archived: false },
  requirements: [
    {
      type: "number",
      key: "ecran_pouces",
      label: "Écran",
      display: "43 pouces",
      value: 43,
      importance: "required",
      source: "default",
      comparison: "equal",
    },
    {
      type: "choice",
      key: "resolution",
      label: "Résolution",
      display: "4K",
      value: "uhd_4k",
      importance: "required",
      source: "explicit",
    },
    {
      type: "number",
      key: "poids",
      label: "Poids",
      display: "7,5 kg",
      value: 7.5,
      importance: "preferred",
      source: "explicit",
      comparison: "at_most",
    },
  ],
  condition: "new",
  quantity: 2,
  max_total_xof: 300_000,
  zones: [],
  description: "Pour le salon.",
  accepts_alternatives: true,
  warranty: "preferred",
  photos: [{ id: "pho_1", url: "https://example.test/p", url_expires_at: "2026-12-08T09:00:00.000Z" }],
  eligible_branches: 3,
  offers_received: 2,
  version: 4,
  expires_at: "2026-12-15T08:00:00.000Z",
  created_at: "2026-12-08T08:00:00.000Z",
  updated_at: "2026-12-08T08:00:00.000Z",
  server_time: "2026-12-09T08:00:00.000Z",
  ...more,
});

const open = openOf(family, schema);

test("a published request reads back into B06's fields", () => {
  const terms = termsOfIntent(intent(), family, open);
  expect(terms.answers).toEqual({
    resolution: { value: "uhd_4k", required: true },
    poids: { value: "7,5", required: false },
  });
  expect(terms).toMatchObject({
    entryId: "fam_tv",
    condition: "new",
    quantity: "2",
    budget: "300000",
    budgetFor: "2",
    description: "Pour le salon.",
    alternatives: true,
    warranty: "preferred",
    photoId: "pho_1",
  });
  // A model's answers are never "Obligatoire" (cat §8.1).
  const forModel = termsOfIntent(intent(), model, openOf(model, schema));
  expect(forModel.answers.resolution).toEqual({ value: "uhd_4k", required: false });
});

test("nothing changed is nothing; only what changed goes", () => {
  const base = termsOfIntent(intent(), family, open);
  expect(isEmpty(changeOf(family, schema, base, base, 3))).toBe(true);
  expect(changeOf(family, schema, base, { ...base, budget: "250000" }, 3)).toEqual({ max_total_xof: 250_000 });
  expect(changeOf(family, schema, base, { ...base, description: "  Pour le salon.  " }, 3)).toEqual({});
  expect(changeOf(family, schema, base, { ...base, quantity: "3", condition: "used" }, 3)).toEqual({
    quantity: 3,
    condition: "used",
  });
  expect(changeOf(family, schema, base, { ...base, photoId: null }, 3)).toEqual({ photo_upload_ids: [] });
  expect(changeOf(family, schema, base, { ...base, photoId: "upl_9" }, 3)).toEqual({ photo_upload_ids: ["upl_9"] });
});

test("a request without a description of its own: its product's title opens as an empty field, and stands for none (FQ106)", () => {
  const plain = termsOfIntent(intent({ description: intent().product.title }), family, open);
  expect(plain.description).toBe("");
  expect(changeOf(family, schema, plain, plain, 3)).toEqual({});
  expect(changeOf(family, schema, plain, { ...plain, description: "Pour le salon." }, 3)).toEqual({
    description: "Pour le salon.",
  });
  // Words taken off: the title again; and a new product's title goes with it.
  const words = { ...plain, description: "Pour le salon." };
  expect(changeOf(family, schema, words, { ...words, description: " " }, 3)).toEqual({ description: family.title });
  expect(changeOf(model, schema, plain, plain, 3, true).description).toBe(model.title);
  expect(changeOf(model, schema, words, words, 3, true)).not.toHaveProperty("description");
  // A requirement changed on a product the catalog moved on since: its title of now goes with it.
  const other = { answers: { ...plain.answers, resolution: { value: "full_hd", required: true } } };
  expect(changeOf(family, schema, plain, { ...plain, ...other }, 2)).toMatchObject({
    product: { version: 3 },
    description: family.title,
  });
  expect(changeOf(family, schema, plain, { ...plain, ...other }, 3)).not.toHaveProperty("description");
});

test("the requirements go whole when one changed, with the product's version only when the catalog moved", () => {
  const base = termsOfIntent(intent(), family, open);
  const answers = { ...base.answers, resolution: { value: "full_hd", required: true } };
  const change = changeOf(family, schema, base, { ...base, answers }, 3);
  expect(change.product).toBeUndefined();
  expect(change.requirements).toEqual([
    { type: "number", key: "ecran_pouces", importance: "required", source: "default", value: 43 },
    { type: "boolean", key: "smart_tv", importance: "required", source: "default", value: true },
    { type: "choice", key: "resolution", importance: "required", source: "explicit", value: "full_hd" },
    { type: "number", key: "poids", importance: "preferred", source: "explicit", value: 7.5 },
  ]);
  // The request names version 2; the catalog is at 3 now.
  expect(changeOf(family, schema, base, { ...base, answers }, 2).product).toEqual({ entry_id: "fam_tv", version: 3 });
  // A catalog that moved changes nothing by itself.
  expect(changeOf(family, schema, base, { ...base, budget: "1" }, 2)).toEqual({ max_total_xof: 1 });
});

test("a confirmed answer reads back as the buyer's; one the catalog no longer allows is listed as dropped", () => {
  const published = intent();
  const extra = {
    type: "choice" as const,
    key: "hdr",
    label: "HDR",
    display: "Oui",
    value: "oui",
    importance: "preferred" as const,
    source: "confirmed" as const,
  };
  const confirmed = intent({
    requirements: [
      ...published.requirements.map((one) => (one.key === "poids" ? { ...one, source: "confirmed" as const } : one)),
      extra,
    ],
  });
  const base = termsOfIntent(confirmed, family, open);
  expect(base.answers.poids).toEqual({ value: "7,5", required: false });
  const kept = requirementsOf(family, schema, base);
  // The form never held "hdr": an edit of the requirements drops it, and says so.
  const answers = { ...base.answers, resolution: { value: "full_hd", required: true } };
  const change = changeOf(family, schema, base, { ...base, answers }, 3);
  expect(droppedOf(confirmed, kept, change.requirements).map((one) => one.key)).toEqual(["hdr"]);
  // An edit that leaves the requirements alone drops nothing.
  expect(droppedOf(confirmed, kept, undefined)).toEqual([]);
  // One the buyer cleared isn't "dropped": the review shows it as their change.
  const cleared = changeOf(family, schema, base, { ...base, answers: { resolution: answers.resolution } }, 3);
  expect(droppedOf(confirmed, kept, cleared.requirements).map((one) => one.key)).toEqual(["hdr"]);
});

test("material as spec §4 says; a lower budget said", () => {
  expect(isMaterial({ quantity: 2 })).toBe(true);
  expect(isMaterial({ condition: "used" })).toBe(true);
  expect(isMaterial({ warranty: "required" })).toBe(true);
  expect(isMaterial({ accepts_alternatives: false })).toBe(true);
  expect(isMaterial({ requirements: [] })).toBe(true);
  expect(isMaterial({ max_total_xof: 1, description: "x", photo_upload_ids: [] })).toBe(false);
  const base = termsOfIntent(intent(), family, open);
  expect(lowersBudget({ max_total_xof: 250_000 }, base)).toBe(true);
  expect(lowersBudget({ max_total_xof: 350_000 }, base)).toBe(false);
  expect(lowersBudget({ quantity: 3 }, base)).toBe(false);
});

test("a request read again holds an edit only with every field sent", () => {
  const opened = intent();
  const read = intent({ quantity: 3, max_total_xof: 250_000 });
  expect(holds(read, { quantity: 3, max_total_xof: 250_000 }, opened)).toBe(true);
  expect(holds(read, { quantity: 3, description: "Autre." }, opened)).toBe(false);
  // A photo replaced: held only once the request's photo isn't the one the edit opened on.
  expect(holds(read, { photo_upload_ids: ["upl_9"] }, opened)).toBe(false);
  const replaced = intent({
    photos: [{ id: "pho_2", url: "https://example.test/p2", url_expires_at: "2026-12-08T09:00:00.000Z" }],
  });
  expect(holds(replaced, { photo_upload_ids: ["upl_9"] }, opened)).toBe(true);
  // Removed: held once none is left; added to a request that had none: once one is there.
  expect(holds(read, { photo_upload_ids: [] }, opened)).toBe(false);
  expect(holds(intent({ photos: [] }), { photo_upload_ids: [] }, opened)).toBe(true);
  expect(holds(intent({ photos: [] }), { photo_upload_ids: ["upl_9"] }, intent({ photos: [] }))).toBe(false);
  expect(holds(read, { photo_upload_ids: ["upl_9"] }, intent({ photos: [] }))).toBe(true);
  // Requirements by their fields, in any order, whatever the label and display read back.
  expect(
    holds(
      read,
      {
        requirements: [
          { type: "number", key: "poids", importance: "preferred", source: "explicit", value: 7.5 },
          { type: "choice", key: "resolution", importance: "required", source: "explicit", value: "uhd_4k" },
          { type: "number", key: "ecran_pouces", importance: "required", source: "default", value: 43 },
        ],
      },
      opened,
    ),
  ).toBe(true);
  expect(
    holds(
      read,
      {
        requirements: [
          { type: "choice", key: "resolution", importance: "required", source: "explicit", value: "uhd_4k" },
        ],
      },
      opened,
    ),
  ).toBe(false);
});

test("a new product (part 4g): its entry and version always, the requirements whole, the old family's values unsaid", () => {
  const opened = intent();
  const base = { ...termsOfIntent(opened, model, open), condition: opened.condition };
  // Nothing else changed: the product and the requirements still go.
  const change = changeOf(model, schema, base, base, 3, true);
  expect(change.product).toEqual({ entry_id: "var_tv", version: 3 });
  expect(change.requirements?.map((one) => one.key)).toEqual(["resolution", "poids"]);
  expect(Object.keys(change).sort()).toEqual(["product", "requirements"]);
  // The family's screen size was its own (`default`): not the buyer's, so not listed as dropped.
  const kept = requirementsOf(model, schema, base);
  expect(droppedOf(opened, kept, change.requirements, true)).toEqual([]);
  expect(droppedOf(opened, kept, change.requirements).map((one) => one.key)).toEqual(["ecran_pouces"]);
  // Read again, a request holds a new product only by its entry as well as its version.
  const moved = intent({ product: { ...opened.product, kind: "variant", entry_id: "var_tv", version: 3 } });
  expect(holds(moved, { product: { entry_id: "var_tv", version: 3 } }, opened)).toBe(true);
  expect(holds(opened, { product: { entry_id: "var_tv", version: 3 } }, opened)).toBe(false);
});
