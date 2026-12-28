// S02 / Produits' photos against the contract's mock (cat §3.2, §4.1, §4.2, §4.3; ADR-046, ADR-082; T9, T14, T15, T54,
// T71, T72): a product's photo on its own page, at a card's size; a file put on it with one press, sent by the browser
// at the ticket's URL with exactly its headers, approved with what was said of it, saved and published; a press that
// stopped, taken up where it stopped, each command under its own key; one of the photos already approved; and a photo
// withdrawn. The storage origin is a test host (playwright.config.ts's SUPABASE_URL) that ./storage.ts answers, with no
// picture of anything.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
  dropAnswers,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";
import { STORAGE, UPLOAD } from "./photo-fixtures.ts";
import { pictures, plainPhoto, storage, unreadableOnce } from "./storage.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TOKEN = "mock-access-token-studio";
const TITLE = "Télésahel 43TS · 43 pouces";
const PRODUCT = "/catalogue/produits/var_telesahel_43ts";
const PHOTO = `${PRODUCT}/photo`;
const REMOVAL = `${PHOTO}/retirer`;
const IMAGES = "/v1/studio/catalog-images";
const SENT = `${IMAGES}/img_web_new`;
const SHOWN = `${IMAGES}/img_telesahel_43ts`;
const ENTRY = "/v1/studio/catalog-entries/var_telesahel_43ts";

/** A product published with its photo, and the photos already approved. */
const WITH_PHOTO = {
  getStudioCatalogEntry: "example=web-entry-telesahel-photo",
  getStudioCatalogImage: "example=web-photo-approved",
  listStudioCatalogImages: "example=web-photos-approved",
} as const;
/** The answers of a press on that product's photo page, from the file's ticket to the product's page read again. */
const CHANGED = {
  getStudioCatalogEntry: "example=web-entry-telesahel-photo-changed",
  getStudioCatalogImage: "example=web-photo-sent-checked",
  listStudioCatalogImages: "example=web-photos-approved",
  createStudioCatalogUpload: "example=web-photo-ticket",
  decideCatalogImage: "example=web-photo-approve",
  saveCatalogVersion: "example=web-telesahel-photo-saved",
  publishCatalogEntry: "example=web-telesahel-photo-published",
} as const;

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>>): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const result = (page: Page) => page.locator("#result-title");
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
/** Every change the API got, in order. */
const commands = async () =>
  (await seenByApi()).filter((r) => r.method !== "GET").map((r) => `${r.method} ${r.path.replace("/v1/studio", "")}`);
const ALL = [
  "POST /catalog-images",
  "POST /catalog-images/img_web_new/decisions",
  "PUT /catalog-entries/var_telesahel_43ts/draft",
  "POST /catalog-entries/var_telesahel_43ts/publications",
] as const;

const picker = (page: Page) => page.locator("#field-file");
const put = (page: Page) => page.getByRole("button", { name: "Mettre cette photo" });
const retry = (page: Page) => page.getByRole("button", { name: "Réessayer" });
const exact = (page: Page) => page.getByRole("radio", { name: "Exactement ce produit", exact: true });
const rights = (page: Page) => page.getByRole("combobox", { name: "Pourquoi Mon Bro peut la montrer" });
const description = (page: Page) => page.getByRole("textbox", { name: "Description", exact: true });
/** The photo in its square: the product's own, or the file chosen. */
const square = (page: Page) => page.locator(".photo-pick > :is(img, canvas, .photo-shown)");
const folded = (page: Page, name: string) => page.locator("details.action > summary").filter({ hasText: name });

/** Its square is a card's, never the screen's. */
async function modest(one: Locator): Promise<void> {
  const box = await one.boundingBox();
  expect(box?.width).toBeLessThanOrEqual(160);
  expect(box?.height).toBeLessThanOrEqual(160);
}

/** Nothing of an answer the page doesn't show reaches its HTML (T9): the operators' ids, an image's checksum, the
 * upload's id and its signed URL. */
function nothingUnshown(html: string): void {
  for (const hidden of [
    "usr_founder",
    "9b1d3f5a7c9e1b3d",
    "1d3f5a7c9e1b3d5f",
    "5b7d2f4a6c8e0b1d",
    "8".repeat(64),
    "upl_studio_img_web_new",
    "token=web-upload",
  ]) {
    expect(html).not.toContain(hidden);
  }
}

/** The photo page of the product, a file chosen and all said of it. */
async function filled(page: Page, choices: Readonly<Record<string, string>> = CHANGED): Promise<void> {
  await mock(page.context(), WITH_PHOTO);
  await page.goto(PHOTO);
  await expect(put(page)).toBeEnabled();
  await picker(page).setInputFiles(await plainPhoto(page));
  await exact(page).check();
  await rights(page).selectOption({ label: "Mon Bro l’a prise" });
  await mock(page.context(), choices);
  await resetSeen();
}

/** The press went all the way: the product's page, which says so. */
async function inPlace(page: Page, words = "Photo en place"): Promise<void> {
  // The file's check and the photo's public sizes are looked for every two seconds.
  await expect(page).toHaveURL(new RegExp(`^${BASE}${PRODUCT}(?:\\?|$)`, "u"), { timeout: 15_000 });
  await expect(page.getByRole("status", { name: words })).toBeVisible();
}

