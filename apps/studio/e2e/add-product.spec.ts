// S02's « Ajouter un produit » against the contract's mock (ADR-083; cat §2.1, §2.2, §3.2, §4.1; studio §6.3; FQ53; T7,
// T13, T14, T15, T54, T64, T71): one page, from the category to the photo, and one press that creates the product,
// puts its photo on it and publishes it, or keeps it for later; a general product created with it, which shows the same
// file; what the form lacks, said before anything is sent; a press that stopped or got no answer, taken up where it
// stopped under the same keys; and who may. The parts that are rules are src/new-product.test.ts's and
// src/add-steps.test.ts's. A shop's proposal opens the same page: proposal-editor.spec.ts.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  dropAnswers,
  mock,
  plant,
  resetSeen,
  scripted,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";
import { pictures, plainPhoto } from "./storage.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const PAGE = "/catalogue/produits/nouveau";
const IN_TV = `${PAGE}?categorie=cat_televiseurs`;
const IN_TV43 = `${IN_TV}&famille=prd_smart_tv_43`;
const VARIANTS = "/v1/studio/catalog-variants";
const FAMILIES = "/v1/studio/catalog-families";

const LISTED = { listStudioCatalog: "example=web-tv-families" } as const;
/** The answers of a press that adds Télésahel 43TS to Smart TV 43 pouces, from its photo's ticket to its page. */
const ADDED = {
  ...LISTED,
  createStudioCatalogUpload: "example=web-photo-ticket",
  getStudioCatalogImage: "example=web-photo-added",
  createCatalogVariant: "example=web-variant-for-proposal",
  decideCatalogImage: "example=web-photo-approve",
  getStudioCatalogEntry: "example=web-entry-added",
  saveCatalogVersion: "example=web-added-saved",
  publishCatalogEntry: "example=web-telesahel-photo-published",
} as const;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const form = (page: Page) => page.locator("form.add-product");
const text = (page: Page, name: string) => form(page).getByRole("textbox", { name, exact: true });
const select = (page: Page, name: string) => form(page).getByRole("combobox", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const publish = (page: Page) => button(page, "Publier ce produit");
const keep = (page: Page) => button(page, "Garder pour plus tard");
const retry = (page: Page) => button(page, "Réessayer");
const more = (page: Page) => form(page).locator("summary").filter({ hasText: "Autres précisions" });
const picker = (page: Page) => page.locator("#field-file");
const sent = async (path: string, method = "POST") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
/** Every change the API got, in order. */
const commands = async () =>
  (await seenByApi()).filter((r) => r.method !== "GET").map((r) => `${r.method} ${r.path.replace("/v1/studio", "")}`);

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>> = LISTED,
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
  await page.goto(path);
  await expect(title(page)).toHaveText("Ajouter un produit");
  await scripted(page, "form.add-product");
}

/** Who the product is, as typed for the Télésahel 43TS. */
async function named(page: Page, model = "43TS"): Promise<void> {
  await text(page, "Marque").fill("Télésahel");
  await text(page, "Référence fabricant").fill(model);
}

/** Its photo chosen, and all said of it. */
async function pictured(page: Page): Promise<void> {
  await picker(page).setInputFiles(await plainPhoto(page));
  await page.getByRole("radio", { name: "Exactement ce produit", exact: true }).check();
  await select(page, "Pourquoi Mon Bro peut la montrer").selectOption({ label: "Mon Bro l’a prise" });
}

/** The photos chosen, in order. */
const photos = (page: Page) =>
  page.getByRole("list", { name: "Photos du produit, dans l’ordre" }).getByRole("listitem");

/** The press went all the way: the product's page, which says how it ended. */
async function onItsPage(page: Page, path: string, words: string): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`^${BASE}${path}(?:\\?|$)`, "u"), { timeout: 20_000 });
  await expect(page.getByRole("status", { name: words })).toBeVisible();
}