test("S02 / La photo d'un produit: on its own page, at a card's size, with what Mon Bro recorded of it folded, and the ways to change or remove it (ADR-082)", async ({
  page,
  context,
}) => {
  await signedIn(context, WITH_PHOTO);
  const requested = await pictures(page);
  const answer = await page.goto(PRODUCT);
  await expect(title(page)).toHaveText(TITLE);
  // The CSP names the storage origin alone beside Studio's own.
  expect(answer?.headers()["content-security-policy"]).toContain(`img-src 'self' ${STORAGE}`);
  const photo = page.getByRole("region", { name: "Photo", exact: true });
  const picture = photo.getByRole("img", { name: "Téléviseur Télésahel 43TS, vu de face" });
  await expect(picture).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/320\.jpg$/u);
  await expect(photo).toContainText("Montre exactement ce produit");
  await modest(picture);
  // The derivative's request carries nothing of Studio's.
  await expect.poll(() => requested.length).toBeGreaterThan(0);
  for (const header of ["cookie", "referer", "authorization"]) expect(requested[0]?.headers[header]).toBeUndefined();
  await expect(photo.getByRole("link", { name: "Changer la photo" })).toHaveAttribute("href", PHOTO);
  await expect(photo.getByRole("link", { name: "Retirer", exact: true })).toHaveAttribute(
    "href",
    `${REMOVAL}?photo=img_telesahel_43ts`,
  );
  nothingUnshown(await page.content());
  await accessible(page);
  await shoot(page, "S02-produit-photo");
  await page.setViewportSize({ width: 390, height: 844 });
  await modest(picture);

  await folded(page, "Ce que Mon Bro a noté").click();
  await expect(photo).toContainText("Mon Bro l’a prise");
  await expect(photo).toContainText(/Ben · 2\s+décembre à 08:40/u);
  await accessible(page);
  await shoot(page, "S02-produit-photo-notes", ["390", "1280"]);
});

test("S02 / La photo d'un produit / retirée, absente, archivé: each said once, with the way to add one while the product can take it", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { ...WITH_PHOTO, getStudioCatalogImage: "example=web-photo-revoked-telesahel" });
  await page.goto(PRODUCT);
  const photo = page.getByRole("region", { name: "Photo", exact: true });
  await expect(photo).toContainText("La photo a été retirée.");
  await expect(photo.getByRole("link", { name: "Ajouter une photo" })).toHaveAttribute("href", PHOTO);
  await expect(photo.getByRole("link", { name: "Retirer", exact: true })).toHaveCount(0);
  await expect(photo.locator("img")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-produit-photo-retiree", ["390", "1280"]);

  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-32" });
  await page.goto("/catalogue/produits/var_telesahel_32ts");
  await expect(photo).toContainText("Pas encore de photo. Il en faut une pour publier ce produit.");
  await expect(photo.getByRole("link", { name: "Ajouter une photo" })).toBeVisible();
  await shoot(page, "S02-produit-sans-photo", ["390", "1280"]);

  // Unread for now: still there, as far as Studio knows.
  await mock(context, { ...WITH_PHOTO, getStudioCatalogImage: "code=502" });
  await page.goto(PRODUCT);
  await expect(photo).toContainText("Photo non disponible");
  await expect(photo.getByRole("link", { name: "Changer la photo" })).toBeVisible();

  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-32-archived" });
  await page.goto("/catalogue/produits/var_telesahel_32ts");
  await expect(photo).toContainText("Pas de photo.");
  await expect(photo.getByRole("link")).toHaveCount(0);
  // Its photo page leads back to the product, which says why.
  await page.goto("/catalogue/produits/var_telesahel_32ts/photo");
  await expect(page).toHaveURL(`${BASE}/catalogue/produits/var_telesahel_32ts`);
});

test("S02 / Changer la photo: a file, what's said of it, then one press approves it, saves it and publishes it, and the product shows it (T14, T15, T54, T71)", async ({
  page,
  context,
}) => {
  const requested = await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await page.goto(PRODUCT);
  await page.getByRole("link", { name: "Changer la photo" }).click();
  await expect(title(page)).toHaveText("Changer la photo");
  await expect(page.locator(".page-head")).toContainText(TITLE);
  await standsIn(page, "Catalogue", { back: "Produit" });
  await expect(wayBack(page)).toHaveAttribute("href", PRODUCT);
  await expect(put(page)).toBeEnabled();
  await expect(square(page)).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/320\.jpg$/u);
  // The browser's field speaks French through its button and its file's name.
  await expect(page.locator(".file-control")).toContainText(/Choisir un fichier.*Aucun fichier choisi/su);
  // What's to say comes with the file.
  await expect(rights(page)).toHaveCount(0);
  nothingUnshown(await page.content());
  await accessible(page);
  await shoot(page, "S02-changer-la-photo");

  // No file, another kind of file, one too small: said at the field, and nothing asked.
  await put(page).click();
  await expect(page.getByText("Choisissez un fichier.")).toBeVisible();
  await expect(picker(page)).toBeFocused();
  await picker(page).setInputFiles({ name: "x.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  await expect(page.getByText(/^Ce type de fichier n’est pas accepté/u)).toBeVisible();
  await picker(page).setInputFiles(await plainPhoto(page, { width: 300, height: 900 }));
  await expect(page.getByText(/^Cette photo est trop petite/u)).toBeVisible();
  await put(page).click();
  await expect(picker(page)).toBeFocused();
  expect(await commands()).toEqual([]);

  // The file is shown at once, at a card's size, from the operator's own computer.
  const file = await plainPhoto(page);
  await picker(page).setInputFiles(file);
  await expect(page.locator(".file-control")).toContainText("telesahel-43ts.jpg");
  await expect(square(page)).toHaveAccessibleName("La photo choisie");
  await modest(square(page));
  await expect(page.getByText(/^Cette photo est trop petite/u)).toHaveCount(0);
  // Its description is the product's name until another is typed; never for a photo of one like it.
  await expect(description(page)).toHaveValue(TITLE);
  await page.getByRole("radio", { name: /^Un produit du même genre/u }).check();
  await expect(description(page)).toHaveValue("");

  // What it lacks is said at each field, and nothing is sent.
  await picker(page).setInputFiles(file);
  await put(page).click();
  await expect(page.getByText("Dites ce que montre la photo.")).toBeVisible();
  await expect(page.getByText("Choisissez une réponse.")).toBeVisible();
  await expect(exact(page)).toBeFocused();
  await rights(page).selectOption({ label: "Mon Bro a une licence" });
  await exact(page).check();
  await put(page).click();
  await expect(page.getByText("Dites qui l’a faite, ou quelle est la licence.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Qui l’a faite, ou la licence" })).toBeFocused();
  expect(await commands()).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-a-completer", ["390", "1280"]);
  await rights(page).selectOption({ label: "Mon Bro l’a prise" });
  await expect(page.getByRole("textbox", { name: "Qui l’a faite, ou la licence" })).toHaveCount(0);
  await description(page).fill("Téléviseur Télésahel 43TS, vu de face");
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-prete");

  // The file is still being checked at the first look; the press waits for it.
  await mock(context, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent" });
  await resetSeen();
  await put(page).click();
  await expect(page.getByRole("button", { name: "Mise en place de la photo…" })).toBeDisabled();
  await inPlace(page);
  await expect(page.getByRole("status", { name: "Photo en place" })).toContainText("Mon Bro la montre maintenant.");
  expect(await commands()).toEqual(ALL);
  const [asked] = await sent(IMAGES, "POST");
  expect(asked).toMatchObject({ bearer: TOKEN, body: { content_type: "image/jpeg", byte_size: file.buffer.length } });
  expect(asked?.idempotencyKey).toMatch(UUID);
  // The file went from the browser to the ticket's URL with exactly its headers, and nothing of Studio's.
  const puts = requested.filter((r) => r.method === "PUT");
  expect(puts).toHaveLength(1);
  expect(puts[0]?.url).toBe(UPLOAD);
  expect(puts[0]?.headers["cache-control"]).toBe("no-store");
  for (const header of ["cookie", "referer", "authorization"]) expect(puts[0]?.headers[header]).toBeUndefined();
  expect(puts[0]?.bytes).toBe(file.buffer.length);
  const [decided] = await sent(`${SENT}/decisions`, "POST");
  expect(decided).toMatchObject({
    ifMatch: '"2"',
    body: {
      outcome: "approve",
      shows: { kind: "exact", variant_id: "var_telesahel_43ts" },
      rights_basis: "owned",
      source: "Mon Bro",
      alt_text: "Téléviseur Télésahel 43TS, vu de face",
      identity_checked: true,
    },
  });
  const [saved] = await sent(`${ENTRY}/draft`, "PUT");
  expect(saved).toMatchObject({ ifMatch: '"4"', body: { image: { source: "library", image_id: "img_web_new" } } });
  const [published] = await sent(`${ENTRY}/publications`, "POST");
  expect(published).toMatchObject({ ifMatch: '"5"', body: { draft_number: 3 } });
  const keys = [asked, decided, published].map((one) => one?.idempotencyKey);
  expect(new Set(keys).size).toBe(3);
  // Its public sizes were waited for: the page shows it at once, under what the press came to.
  const photo = page.getByRole("region", { name: "Photo", exact: true });
  const picture = photo.getByRole("img");
  await expect(picture).toHaveAttribute("src", /\/img_web_new\/1\/320\.jpg$/u);
  await page.setViewportSize({ width: 390, height: 844 });
  const said = await page.getByRole("status", { name: "Photo en place" }).boundingBox();
  expect((said?.y ?? 0) + (said?.height ?? 0)).toBeLessThanOrEqual((await picture.boundingBox())?.y ?? 0);
  nothingUnshown(await page.content());
  await accessible(page);
  await shoot(page, "S02-photo-en-place", ["390", "1280"]);
  // The browser's own way back shows it too, never the photo it had.
  await page.goBack();
  await expect(page).toHaveURL(`${BASE}${PRODUCT}`);
  await expect(picture).toHaveAttribute("src", /\/img_web_new\/1\/320\.jpg$/u);
});

test("S02 / Ajouter une photo: on a product never published it goes in the draft, which the operator publishes; a general product takes one like it", async ({
  page,
  context,
}) => {
  await pictures(page);
  const none = { listStudioCatalogImages: "example=web-photos-none" } as const;
  await signedIn(context, { ...none, getStudioCatalogEntry: "example=web-entry-telesahel-32" });
  const product = "/catalogue/produits/var_telesahel_32ts";
  await page.goto(product);
  await page.getByRole("link", { name: "Ajouter une photo" }).click();
  await expect(title(page)).toHaveText("Ajouter une photo");
  await expect(page.getByText("Elle s’affichera dans Mon Bro quand ce produit sera publié avec elle.")).toBeVisible();
  await expect(page.getByText("Elle s’affiche aussitôt dans Mon Bro.")).toHaveCount(0);
  await expect(square(page)).toContainText("Pas de photo");
  await expect(put(page)).toBeEnabled();
  await picker(page).setInputFiles(await plainPhoto(page));
  await exact(page).check();
  await rights(page).selectOption({ label: "Mon Bro l’a prise" });
  await mock(context, {
    ...CHANGED,
    getStudioCatalogEntry: "example=web-entry-telesahel-32-photo",
    saveCatalogVersion: "example=web-telesahel-32-photo-saved",
  });
  await resetSeen();
  await put(page).click();
  const said = page.getByRole("status", { name: "Photo ajoutée au brouillon" });
  await expect(said).toContainText("Vérifiez le produit, puis publiez-le");
  expect(await commands()).toEqual([
    "POST /catalog-images",
    "POST /catalog-images/img_web_new/decisions",
    "PUT /catalog-entries/var_telesahel_32ts/draft",
  ]);
  await accessible(page);
  await shoot(page, "S02-photo-au-brouillon", ["390", "1280"]);

  // A general product is no exact article: its photo shows one like it, once compared.
  await mock(context, { ...none, getStudioCatalogEntry: "example=web-entry-telesahel" });
  await page.goto("/catalogue/produits/prd_smart_tv_43/photo");
  await expect(put(page)).toBeEnabled();
  await picker(page).setInputFiles(await plainPhoto(page));
  await expect(page.getByRole("radio", { name: "Exactement ce produit" })).toHaveCount(0);
  await rights(page).selectOption({ label: "Mon Bro l’a prise" });
  await put(page).click();
  await expect(page.getByText("Cochez cette case une fois la photo comparée au produit.")).toBeVisible();
  const tick = page.getByRole("checkbox", { name: /elle montre un produit du même genre/u });
  await expect(tick).toBeFocused();
  await tick.check();
  await accessible(page);
  await shoot(page, "S02-ajouter-une-photo-produit-general", ["390", "1280"]);
});

test("S02 / Changer la photo / envoi interrompu: the same press again under the same key, then on from the file that arrived (T54)", async ({
  page,
  context,
}) => {
  const requested = await pictures(page, [500]);
  await signedIn(context, WITH_PHOTO);
  await filled(page, { ...CHANGED, createStudioCatalogUpload: "code=502" });
  await put(page).click();
  await expect(result(page)).toHaveText("Photo pas encore en place");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Le service n’a pas répondu. Réessayez sans changer de fichier.")).toBeVisible();
  expect(requested.filter((r) => r.method === "PUT")).toHaveLength(0);

  await mock(context, CHANGED);
  await page.getByRole("button", { name: /^(?:Mettre cette photo|Réessayer)$/u }).click();
  await expect(page.getByText("L’envoi du fichier n’a pas abouti. Réessayez.")).toBeVisible();
  await expect(rights(page)).toHaveValue("owned");
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-envoi-interrompu", ["390", "1280"]);

  // It had arrived: the API says so under the same key, and the press goes on from there.
  await mock(context, { ...CHANGED, createStudioCatalogUpload: "example=web-photo-ticket-arrived" });
  await page.getByRole("button", { name: /^(?:Mettre cette photo|Réessayer)$/u }).click();
  await inPlace(page);
  const keys = (await sent(IMAGES, "POST")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(3);
  expect(new Set(keys).size).toBe(1);
  expect(requested.filter((r) => r.method === "PUT")).toHaveLength(1);
});

test("S02 / Changer la photo / sans réponse: it may be in place, so the file and its words stay as sent, and the same press ends it (T54)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  await filled(page, { ...CHANGED, publishCatalogEntry: "code=502" });
  await put(page).click();
  await expect(result(page)).toHaveText("Envoi sans réponse");
  await expect(result(page)).toBeFocused();
  // Nothing of what was sent can change, no other photo is offered in its place, and the way out says where it leads.
  await expect(page.locator("main form").getByRole("link", { name: "Voir le produit" })).toHaveAttribute(
    "href",
    PRODUCT,
  );
  await expect(rights(page)).toBeDisabled();
  await expect(description(page)).toHaveAttribute("readonly", "");
  await expect(page.locator(".file-control")).toBeHidden();
  await expect(folded(page, "Ou une photo déjà approuvée")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-sans-reponse", ["390", "1280"]);

  await mock(context, { ...CHANGED, getStudioCatalogEntry: "example=web-entry-telesahel-photo-draft" });
  await retry(page).click();
  await inPlace(page);
  // Sent once, approved once, saved once; and published under the key of the press that got no answer.
  expect(await commands()).toEqual([...ALL, ALL[3]]);
  const publications = await sent(`${ENTRY}/publications`, "POST");
  expect(publications[1]?.idempotencyKey).toBe(publications[0]?.idempotencyKey);
});

test("S02 / Changer la photo / rôle refusé après un envoi sans réponse: the first may have been recorded, and that's said (T54)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  const answers = { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-to-review" } as const;
  await filled(page, { ...answers, decideCatalogImage: "wait=2, code=502" });
  await put(page).click();
  // Being sent: nothing of the form leads off the page.
  const form = page.locator("main form");
  await expect(form.getByRole("button", { name: "Annuler" })).toBeDisabled();
  await expect(form.getByRole("link")).toHaveCount(0);
  await expect(result(page)).toHaveText("Envoi sans réponse");
  await mock(context, { ...answers, decideCatalogImage: "example=web-photo-approve-forbidden" });
  await retry(page).click();
  await expect(
    page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré."),
  ).toBeVisible();
  const decisions = await sent(`${SENT}/decisions`, "POST");
  expect(decisions).toHaveLength(2);
  expect(decisions[1]).toEqual(decisions[0]);
});