test("S02 / Ajouter un produit: from the category to the photo on one page, then one press creates it, puts its photo on it and publishes it", async ({
  page,
  context,
}) => {
  await pictures(page);
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, LISTED);
  await page.goto("/catalogue/produits?q=tv");
  await page.getByRole("link", { name: "Ajouter un produit" }).click();
  await expect(title(page)).toHaveText("Ajouter un produit");
  await standsIn(page, "Catalogue", { back: "Produits" });
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue/produits");
  await scripted(page, "form.add-product");
  // Only what comes first is asked first.
  await expect(select(page, "Catégorie").getByRole("option")).toHaveText([
    "Choisir…",
    "Électronique",
    "\u2003Téléviseurs",
  ]);
  await expect(form(page).locator("input, select")).toHaveCount(1);
  await expect(publish(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-nouveau-produit", ["1280", "390"]);

  await resetSeen();
  await select(page, "Catégorie").selectOption("cat_televiseurs");
  await expect(page).toHaveURL(`${BASE}${IN_TV}`);
  await expect(select(page, "Produit général").getByRole("option")).toHaveText([
    "Choisir…",
    "Smart TV 43 pouces",
    "Smart TV 32 pouces (brouillon)",
    "Un autre, à créer…",
  ]);
  expect((await sent("/v1/studio/catalog-entries", "GET")).map((r) => r.path)).toEqual([
    "/v1/studio/catalog-entries?kind=family&category_id=cat_televiseurs&limit=100",
  ]);
  await expect(publish(page)).toHaveCount(0);
  await select(page, "Produit général").selectOption("prd_smart_tv_43");
  // What the general product says of all its products is read, and asked no more.
  await expect(form(page)).toContainText(/Tous ses produits\s: Écran\s43\spouces\./u);
  await expect(form(page).getByRole("textbox", { name: "Écran" })).toHaveCount(0);
  await expect(more(page)).toBeVisible();
  await expect(text(page, "Code-barres vérifié")).toBeHidden();

  // Its name is written from what's typed.
  await named(page);
  await expect(text(page, "Nom affiché")).toHaveValue("Smart TV 43 pouces · Télésahel 43TS");
  await more(page).click();
  await select(page, "Wi-Fi").selectOption("true");
  await pictured(page);
  await expect(text(page, "Description · photo 1")).toHaveValue(/^Smart TV 43 pouces · Télésahel 43TS/u);
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-rempli");

  await mock(context, ADDED);
  await resetSeen();
  // Enter in a field isn't that press: once published, not all of it can be changed.
  await text(page, "Nom affiché").press("Enter");
  await page.getByRole("radio", { name: "À l’unité", exact: true }).press("Enter");
  await expect(publish(page)).toBeEnabled();
  expect(await commands()).toEqual([]);
  await publish(page).click();
  await onItsPage(page, "/catalogue/produits/var_telesahel_43ts", "Produit publié");
  // Said once: the address loses it.
  await expect(page).toHaveURL(`${BASE}/catalogue/produits/var_telesahel_43ts`);
  expect(await commands()).toEqual([
    "POST /catalog-images",
    "POST /catalog-variants",
    "POST /catalog-images/img_web_new/decisions",
    "PUT /catalog-entries/var_telesahel_43ts/draft",
    "POST /catalog-entries/var_telesahel_43ts/publications",
  ]);
  const [created] = await sent(VARIANTS);
  expect(created?.idempotencyKey).toMatch(UUID);
  expect(created?.body).toEqual({
    family_id: "prd_smart_tv_43",
    title: "Smart TV 43 pouces · Télésahel 43TS",
    brand: "Télésahel",
    model: "43TS",
    generic: false,
    pack: { count: 1 },
    attributes: [
      { type: "number", key: "ecran_pouces", value: 43 },
      { type: "boolean", key: "wifi", value: true },
    ],
    conditions: ["new"],
  });
  await accessible(page);
  await shoot(page, "S02-produit-ajoute", ["1280", "390"]);
});

test("a general product is created with its first product, says what the category requires of both, shows the same file, and is published first (cat §2.1, §4.1)", async ({
  page,
  context,
}) => {
  const requested = await pictures(page);
  await open(page, context, IN_TV);
  await select(page, "Produit général").selectOption({ label: "Un autre, à créer…" });
  await named(page, "32TS");
  await text(page, "Écran").fill("32");
  const family = text(page, "Nom du nouveau produit général");
  await expect(family).toHaveAccessibleDescription(/Sans marque\. Tous ses produits auront\s: Écran\s32\spouces\./u);
  // One that's in the list is chosen there, never made twice.
  await family.fill("smart tv 43 pouces");
  await pictured(page);
  await publish(page).click();
  await expect(family).toHaveAccessibleDescription(
    /Il existe déjà\s: «\sSmart TV 43 pouces\s»\. Choisissez-le dans la liste\./u,
  );
  await expect(family).toBeFocused();
  expect(await commands()).toEqual([]);

  await family.fill("Téléviseur 32 pouces");
  await expect(form(page)).toContainText(/Son produit général «\sTéléviseur 32 pouces\s» est publié avec lui/u);
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-general");
  await mock(context, {
    ...ADDED,
    createStudioCatalogUpload: "example=web-photo-ticket-twice",
    getStudioCatalogImage: "example=web-photos-sent-checked",
    createCatalogVariant: "code=201",
    getStudioCatalogEntry: "example=web-entry-added-both",
    saveCatalogVersion: "example=web-added-both-saved",
    previewCatalogPublish: "example=web-preview-with-general",
  });
  await resetSeen();
  await publish(page).click();
  await onItsPage(page, "/catalogue/produits/var_telesahel_32ts", "Produit publié");
  expect(await commands()).toEqual([
    "POST /catalog-images",
    "POST /catalog-images",
    "POST /catalog-families",
    "POST /catalog-variants",
    "POST /catalog-images/img_web_copy/decisions",
    "POST /catalog-images/img_web_new/decisions",
    "PUT /catalog-entries/prd_smart_tv_32/draft",
    "PUT /catalog-entries/var_telesahel_32ts/draft",
    "POST /catalog-entries/prd_smart_tv_32/publications",
    "POST /catalog-entries/var_telesahel_32ts/publications",
  ]);
  expect(requested.filter((one) => one.method === "PUT")).toHaveLength(2);
  const [general, product] = [(await sent(FAMILIES))[0], (await sent(VARIANTS))[0]];
  expect(general?.body).toEqual({
    category_id: "cat_televiseurs",
    title: "Téléviseur 32 pouces",
    attributes: [{ type: "number", key: "ecran_pouces", value: 32 }],
  });
  expect(product?.body).toMatchObject({ family_id: "prd_smart_tv_32", title: "Téléviseur 32 pouces · Télésahel 32TS" });
  expect(general?.idempotencyKey).toMatch(UUID);
  expect(product?.idempotencyKey).toMatch(UUID);
  expect(product?.idempotencyKey).not.toBe(general?.idempotencyKey);
  // Each photo says what it shows where it's shown.
  const decided = (id: string) => sent(`/v1/studio/catalog-images/${id}/decisions`);
  expect((await decided("img_web_copy"))[0]?.body).toMatchObject({
    shows: { kind: "representative" },
    alt_text: "Téléviseur 32 pouces",
  });
  expect((await decided("img_web_new"))[0]?.body).toMatchObject({
    shows: { kind: "exact", variant_id: "var_telesahel_32ts" },
  });
});

test("several photos at once: all go on the product in their order, and its new general product shows the main one (ADR-084; T71)", async ({
  page,
  context,
}) => {
  const requested = await pictures(page);
  await open(page, context, IN_TV);
  await select(page, "Produit général").selectOption({ label: "Un autre, à créer…" });
  await named(page, "32TS");
  await text(page, "Écran").fill("32");
  await text(page, "Nom du nouveau produit général").fill("Téléviseur 32 pouces");
  await picker(page).setInputFiles([
    await plainPhoto(page, { name: "a.jpg" }),
    await plainPhoto(page, { name: "b.jpg" }),
  ]);
  await expect(photos(page)).toHaveCount(2);
  await expect(photos(page).first()).toContainText("Photo principale");
  await page.getByRole("radio", { name: "Exactement ce produit", exact: true }).check();
  await select(page, "Pourquoi Mon Bro peut les montrer").selectOption({ label: "Mon Bro les a prises" });
  await expect(text(page, "Description · photo 2")).toHaveValue(/, photo 2$/u);
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-photos");
  await mock(context, {
    ...ADDED,
    createStudioCatalogUpload: "example=web-photo-ticket-three",
    getStudioCatalogImage: "example=web-photos-sent-checked",
    createCatalogVariant: "code=201",
    getStudioCatalogEntry: "example=web-entry-added-both",
    saveCatalogVersion: "example=web-added-both-saved",
    previewCatalogPublish: "example=web-preview-with-general",
  });
  await resetSeen();
  await publish(page).click();
  await onItsPage(page, "/catalogue/produits/var_telesahel_32ts", "Produit publié");
  // Three files: the two, and the main one again for the general product.
  expect(requested.filter((one) => one.method === "PUT")).toHaveLength(3);
  const saved = async (id: string) => (await sent(`/v1/studio/catalog-entries/${id}/draft`, "PUT")).map((r) => r.body);
  expect(await saved("prd_smart_tv_32")).toEqual([{ image_ids: ["img_web_copy"] }]);
  expect(await saved("var_telesahel_32ts")).toEqual([{ image_ids: ["img_web_new", "img_web_second"] }]);
  const decided = async (id: string) => (await sent(`/v1/studio/catalog-images/${id}/decisions`))[0]?.body;
  expect(await decided("img_web_copy")).toMatchObject({ shows: { kind: "representative" } });
  for (const id of ["img_web_new", "img_web_second"]) {
    expect(await decided(id)).toMatchObject({ shows: { kind: "exact", variant_id: "var_telesahel_32ts" } });
  }
});

test("what the form lacks is said at each field and nothing is sent; without a brand it takes its general product's name; without a photo it can be kept", async ({
  page,
  context,
}) => {
  await open(page, context, IN_TV);
  await select(page, "Produit général").selectOption({ label: "Un autre, à créer…" });
  await publish(page).click();
  await expect(text(page, "Nom du nouveau produit général")).toBeFocused();
  for (const name of ["Nom du nouveau produit général", "Marque", "Écran"]) {
    await expect(text(page, name)).toHaveAccessibleDescription(/À renseigner\./u);
  }
  // Its reference is only for goods that have one (FQ158).
  await expect(text(page, "Référence fabricant")).toHaveAttribute("aria-invalid", "false");
  // Its name is written from them: it isn't asked.
  await expect(text(page, "Nom affiché")).toHaveAttribute("aria-invalid", "false");
  await expect(picker(page)).toHaveAttribute("aria-invalid", "true");
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-a-completer");
  // Filled, a field no longer says so.
  await text(page, "Marque").fill("Télésahel");
  await expect(text(page, "Marque")).not.toHaveAccessibleDescription(/À renseigner\./u);

  await form(page).getByRole("checkbox", { name: "Sans marque", exact: true }).check();
  await expect(text(page, "Marque")).toHaveCount(0);
  await text(page, "Nom du nouveau produit général").fill("Télécommande universelle");
  const name = text(page, "Nom affiché");
  await expect(name).toHaveValue("Télécommande universelle");
  // Another may be typed; emptied, it's written from the rest again.
  await name.fill("Télécommande pour toutes marques");
  await text(page, "Nom du nouveau produit général").fill("Télécommande");
  await expect(name).toHaveValue("Télécommande pour toutes marques");
  await name.fill("");
  await expect(name).toHaveValue("Télécommande");

  // Without a brand, what the category requires is what it is: a draft says it too (FQ53).
  await keep(page).click();
  await expect(text(page, "Écran")).toBeFocused();
  await expect(text(page, "Écran")).toHaveAccessibleDescription(/À renseigner\./u);
  expect(await commands()).toEqual([]);
  await text(page, "Écran").fill("32");
  await expect(name).toHaveValue("Télécommande · 32\u00a0pouces");

  // Folded, a field refused opens its fold and takes the focus.
  await more(page).click();
  await text(page, "Code-barres vérifié").fill("123");
  await more(page).click();
  await keep(page).click();
  await expect(text(page, "Code-barres vérifié")).toBeFocused();
  await expect(text(page, "Code-barres vérifié")).toHaveAccessibleDescription(/8 à 14 chiffres, sans espace\./u);
  expect(await commands()).toEqual([]);
  await text(page, "Code-barres vérifié").fill("");

  // A draft waits for its photo: a file that can't be used is left out.
  await picker(page).setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("notes") });
  await expect(photos(page)).toContainText("Ce type de fichier n’est pas accepté");
  await mock(context, { ...LISTED, getStudioCatalogEntry: "example=web-entry-telesahel-32" });
  await keep(page).click();
  await onItsPage(page, "/catalogue/produits/var_telesahel_32ts", "Produit gardé en brouillon");
  const said = page.getByRole("status", { name: "Produit gardé en brouillon" });
  await expect(said).toContainText("Il reste à lui donner une photo");
  await expect(said.getByRole("link", { name: "Ajouter des photos" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_32ts/photo",
  );
  expect(await commands()).toEqual(["POST /catalog-families", "POST /catalog-variants"]);
  expect((await sent(FAMILIES))[0]?.body).toEqual({
    category_id: "cat_televiseurs",
    title: "Télécommande",
    attributes: [{ type: "number", key: "ecran_pouces", value: 32 }],
  });
  expect((await sent(VARIANTS))[0]?.body).toMatchObject({ generic: true, title: "Télécommande · 32\u00a0pouces" });
  await accessible(page);
  await shoot(page, "S02-produit-garde", ["1280", "390"]);
});

test("a product sold in a pack says which one, beside what it is: its name says it, and one piece takes it back (T64)", async ({
  page,
  context,
}) => {
  await open(page, context, IN_TV43, ADDED);
  await named(page);
  const piece = page.getByRole("radio", { name: "À l’unité", exact: true });
  await expect(piece).toBeChecked();
  await expect(text(page, "Contenant")).toHaveCount(0);
  await page.getByRole("radio", { name: "En sac, bidon, carton ou lot", exact: true }).check();
  await keep(page).click();
  await expect(text(page, "Contenant")).toBeFocused();
  await expect(text(page, "Contenant")).toHaveAccessibleDescription(/Indiquez le contenant ou le nombre d’unités\./u);
  expect(await commands()).toEqual([]);
  await text(page, "Nombre d’unités").fill("2");
  await expect(text(page, "Contenant")).toHaveAttribute("aria-invalid", "false");
  await text(page, "Contenant").fill("carton");
  await expect(text(page, "Nom affiché")).toHaveValue(/^Smart TV 43 pouces · Télésahel 43TS · .*carton/iu);
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-lot");
  await piece.check();
  await expect(text(page, "Nom affiché")).toHaveValue("Smart TV 43 pouces · Télésahel 43TS");
  await page.getByRole("radio", { name: "En sac, bidon, carton ou lot", exact: true }).check();
  // What it was said to be sold in is gone, not hidden.
  await expect(text(page, "Contenant")).toHaveValue("");
  await text(page, "Contenant").fill("carton");
  await text(page, "Nombre d’unités").fill("2");
  await keep(page).click();
  await expect.poll(async () => (await sent(VARIANTS)).length).toBe(1);
  expect((await sent(VARIANTS))[0]?.body).toMatchObject({ pack: { count: 2, container: "carton" } });
});

test("a brand without a reference is asked what one weighs or holds before it's published, or that it has neither (FQ158, T64)", async ({
  page,
  context,
}) => {
  await open(page, context, IN_TV43, ADDED);
  const size = text(page, "Poids ou volume");
  const unit = select(page, "Unité");
  const neither = form(page).getByRole("checkbox", { name: "Ni poids ni volume", exact: true });
  // Not before it's known who makes it, nor beside a reference.
  await expect(size).toHaveCount(0);
  await expect(text(page, "Référence fabricant")).toHaveAccessibleDescription(/Facultative\./u);
  await text(page, "Marque").fill("Télésahel");
  await expect(size).toHaveAccessibleDescription(/c’est ce qui permet de comparer ses prix dans Le Prix du Jour\./u);
  await text(page, "Référence fabricant").fill("C200");
  await expect(size).toHaveCount(0);
  await expect(neither).toHaveCount(0);
  await text(page, "Référence fabricant").fill("");

  await publish(page).click();
  await expect(size).toBeFocused();
  await expect(size).toHaveAccessibleDescription(
    /Sans référence, indiquez son poids ou son volume, ou cochez «\sNi poids ni volume\s»\./u,
  );
  expect(await commands()).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-sans-reference");
  // Said to have neither, the field goes with what it asked, and the page says what that means.
  await neither.check();
  await expect(size).toHaveCount(0);
  await expect(neither).toHaveAccessibleDescription("Ses prix ne seront pas comparés dans Le Prix du Jour.");
  await neither.uncheck();
  await size.fill("8,5");
  await unit.selectOption("kg");
  await expect(text(page, "Nom affiché")).toHaveValue(/^Smart TV 43 pouces · Télésahel · 8,5\skg$/u);
  // In a pack, that's what each one weighs, and its field says so; back to one piece, it stays.
  await page.getByRole("radio", { name: "En sac, bidon, carton ou lot", exact: true }).check();
  await expect(text(page, "Poids ou volume de chaque unité")).toHaveValue("8,5");
  await text(page, "Contenant").fill("carton");
  await page.getByRole("radio", { name: "À l’unité", exact: true }).check();
  await expect(size).toHaveValue("8,5");
  await keep(page).click();
  await expect.poll(async () => (await sent(VARIANTS)).length).toBe(1);
  const body = (await sent(VARIANTS))[0]?.body;
  expect(body).toMatchObject({
    brand: "Télésahel",
    generic: false,
    pack: { count: 1, size: { value: 8.5, unit: "kg" } },
  });
  expect(body).not.toHaveProperty("model");
});

test("what one weighs is never hidden once typed, whatever is said before and after it; and one with neither is published so (FQ158, T64)", async ({
  page,
  context,
}) => {
  await pictures(page);
  await open(page, context, IN_TV43, ADDED);
  const each = text(page, "Poids ou volume de chaque unité");
  const size = text(page, "Poids ou volume");
  const reference = text(page, "Référence fabricant");
  const neither = form(page).getByRole("checkbox", { name: "Ni poids ni volume", exact: true });
  await text(page, "Marque").fill("Télésahel");
  await page.getByRole("radio", { name: "En sac, bidon, carton ou lot", exact: true }).check();
  await text(page, "Contenant").fill("carton");
  await neither.check();
  await expect(each).toHaveCount(0);
  // A reference brings the field back; what's typed in it then stays in sight without the reference.
  await reference.fill("C200");
  await each.fill("abc");
  await reference.fill("");
  await expect(each).toHaveValue("abc");
  await expect(neither).not.toBeChecked();
  await publish(page).click();
  await expect(each).toBeFocused();
  await expect(each).toHaveAttribute("aria-invalid", "true");
  expect(await commands()).toEqual([]);

  // By the piece, with a reference, it's there to change and goes only when the page says so.
  await page.getByRole("radio", { name: "À l’unité", exact: true }).check();
  await reference.fill("C200");
  await size.fill("");
  await expect(size).toBeFocused();
  await size.fill("4");
  await reference.fill("");
  await size.fill("");
  await neither.check();
  await expect(size).toHaveCount(0);

  await pictured(page);
  await publish(page).click();
  await expect.poll(async () => (await sent(VARIANTS)).length).toBe(1);
  const body = (await sent(VARIANTS))[0]?.body;
  expect(body).toMatchObject({ brand: "Télésahel", generic: false, pack: { count: 1 } });
  expect(body).not.toHaveProperty("model");
  expect(body).not.toHaveProperty("pack.size");
  await onItsPage(page, "/catalogue/produits/var_telesahel_43ts", "Produit publié");
  expect(await commands()).toContain("POST /catalog-entries/var_telesahel_43ts/publications");
});

test("a press with no answer keeps what was sent as it was, and the same press goes on under the same keys: nothing is made twice (T54)", async ({
  page,
  context,
}) => {
  await pictures(page);
  await open(page, context, IN_TV43);
  await named(page);
  await pictured(page);
  await mock(context, {
    ...ADDED,
    getStudioCatalogImage: "example=web-photo-sent-made",
    createCatalogVariant: "wait=1, code=502",
  });
  await resetSeen();
  await publish(page).click();
  // Being sent, nothing leads off the page: the answer would be lost with it.
  await expect(button(page, "Annuler")).toBeDisabled();
  await expect(page.getByRole("link", { name: "Annuler", exact: true })).toHaveCount(0);
  const lost = page.getByRole("alert", { name: "Envoi sans réponse" });
  await expect(lost).toContainText(/Réessayez\s: le produit ne sera ajouté qu’une fois\./u);
  await expect(lost.getByRole("heading")).toBeFocused();
  for (const name of ["Marque", "Nom affiché"]) await expect(text(page, name)).toBeDisabled();
  await expect(select(page, "Produit général")).toBeDisabled();
  await expect(select(page, "Catégorie")).toBeDisabled();
  await expect(publish(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir aux produits" }).last()).toHaveAttribute(
    "href",
    "/catalogue/produits",
  );
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-sans-reponse", ["1280", "390"]);

  // A refusal that settles nothing: the first may still have made it.
  await mock(context, {
    ...ADDED,
    getStudioCatalogImage: "example=web-photo-sent-made",
    createCatalogVariant: "code=429, example=RATE_LIMITED",
  });
  await retry(page).click();
  await expect(
    page.getByText(/Un envoi précédent est resté sans réponse\s: il a peut-être été enregistré\./u),
  ).toBeVisible();
  await expect(text(page, "Marque")).toBeDisabled();

  // Answered, and the publication's own answer lost: taken up there.
  await mock(context, {
    ...ADDED,
    getStudioCatalogImage: "example=web-photo-sent-made",
    publishCatalogEntry: "code=502",
  });
  await retry(page).click();
  await expect(page.getByText("Le produit est créé. Réessayez pour terminer.")).toBeVisible();
  await mock(context, { ...ADDED, getStudioCatalogImage: "example=web-photo-sent-made" });
  await retry(page).click();
  await onItsPage(page, "/catalogue/produits/var_telesahel_43ts", "Produit publié");
  const created = await sent(VARIANTS);
  expect(created).toHaveLength(3);
  expect(new Set(created.map((one) => one.idempotencyKey)).size).toBe(1);
  expect(new Set(created.map((one) => JSON.stringify(one.body))).size).toBe(1);
  // One file sent, once.
  expect(await sent("/v1/studio/catalog-images")).toHaveLength(1);
});

test("a press whose answer never came back from Studio itself is in doubt too, and a role refused then says so (T7, T54)", async ({
  page,
  context,
}) => {
  await open(page, context, IN_TV43);
  await named(page);
  const READ = { ...LISTED, getStudioCatalogEntry: "example=web-entries-by-id" } as const;
  await mock(context, { ...READ, createCatalogVariant: "example=web-variant-for-proposal" });
  await dropAnswers(page, { arrived: true });
  await keep(page).click();
  await expect(page.getByRole("alert", { name: "Envoi sans réponse" })).toBeVisible();
  await mock(context, { ...READ, createCatalogVariant: "code=403, example=FORBIDDEN" });
  await retry(page).click();
  await expect(page.getByText(/Votre rôle est|Si le refus continue/u)).toBeVisible();
  await expect(page.getByText(/Un envoi précédent est resté sans réponse/u)).toBeVisible();
  const created = await sent(VARIANTS);
  expect(created).toHaveLength(2);
  expect(created[1]?.idempotencyKey).toBe(created[0]?.idempotencyKey);
  await accessible(page);
});

test("a field the service refuses is marked, its category gone is said, and the file it refuses is asked again: nothing typed is lost", async ({
  page,
  context,
}) => {
  await pictures(page);
  await open(page, context, IN_TV43);
  await named(page);
  await pictured(page);
  await mock(context, { ...ADDED, getStudioCatalogImage: "example=web-photo-sent-refused" });
  await resetSeen();
  await publish(page).click();
  await expect(photos(page)).toContainText("Cette photo est trop petite");
  const off = button(page, "Enlever · photo 1");
  await expect(off).toBeFocused();
  // Nothing was made for a photo the service refuses.
  expect(await sent(VARIANTS)).toHaveLength(0);

  await off.click();
  await pictured(page);
  await mock(context, {
    ...ADDED,
    getStudioCatalogImage: "example=web-photo-sent-made",
    createCatalogVariant: "code=404, example=NOT_FOUND",
  });
  await publish(page).click();
  const stopped = page.getByRole("alert", { name: "Produit pas encore ajouté" });
  await expect(stopped).toContainText("ne prend plus de produit. Choisissez-en un autre.");
  await expect(text(page, "Marque")).toHaveValue("Télésahel");
  await expect(text(page, "Marque")).toBeEnabled();
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-arrete", ["1280", "390"]);

  await mock(context, { ...ADDED, getStudioCatalogImage: "example=web-photo-sent-made" });
  await publish(page).click();
  await onItsPage(page, "/catalogue/produits/var_telesahel_43ts", "Produit publié");
});

test("a category or a general product the address names is chosen already, one Studio doesn't have is asked, and another category asks for its own", async ({
  page,
  context,
}) => {
  await open(page, context, IN_TV43);
  await expect(select(page, "Catégorie")).toHaveValue("cat_televiseurs");
  await expect(select(page, "Produit général")).toHaveValue("prd_smart_tv_43");
  await named(page);
  // More than Studio lists.
  await mock(context, { listStudioCatalog: "example=web-tv-families-more" });
  await select(page, "Catégorie").selectOption("cat_electronique");
  await expect(page).toHaveURL(`${BASE}${PAGE}?categorie=cat_electronique`);
  await expect(form(page)).toContainText("Les 500 premiers seulement.");
  // It only holds others: none is created in it, and the ones under it are still offered, the one chosen kept.
  await expect(select(page, "Produit général")).toHaveValue("prd_smart_tv_43");
  await expect(form(page)).not.toContainText("Choisissez une catégorie plus précise");
  await select(page, "Produit général").selectOption("");
  await expect(form(page)).toContainText(/Choisissez une catégorie plus précise, comme «\sTéléviseurs\s»\./u);
  await expect(select(page, "Produit général").getByRole("option", { name: "Un autre, à créer…" })).toHaveCount(0);
  await expect(
    select(page, "Produit général").getByRole("option", { name: "Smart TV 43 pouces" }).first(),
  ).toBeAttached();

  // One whose characteristics aren't published takes no product yet: said before anything is typed.
  await mock(context, {
    listStudioCatalog: "example=web-no-families",
    listStudioCategories: "example=web-categories-refrigerateurs",
  });
  await page.goto(`${PAGE}?categorie=cat_refrigerateurs`);
  await expect(form(page)).toContainText(/n’est pas encore prête\s: publiez d’abord ses caractéristiques\./u);
  await expect(form(page).getByRole("link", { name: "Ouvrir cette catégorie" })).toHaveAttribute(
    "href",
    "/catalogue/schemas/cat_refrigerateurs",
  );
  await expect(select(page, "Produit général")).toHaveCount(0);
  await expect(publish(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-nouveau-produit-categorie", ["1280", "390"]);

  await mock(context, { listStudioCatalog: "example=web-no-families" });
  await page.goto(IN_TV43);
  // Not there any more: asked, never guessed.
  await expect(select(page, "Produit général")).toHaveValue("");
  await expect(select(page, "Produit général").getByRole("option")).toHaveText(["Choisir…", "Un autre, à créer…"]);
  await page.goto(`${PAGE}?categorie=cat_inconnue`);
  await expect(select(page, "Catégorie")).toHaveValue("");
  await expect(select(page, "Produit général")).toHaveCount(0);
});

test("a category chosen while another is on its way is a step of its own: Back finds the first", async ({
  page,
  context,
}) => {
  await open(page, context, PAGE);
  // Beside this form Studio is reached before a list is asked for: the second choice waits there as the first one shows.
  let reach: () => void = () => undefined;
  const reached = new Promise<void>((resolve) => (reach = resolve));
  await mock(context, { ...LISTED, listStudioCatalog: "wait=2" });
  await select(page, "Catégorie").selectOption("cat_televiseurs");
  await expect.poll(async () => (await sent("/v1/studio/catalog-entries", "GET")).length).toBeGreaterThan(0);
  await page.route("**/icon.svg", async (route) => {
    await reached;
    await route.continue();
  });
  await select(page, "Catégorie").selectOption("cat_electronique");
  await expect(page).toHaveURL(`${BASE}${PAGE}?categorie=cat_televiseurs`);
  reach();
  await expect(page).toHaveURL(`${BASE}${PAGE}?categorie=cat_electronique`);
  await page.goBack();
  await expect(page).toHaveURL(`${BASE}${PAGE}?categorie=cat_televiseurs`);
});

test("a general product still in draft is published with its first product, and says so before the press", async ({
  page,
  context,
}) => {
  await pictures(page);
  await open(page, context, IN_TV);
  await select(page, "Produit général").selectOption("prd_smart_tv_43");
  await expect(form(page)).not.toContainText("Son produit général");
  await select(page, "Produit général").selectOption("prd_smart_tv_32");
  await expect(form(page)).toContainText(
    /Son produit général «\sSmart TV 32 pouces\s» est publié avec lui, et montre sa photo principale\./u,
  );
  await named(page, "32TS");
  await pictured(page);
  const both = {
    ...ADDED,
    createStudioCatalogUpload: "example=web-photo-ticket-twice",
    getStudioCatalogImage: "example=web-photos-sent-checked",
    createCatalogVariant: "code=201",
    getStudioCatalogEntry: "example=web-entry-added-to-draft",
    saveCatalogVersion: "example=web-added-both-saved",
    previewCatalogPublish: "example=web-preview-with-general",
  } as const;
  // Changed meanwhile, it's read again before anything is made in it (T64).
  await mock(context, { ...both, getStudioCatalogEntry: "example=web-entry-family-changed" });
  await resetSeen();
  await publish(page).click();
  await expect(page.getByRole("alert", { name: "Produit pas encore ajouté" })).toContainText(
    "Le produit général a changé entre-temps.",
  );
  expect(await sent(VARIANTS)).toEqual([]);
  await mock(context, both);
  await resetSeen();
  await publish(page).click();
  await onItsPage(page, "/catalogue/produits/var_telesahel_32ts", "Produit publié");
  expect((await commands()).filter((one) => !one.includes("/catalog-images"))).toEqual([
    "POST /catalog-variants",
    "PUT /catalog-entries/prd_smart_tv_32/draft",
    "PUT /catalog-entries/var_telesahel_32ts/draft",
    "POST /catalog-entries/prd_smart_tv_32/publications",
    "POST /catalog-entries/var_telesahel_32ts/publications",
  ]);

  // One the catalog has already is published neither alone nor with it: both wait in draft.
  await mock(context, LISTED);
  await page.goto(`${IN_TV}&famille=prd_smart_tv_32`);
  await scripted(page, "form.add-product");
  await named(page, "32TS");
  await pictured(page);
  await mock(context, {
    ...both,
    getStudioCatalogEntry: "example=web-entry-added-kept",
    previewCatalogPublish: "example=web-preview-with-general-known",
  });
  await resetSeen();
  await publish(page).click();
  await onItsPage(page, "/catalogue/produits/var_telesahel_32ts", "Produit gardé en brouillon");
  expect((await commands()).filter((one) => one.endsWith("/publications"))).toEqual([]);
});

test("until its scripts run the form says it isn't open yet, and takes nothing it would lose", async ({
  page,
  context,
}) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, LISTED);
  await page.route(/\/_next\/static\/.*\.js/u, (route) => route.abort());
  const waits = form(page).getByText("Le formulaire s’ouvre une fois la page chargée.");
  await page.goto(PAGE);
  await expect(waits).toBeVisible();
  await page.goto(IN_TV43);
  await expect(waits).toBeVisible();
  for (const name of ["Marque", "Référence fabricant", "Nom affiché"]) await expect(text(page, name)).toBeDisabled();
  await expect(select(page, "Produit général")).toBeDisabled();
  await expect(publish(page)).toBeDisabled();
});

test("adding a product is an administrator's, and what it's chosen from says when it can't be read (T7)", async ({
  page,
  context,
}) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-support" });
  await page.goto(IN_TV43);
  await expect(title(page)).toHaveText("Accès refusé");
  await accessible(page);

  await mock(context, { listStudioCategories: "code=502" });
  await page.goto(IN_TV);
  await expect(page.getByRole("alert", { name: "Catégories indisponibles" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", IN_TV);
  await mock(context, { listStudioCatalog: "code=502" });
  await page.goto(IN_TV43);
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", IN_TV43);
  await accessible(page);
});