test("S02 / Changer la photo / réponse perdue en route: Studio's own answer lost, nothing is done twice", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  await filled(page);
  // The ticket's answer comes, and the approval's; the placing's doesn't, though it went all the way.
  let posts = 0;
  await page.route(`${BASE}/**`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts += 1;
    if (posts !== 3) return route.fallback();
    await route.fetch({ maxRedirects: 0 });
    return route.abort("connectionreset");
  });
  await put(page).click();
  await expect(result(page)).toHaveText("Envoi sans réponse");
  expect(await commands()).toEqual(ALL);
  await mock(context, { ...CHANGED, getStudioCatalogEntry: "example=web-entry-telesahel-photo-changed" });
  await retry(page).click();
  await inPlace(page);
  // Read again, the photo is on the product already: nothing more is sent.
  expect(await commands()).toEqual(ALL);
});

test("S02 / Changer la photo / refus: a file moved or refused is said at its field; a photo changed by someone else is never replaced unread; a role refused", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await filled(page);
  await unreadableOnce(page);
  await put(page).click();
  await expect(page.getByText("Ce fichier ne s’ouvre pas. Choisissez-en un autre.")).toBeVisible();
  await expect(picker(page)).toBeFocused();
  expect(await commands()).toEqual([]);

  // The service's own check refuses the file.
  await filled(page, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-refused" });
  await put(page).click();
  await expect(page.getByText(/^Cette photo est trop petite/u)).toBeVisible();
  await expect(picker(page)).toBeFocused();
  expect(await commands()).toEqual(["POST /catalog-images"]);

  // Someone else changed the product's photo since the page read it: theirs stays, and is shown.
  await filled(page, { ...CHANGED, getStudioCatalogEntry: "example=web-entry-telesahel-photo-other" });
  await put(page).click();
  await expect(result(page)).toHaveText("Photo pas encore en place");
  await expect(page.getByText(/vient d’être changée par quelqu’un d’autre/u)).toBeVisible();
  await expect(page.getByText("Votre photo est enregistrée, mais ce produit ne la montre pas encore.")).toBeVisible();
  expect((await commands()).filter((one) => one.startsWith("PUT"))).toEqual([]);
  await accessible(page);
  const theirs = page.locator("main").getByRole("alert").getByRole("img");
  await expect(theirs).toHaveAttribute("src", /\/img_telesahel_43ts_v2\/1\/320\.jpg$/u);
  await shoot(page, "S02-changer-la-photo-changee-entre-temps", ["390", "1280"]);
  // Seen, it may be replaced: the same photo, approved already and sent no more.
  await retry(page).click();
  await inPlace(page);
  expect(await commands()).toEqual(ALL);

  // The API refuses the photo on this product: another may be chosen.
  await filled(page, { ...CHANGED, saveCatalogVersion: "example=web-save-image" });
  await put(page).click();
  await expect(page.getByText(/^Cette photo ne peut pas aller sur ce produit/u)).toBeVisible();
  await expect(page.locator(".file-control")).toBeVisible();

  for (const [operation, reference] of [
    ["createStudioCatalogUpload", "req_web_photo_forbidden"],
    ["decideCatalogImage", "req_web_photo_approve"],
  ] as const) {
    const example = operation === "decideCatalogImage" ? "web-photo-approve-forbidden" : "web-photo-ticket-forbidden";
    await filled(page, { ...CHANGED, [operation]: `example=${example}` });
    await put(page).click();
    await expect(result(page)).toBeFocused();
    await expect(page.getByText(`Référence ${reference}`)).toBeVisible();
  }

  // A role that can't: no way to it from the product's page, and its pages refused.
  await mock(context, { ...WITH_PHOTO, getStudioOverview: "example=web-support" });
  await page.goto(PRODUCT);
  await expect(title(page)).toHaveText(TITLE);
  await expect(page.getByRole("link", { name: "Changer la photo" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Retirer", exact: true })).toHaveCount(0);
  for (const path of [PHOTO, REMOVAL]) {
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
  }
});

test("S02 / Changer la photo / une photo déjà approuvée: only those this product may take, found by their description past a few, put with one press", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, {
    ...WITH_PHOTO,
    getStudioCatalogImage: "example=web-photo-sent-made",
    listStudioCatalogImages: "example=web-photos-approved-long",
  });
  await page.goto(PHOTO);
  await expect(put(page)).toBeEnabled();
  const [listed] = await sent(IMAGES);
  expect(listed?.path).toBe(`${IMAGES}?state=approved&limit=100`);
  nothingUnshown(await page.content());
  await folded(page, "Ou une photo déjà approuvée").click();
  // Its own other photo and the looks; never the one it shows, nor another product's own. And `dev`'s way without one.
  const choices = page.getByRole("group", { name: "Ou une photo déjà approuvée" });
  await expect(choices.getByRole("radio")).toHaveCount(7);
  await expect(choices).not.toContainText("Écranor");
  const search = page.getByRole("searchbox", { name: "Chercher parmi ces photos" });
  await search.fill("32 POUCES");
  await expect(choices.getByRole("radio")).toHaveCount(2);
  await choices.getByRole("radio", { name: /^Téléviseur 32 pouces, vu de face/u }).check();
  // The one chosen stays in sight whatever is searched; and Enter sends nothing.
  await search.fill("zzz");
  await expect(choices).toContainText("Aucune photo ne correspond.");
  await expect(choices.getByRole("radio", { name: /^Téléviseur 32 pouces, vu de face/u })).toBeChecked();
  await search.press("Enter");
  expect(await commands()).toEqual([]);
  await search.fill("telesahel");
  await choices.getByRole("radio", { name: /^Téléviseur Télésahel 43TS, vu de face/u }).check();
  await expect(square(page)).toHaveAttribute("src", /\/img_telesahel_43ts_v2\/1\/160\.jpg$/u);
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-deja-approuvee");

  // One chosen may be withdrawn instead, though no product shows it (cat §4.3).
  await page.getByRole("link", { name: "Retirer cette photo" }).click();
  await expect(title(page)).toHaveText("Retirer la photo");
  await expect(square(page)).toHaveAttribute("src", /\/img_telesahel_43ts_v2\/1\/320\.jpg$/u);
  // Not this product's: nothing is said of it.
  await expect(page.locator(".page-head")).not.toContainText(TITLE);
  await expect(page.getByText(/^Mon Bro ne montrera plus/u)).toHaveCount(0);

  // Put with one press: approved already, it's neither sent nor approved again.
  await page.goto(PHOTO);
  await expect(put(page)).toBeEnabled();
  await folded(page, "Ou une photo déjà approuvée").click();
  await choices.getByRole("radio", { name: /^Téléviseur Télésahel 43TS, vu de face/u }).check();
  await mock(context, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-made" });
  await resetSeen();
  await put(page).click();
  await inPlace(page);
  expect(await commands()).toEqual(ALL.slice(2));
  const [library] = await sent(`${ENTRY}/draft`, "PUT");
  // A draft marked for review loses the mark with its next save (ADR-073).
  expect(library?.body).toEqual({
    image: { source: "library", image_id: "img_telesahel_43ts_v2" },
    ready_for_review: false,
  });

  // A file takes its place, and the other way round.
  await mock(context, { ...WITH_PHOTO, listStudioCatalogImages: "example=web-photos-approved-long" });
  await page.goto(PHOTO);
  await expect(put(page)).toBeEnabled();
  await folded(page, "Ou une photo déjà approuvée").click();
  await choices.getByRole("radio", { name: /^Téléviseur 32 pouces, vu de face/u }).check();
  await picker(page).setInputFiles(await plainPhoto(page));
  await expect(square(page)).toHaveAccessibleName("La photo choisie");
  await expect(choices.locator("input:checked")).toHaveCount(0);

  // `dev` may show the labelled placeholder instead (FQ56): nothing to approve.
  await choices.getByRole("radio", { name: "Sans photo, sur ce site d’essai seulement" }).check();
  await expect(rights(page)).toHaveCount(0);
  await mock(context, CHANGED);
  await resetSeen();
  await put(page).click();
  await expect.poll(async () => (await sent(`${ENTRY}/draft`, "PUT")).length).toBe(1);
  const [saved] = await sent(`${ENTRY}/draft`, "PUT");
  expect(saved?.body).toEqual({ image: { source: "placeholder" }, ready_for_review: false });
  expect((await commands()).filter((one) => one.includes("catalog-images"))).toEqual([]);
});

// S02 / Photo retirée (cat §4.3; ADR-046; T54, T72): from the product's page, with the reason and the tick; one that got
// no answer sent again under the same key; the API's refusals.
const REVOCATIONS = `${SHOWN}/revocations`;
const REASON = "Droits de la photographie à vérifier.";
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif", exact: true });
const confirm = (page: Page) => page.getByRole("checkbox", { name: "Je confirme le retrait de cette photo." });
const withdraw = (page: Page) => page.getByRole("button", { name: "Retirer la photo" });

async function toWithdraw(page: Page): Promise<void> {
  await page.goto(REMOVAL);
  await reason(page).fill(REASON);
  await confirm(page).check();
}

test("S02 / Retirer la photo: from the product's page, with a reason and a tick; the product shows none, and may take another (T54, T72)", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, { ...WITH_PHOTO, revokeCatalogImage: "example=web-photo-revoke" });
  await page.goto(PRODUCT);
  await page.getByRole("link", { name: "Retirer", exact: true }).click();
  await expect(title(page)).toHaveText("Retirer la photo");
  await expect(page.locator(".page-head")).toContainText(TITLE);
  await standsIn(page, "Catalogue", { back: "Produit" });
  await page.reload();
  await expect(withdraw(page)).toBeEnabled();
  nothingUnshown(await page.content());
  await modest(square(page));
  // No other product shows it, so none is named.
  await expect(page.getByText(/^Elle disparaîtra de ces autres produits/u)).toHaveCount(0);
  await expect(page.getByText(/^Mon Bro ne montrera plus de photo de ce produit/u)).toBeVisible();
  await expect(page.getByText(/^Un retrait ne s’annule pas/u)).toBeVisible();
  await confirmedBy(page, withdraw(page));
  await accessible(page);
  await shoot(page, "S02-retirer-la-photo");

  // Nothing sent without the reason and the tick: each said at its field.
  await withdraw(page).click();
  await expect(page.getByText("Indiquez le motif du retrait, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByText("Cochez la confirmation pour retirer la photo.")).toBeVisible();
  await expect(reason(page)).toBeFocused();
  // Enter in a field sends nothing: only the button withdraws.
  await reason(page).fill(REASON);
  await confirm(page).check();
  await confirm(page).press("Enter");
  expect(await sent(REVOCATIONS, "POST")).toHaveLength(0);
  // The server action's own answer carries no more than the page shows, read through the route as
  // e2e/support.spec.ts does.
  const answers: string[] = [];
  await page.route(
    (url) => url.pathname === REMOVAL,
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const response = await route.fetch();
      answers.push(await response.text());
      return route.fulfill({ response });
    },
  );
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo retirée");
  await expect(title(page)).toBeFocused();
  expect(answers).toHaveLength(1);
  nothingUnshown(answers[0] ?? "");
  const [revoked] = await sent(REVOCATIONS, "POST");
  expect(revoked).toMatchObject({ ifMatch: '"3"', body: { reason: REASON } });
  expect(revoked?.idempotencyKey).toMatch(UUID);
  await expect(page.locator(".page-head")).toContainText(/Ben · 2\s+décembre à 11\s+h/u);
  await expect(page.getByRole("region", { name: "Elle a été retirée de ces autres produits" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ajouter une photo" })).toHaveAttribute("href", PHOTO);
  await expect(page.getByRole("link", { name: "Voir le produit" })).toHaveAttribute("href", PRODUCT);
  nothingUnshown(await page.content());
  await accessible(page);
  await shoot(page, "S02-photo-retiree", ["390", "1280"]);
  // Nor does the browser's own way back show it any more.
  await mock(context, { ...WITH_PHOTO, getStudioCatalogImage: "example=web-photo-revoked-telesahel" });
  await page.goBack();
  await expect(page).toHaveURL(`${BASE}${PRODUCT}`);
  await expect(page.getByRole("region", { name: "Photo", exact: true })).toContainText("La photo a été retirée.");
});

test("S02 / Retirer la photo / sans réponse: what was sent stays and goes again under the same key, even changed on its way (T54)", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, { ...WITH_PHOTO, revokeCatalogImage: "wait=2, code=502" });
  await toWithdraw(page);
  await withdraw(page).click();
  // On its way: nothing it holds can change any more. `force`: the box reads as disabled.
  await expect(reason(page)).toHaveAttribute("readonly", "");
  await confirm(page).click({ force: true });
  await expect(confirm(page)).toBeChecked();
  await expect(result(page)).toHaveText("Retrait sans réponse");
  await expect(result(page)).toBeFocused();
  await expect(reason(page)).toHaveValue(REASON);
  await expect(reason(page)).toHaveAttribute("readonly", "");
  await accessible(page);
  await shoot(page, "S02-retrait-sans-reponse", ["390", "1280"]);
  await mock(context, { ...WITH_PHOTO, revokeCatalogImage: "example=web-photo-revoke" });
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo retirée");
  const tries = await sent(REVOCATIONS, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries[1]?.body).toEqual(tries[0]?.body);
});

test("S02 / Retirer la photo / refus de l'API: a photo changed is read again, one withdrawn meanwhile said so, a refusal with its reference", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { ...WITH_PHOTO, revokeCatalogImage: "example=web-photo-revoke-version" });
  await toWithdraw(page);
  await resetSeen();
  await withdraw(page).click();
  await expect(result(page)).toHaveText("La photo a changé");
  await expect.poll(async () => (await sent(SHOWN)).length).toBeGreaterThan(0);
  await expect(reason(page)).toHaveValue(REASON);

  await mock(context, {
    ...WITH_PHOTO,
    getStudioCatalogImage: "example=web-photo-revoked-telesahel",
    revokeCatalogImage: "example=web-photo-revoke-state",
  });
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo déjà retirée");
  await expect(withdraw(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Voir le produit" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-photo-deja-retiree", ["390", "1280"]);

  await mock(context, { ...WITH_PHOTO, revokeCatalogImage: "example=web-photo-revoke-forbidden" });
  await toWithdraw(page);
  await withdraw(page).click();
  await expect(page.getByRole("heading", { name: "Le service a refusé cette action." })).toBeVisible();
  await expect(page.getByText(/req_web_revoke_forbidden/u)).toBeVisible();

  // The photo unread: nothing to withdraw yet, and a way to try again.
  await mock(context, { ...WITH_PHOTO, getStudioCatalogImage: "code=502" });
  await page.goto(REMOVAL);
  await expect(page.locator("main").getByRole("alert")).toContainText("Photo impossible à lire");
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    `${REMOVAL}?photo=img_telesahel_43ts`,
  );
  // A product with no photo leads to its own page.
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-32" });
  await page.goto("/catalogue/produits/var_telesahel_32ts/photo/retirer");
  await expect(page).toHaveURL(`${BASE}/catalogue/produits/var_telesahel_32ts`);
});

test("S02 / Retirer la photo / plusieurs produits: the others that show it are named first, then each leads to its page", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-shared-photo",
    getStudioCatalogImage: "example=web-photo-approved-shared",
    revokeCatalogImage: "example=web-photo-revoke-shared",
  });
  await toWithdraw(page);
  const others = page.getByRole("link", { name: "Écranor 43EX1 · 43 pouces", exact: true });
  await expect(others).toHaveAttribute("href", "/catalogue/produits/var_ecranor_43ex1");
  await accessible(page);
  await shoot(page, "S02-retirer-une-photo-partagee");
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo retirée");
  await expect(page.getByRole("link", { name: "Ajouter une photo" })).toHaveAttribute("href", PHOTO);
  const left = page.getByRole("region", { name: "Elle a été retirée de ces autres produits" });
  await expect(left.getByRole("listitem")).toHaveCount(1);
  await expect(left.getByRole("link", { name: "Écranor 43EX1 · 43 pouces" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_ecranor_43ex1",
  );
  await accessible(page);
  await shoot(page, "S02-photo-retiree-plusieurs-produits", ["390", "1280"]);
});

test("S02 / La photo d'un produit / une autre au brouillon: the one buyers see stays the product's, the draft's is said beside it, and each is withdrawn by its own link (cat §4.3; T64)", async ({
  page,
  context,
}) => {
  await pictures(page);
  const both = {
    ...WITH_PHOTO,
    getStudioCatalogEntry: "example=web-entry-telesahel-photo-next",
    getStudioCatalogImage: "example=web-photo-sent-made",
  } as const;
  await signedIn(context, both);
  await page.goto(PRODUCT);
  const photo = page.getByRole("region", { name: "Photo", exact: true });
  await expect(photo.getByRole("img")).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/320\.jpg$/u);
  await expect(photo).toContainText("Montre exactement ce produit");
  await expect(photo).toContainText("Nouvelle photo, pas encore publiée");
  await expect(photo.locator(".photo-next img")).toHaveAttribute("src", /\/img_web_new\/1\/160\.jpg$/u);
  await expect(photo.getByRole("link", { name: "Retirer", exact: true })).toHaveAttribute(
    "href",
    `${REMOVAL}?photo=img_telesahel_43ts`,
  );
  const next = photo.getByRole("link", { name: /^Retirer · Nouvelle photo/u });
  await expect(next).toHaveAttribute("href", `${REMOVAL}?photo=img_web_new`);
  await accessible(page);
  await shoot(page, "S02-produit-nouvelle-photo");
  await next.click();
  await expect(title(page)).toHaveText("Retirer la photo");
  await expect(square(page)).toHaveAttribute("src", /\/img_web_new\/1\/320\.jpg$/u);
  // Buyers keep the photo they see.
  await expect(page.getByText(/^Un retrait ne s’annule pas/u)).toBeVisible();
  await expect(page.getByText(/^Mon Bro ne montrera plus/u)).toHaveCount(0);

  // Each withdrawn since.
  await mock(context, { ...both, getStudioCatalogImage: "example=web-photo-sent-revoked" });
  await page.goto(PRODUCT);
  await expect(photo).toContainText("La nouvelle photo a été retirée.");
  await expect(photo.getByRole("link", { name: /^Retirer/u })).toHaveCount(1);
  // The page that changes it shows the one buyers see, which another would replace.
  await photo.getByRole("link", { name: "Changer la photo" }).click();
  await expect(title(page)).toHaveText("Changer la photo");
  await expect(square(page)).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/320\.jpg$/u);
  await expect(page.getByText(/^Elle remplace l’ancienne aussitôt dans Mon Bro/u)).toBeVisible();
  // Without a photo named, the one buyers see is the one to withdraw.
  await mock(context, both);
  await page.goto(REMOVAL);
  await expect(square(page)).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/320\.jpg$/u);
  await expect(page.getByText(/^Mon Bro ne montrera plus de photo de ce produit/u)).toBeVisible();
});

test("S02 / Changer la photo / une autre: another file or another photo keeps nothing said of the last one (T71)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  await filled(page, WITH_PHOTO);
  await description(page).fill("Téléviseur Télésahel 43TS, vu de face");
  await picker(page).setInputFiles(await plainPhoto(page, { name: "autre.jpg" }));
  await expect(page.locator(".file-control")).toContainText("autre.jpg");
  await expect(exact(page)).not.toBeChecked();
  await expect(rights(page)).toHaveValue("");
  await expect(description(page)).toHaveValue(TITLE);
  await exact(page).check();
  await folded(page, "Ou une photo déjà approuvée").click();
  await page.getByRole("radio", { name: /^Téléviseur 43 pouces, vu de face/u }).check();
  await picker(page).setInputFiles(await plainPhoto(page));
  await expect(exact(page)).not.toBeChecked();
});

test("S02 / Changer la photo / tailles pas prêtes: the product names the photo only once buyers can see it; the press takes up there (cat §4.2)", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await filled(page, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-unmade" });
  await put(page).click();
  await expect.poll(async () => (await sent(`${SENT}/decisions`, "POST")).length).toBe(1);
  await expect(async () => {
    await page.clock.fastForward(31_000);
    await expect(result(page)).toHaveText("Photo pas encore en place", { timeout: 500 });
  }).toPass();
  await expect(page.getByText(/^Le fichier est arrivé, et Mon Bro le prépare encore/u)).toBeVisible();
  await expect(page.getByText("Votre photo est enregistrée, mais ce produit ne la montre pas encore.")).toBeVisible();
  expect(await commands()).toEqual(ALL.slice(0, 2));
  // Approved: what was said of it stays, and another may still take its place.
  await expect(rights(page)).toBeDisabled();
  await expect(page.locator(".file-control")).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-en-preparation", ["390", "1280"]);
  await mock(context, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-made" });
  await retry(page).click();
  await inPlace(page);
  expect(await commands()).toEqual(ALL);
});

test("S02 / Changer la photo / photos approuvées illisibles, ou trop nombreuses: said in their place, and a file still goes", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { ...WITH_PHOTO, listStudioCatalogImages: "code=502" });
  await page.goto(PHOTO);
  await folded(page, "Ou une photo déjà approuvée").click();
  await expect(page.getByText("Les photos déjà approuvées ne répondent pas pour le moment.")).toBeVisible();
  await expect(picker(page)).toBeEnabled();
  await mock(context, { ...WITH_PHOTO, listStudioCatalogImages: "example=web-photos-approved-more" });
  await page.goto(PHOTO);
  await folded(page, "Ou une photo déjà approuvée").click();
  await expect(page.getByText("Les 100 plus récentes.")).toBeVisible();
});

test("S02 / Changer la photo / envoi sans réponse, puis refusé: the first may have been recorded, and that's said (T54)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  await filled(page, { ...CHANGED, createStudioCatalogUpload: "code=502" });
  await put(page).click();
  await expect(result(page)).toHaveText("Photo pas encore en place");
  await mock(context, { ...CHANGED, createStudioCatalogUpload: "example=web-photo-ticket-forbidden" });
  await put(page).click();
  await expect(page.getByText("Référence req_web_photo_forbidden")).toBeVisible();
  await expect(
    page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré."),
  ).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Voir le produit" })).toHaveAttribute("href", PRODUCT);

  // A role lost once the photo is approved: how far it came is said.
  await filled(page, { ...CHANGED, saveCatalogVersion: "example=web-save-forbidden" });
  await put(page).click();
  await expect(result(page)).toBeVisible();
  await expect(page.getByText("Votre photo est enregistrée, mais ce produit ne la montre pas encore.")).toBeVisible();
});

test("Photothèque's old addresses lead to the products (ADR-082)", async ({ page, context }) => {
  await signedIn(context, {});
  for (const path of [
    "/catalogue/photos",
    "/catalogue/photos/nouvelle",
    "/catalogue/photos/img_telesahel_43ts/retirer",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(`${BASE}/catalogue/produits`);
  }
  await expect(page.getByRole("link", { name: "Photothèque" })).toHaveCount(0);
});

test("S02 / Changer la photo / connexion perdue: Studio's answer that never comes says so, and the press works again", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  await filled(page);
  await dropAnswers(page, { arrived: false });
  await put(page).click();
  await expect(result(page)).toHaveText("Photo pas encore en place");
  await page.getByRole("button", { name: /^(?:Mettre cette photo|Réessayer)$/u }).click();
  await inPlace(page);
  expect(await commands()).toEqual(ALL);
});
