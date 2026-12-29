// S02 / Produits' photos against the contract's mock (cat §3.2, §4.1, §4.2, §4.3; ADR-046, ADR-082, ADR-084; T9, T14,
// T15, T54, T71, T72): a product's one to five photos on its own page, the main one at a card's size; the list where
// they're added, put in order and taken off, files and photos already approved together; one press that sends the files
// at their tickets' URLs with exactly their headers, approves them with what was said of them, saves the list and
// publishes it; a press that stopped, taken up where it stopped, each command under its own key; and a photo withdrawn
// from Mon Bro. The storage origin is a test host (playwright.config.ts's SUPABASE_URL) that ./storage.ts answers, with
// no picture of anything.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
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
/** The answers of a press that gives it a second, from the file's ticket to the product's page read again. */
const CHANGED = {
  getStudioCatalogEntry: "example=web-entry-telesahel-photo-changed",
  getStudioCatalogImage: "example=web-photo-sent-checked",
  listStudioCatalogImages: "example=web-photos-approved",
  createStudioCatalogUpload: "example=web-photo-ticket",
  decideCatalogImage: "example=web-photo-approve",
  saveCatalogVersion: "example=web-telesahel-photo-saved",
  publishCatalogEntry: "example=web-telesahel-photo-published",
} as const;

/** A product that shows three, one of them of one like it, and those it may take. */
const THREE = {
  getStudioCatalogEntry: "example=web-entry-telesahel-three-photos",
  getStudioCatalogImage: "example=web-photo-approved",
  listStudioCatalogImages: "example=web-photos-approved-long",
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
const save = (page: Page) => page.getByRole("button", { name: "Enregistrer les photos" });
const retry = (page: Page) => page.getByRole("button", { name: "Réessayer" });
/** The photos in the list, in order. */
const rows = (page: Page) => page.getByRole("list", { name: "Photos du produit, dans l’ordre" }).getByRole("listitem");
const exact = (page: Page) => page.getByRole("radio", { name: "Exactement ce produit", exact: true });
const rights = (page: Page) => page.getByRole("combobox", { name: /^Pourquoi Mon Bro peut/u });
const description = (page: Page, number = 2) =>
  page.getByRole("textbox", { name: `Description · photo ${String(number)}`, exact: true });
/** The photo at this place in the list, which takes the focus when the list changes under it. */
const row = (page: Page, number: number) => rows(page).nth(number - 1);
const remove = (page: Page, number: number) =>
  page.getByRole("button", { name: `Enlever · photo ${String(number)}`, exact: true });
/** The photo withdrawn, in its square. */
const square = (page: Page) => page.locator(".photo-pick > :is(img, canvas, .photo-shown)");
const folded = (page: Page, name: string) => page.locator("details.action > summary").filter({ hasText: name });
const APPROVED = "Prendre une photo déjà approuvée";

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

/** The product's photos, a second one chosen and all said of it. */
async function filled(page: Page, choices: Readonly<Record<string, string>> = CHANGED): Promise<void> {
  await mock(page.context(), WITH_PHOTO);
  await page.goto(PHOTO);
  await expect(save(page)).toBeEnabled();
  await picker(page).setInputFiles(await plainPhoto(page));
  await exact(page).check();
  await rights(page).selectOption({ label: "Mon Bro l’a prise" });
  await mock(page.context(), choices);
  await resetSeen();
}

/** The press went all the way: the product's page, which says so. */
async function inPlace(page: Page, words = "Photos en place"): Promise<void> {
  // The file's check and the photo's public sizes are looked for every two seconds.
  await expect(page).toHaveURL(new RegExp(`^${BASE}${PRODUCT}(?:\\?|$)`, "u"), { timeout: 15_000 });
  await expect(page.getByRole("status", { name: words })).toBeVisible();
}

test("S02 / Les photos d'un produit: on its own page, at a card's size, with what Mon Bro recorded of them folded, and the way to change them (ADR-082, ADR-084)", async ({
  page,
  context,
}) => {
  await signedIn(context, WITH_PHOTO);
  const requested = await pictures(page);
  const answer = await page.goto(PRODUCT);
  await expect(title(page)).toHaveText(TITLE);
  // The CSP names the storage origin alone beside Studio's own.
  expect(answer?.headers()["content-security-policy"]).toContain(`img-src 'self' ${STORAGE}`);
  const photo = page.getByRole("region", { name: "Photos", exact: true });
  const picture = photo.getByRole("img", { name: "Téléviseur Télésahel 43TS, vu de face" });
  await expect(picture).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/320\.jpg$/u);
  await expect(photo).toContainText("Exactement ce produit");
  await modest(picture);
  // The derivative's request carries nothing of Studio's.
  await expect.poll(() => requested.length).toBeGreaterThan(0);
  for (const header of ["cookie", "referer", "authorization"]) expect(requested[0]?.headers[header]).toBeUndefined();
  await expect(photo.getByRole("link", { name: "Modifier les photos" })).toHaveAttribute("href", PHOTO);
  nothingUnshown(await page.content());
  await accessible(page);
  await shoot(page, "S02-produit-photo");
  await page.setViewportSize({ width: 390, height: 844 });
  await modest(picture);

  await folded(page, "Ce que Mon Bro a noté").click();
  await expect(photo).toContainText("Mon Bro l’a prise");
  await expect(photo).toContainText(/Ben · 2\s+décembre à 08:40/u);
  await expect(photo.getByRole("link", { name: /^Retirer de Mon Bro/u })).toHaveAttribute(
    "href",
    `${REMOVAL}?photo=img_telesahel_43ts`,
  );
  await accessible(page);
  await shoot(page, "S02-produit-photo-notes", ["390", "1280"]);

  // Several: the main one, then the others small, in the order buyers see them; and each with its own record.
  await mock(context, THREE);
  await page.goto(PRODUCT);
  await expect(photo.getByRole("img")).toHaveCount(3);
  await modest(photo.getByRole("img").first());
  const others = photo.getByRole("listitem").getByRole("img");
  await expect(others.nth(0)).toHaveAttribute("src", /\/img_telesahel_43ts_v2\/1\/160\.jpg$/u);
  await expect(others.nth(1)).toHaveAttribute("src", /\/img_smart_tv_43\/1\/160\.jpg$/u);
  await expect(photo).toContainText("Certaines montrent un produit du même genre");
  await folded(page, "Ce que Mon Bro a noté").click();
  // Each record is told by its photo, and by its place for who doesn't see it.
  for (const number of ["1", "2", "3"]) {
    await expect(photo.getByRole("link", { name: `Retirer de Mon Bro · photo ${number}`, exact: true })).toBeVisible();
  }
  nothingUnshown(await page.content());
  await accessible(page);
  await shoot(page, "S02-produit-plusieurs-photos");
});

test("S02 / Les photos d'un produit / retirées, absentes, archivé: each said once, with the way to add some while the product can take them", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, {
    ...WITH_PHOTO,
    getStudioCatalogEntry: "example=web-entry-telesahel-photo-withdrawn",
    getStudioCatalogImage: "example=web-photo-revoked-telesahel",
  });
  await page.goto(PRODUCT);
  const photo = page.getByRole("region", { name: "Photos", exact: true });
  await expect(photo).toContainText("Ce produit n’a plus de photo depuis un retrait.");
  await expect(photo.getByRole("link", { name: "Ajouter des photos" })).toHaveAttribute("href", PHOTO);
  await expect(photo.getByRole("link")).toHaveCount(1);
  await expect(photo.locator("img")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-produit-photo-retiree", ["390", "1280"]);

  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-32" });
  await page.goto("/catalogue/produits/var_telesahel_32ts");
  await expect(photo).toContainText("Pas encore de photo. Il en faut une pour publier ce produit.");
  await expect(photo.getByRole("link", { name: "Ajouter des photos" })).toBeVisible();
  await shoot(page, "S02-produit-sans-photo", ["390", "1280"]);

  // Unread for now: still there, as far as Studio knows.
  await mock(context, { ...WITH_PHOTO, getStudioCatalogImage: "code=502" });
  await page.goto(PRODUCT);
  await expect(photo).toContainText("Photo non disponible");
  await expect(photo.getByRole("link", { name: "Modifier les photos" })).toBeVisible();

  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-32-archived" });
  await page.goto("/catalogue/produits/var_telesahel_32ts");
  await expect(photo).toContainText("Pas de photo.");
  await expect(photo.getByRole("link")).toHaveCount(0);
  // Its photos' page leads back to the product, which says why.
  await page.goto("/catalogue/produits/var_telesahel_32ts/photo");
  await expect(page).toHaveURL(`${BASE}/catalogue/produits/var_telesahel_32ts`);
});

test("S02 / Modifier les photos: a file, what's said of it, then one press approves it, saves the list and publishes it, and the product shows it (T14, T15, T54, T71)", async ({
  page,
  context,
}) => {
  const requested = await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await page.goto(PRODUCT);
  await page.getByRole("link", { name: "Modifier les photos" }).click();
  await expect(title(page)).toHaveText("Modifier les photos");
  await expect(page.locator(".page-head")).toContainText(TITLE);
  await standsIn(page, "Catalogue", { back: "Produit" });
  await expect(wayBack(page)).toHaveAttribute("href", PRODUCT);
  await expect(save(page)).toBeEnabled();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator("img")).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/160\.jpg$/u);
  // Alone, it's neither named the main one nor put first.
  await expect(rows(page)).not.toContainText("Photo principale");
  await expect(page.getByRole("button", { name: /^Mettre en premier/u })).toHaveCount(0);
  // The browser's field speaks French through its button.
  await expect(page.locator(".file-control")).toContainText("Choisir des photos");
  await expect(page.getByText("Mon Bro montre ces photos aussitôt.")).toBeVisible();
  // What's to say comes with the file.
  await expect(rights(page)).toHaveCount(0);
  nothingUnshown(await page.content());
  await accessible(page);
  await shoot(page, "S02-changer-la-photo");

  // Another kind of file, one too small: said at its line, and nothing asked while it's there.
  await picker(page).setInputFiles({ name: "x.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  await expect(rows(page).nth(1)).toContainText("x.gif");
  await expect(rows(page).nth(1)).toContainText(/Ce type de fichier n’est pas accepté/u);
  await expect(rights(page)).toHaveCount(0);
  await save(page).click();
  await expect(remove(page, 2)).toBeFocused();
  await expect(remove(page, 2)).toHaveAccessibleDescription(/Ce type de fichier n’est pas accepté/u);
  await remove(page, 2).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 1)).toBeFocused();
  await picker(page).setInputFiles(await plainPhoto(page, { width: 300, height: 900 }));
  await expect(rows(page).nth(1)).toContainText(/Cette photo est trop petite/u);
  await save(page).click();
  await expect(remove(page, 2)).toBeFocused();
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-fichier-refuse", ["390", "1280"]);
  await remove(page, 2).click();
  expect(await commands()).toEqual([]);

  // The file is shown at once, at the list's size, from the operator's own computer.
  const file = await plainPhoto(page);
  await picker(page).setInputFiles(file);
  const chosen = page.getByRole("img", { name: "Photo 2, choisie" });
  await expect(chosen).toBeVisible();
  await modest(chosen);
  await expect(rows(page).first()).toContainText("Photo principale");
  // Its description is the product's name until another is typed, or its general product's for one like it.
  await expect(description(page)).toHaveValue(`${TITLE}, photo 2`);
  await page.getByRole("radio", { name: /^Un produit du même genre/u }).check();
  await expect(description(page)).toHaveValue("Smart TV 43 pouces, photo 2");
  await remove(page, 2).click();

  // What it lacks is said at each field, and nothing is sent.
  await picker(page).setInputFiles(file);
  await expect(exact(page)).not.toBeChecked();
  await description(page).fill("");
  await save(page).click();
  await expect(description(page)).toBeFocused();
  await expect(description(page)).toHaveAccessibleDescription(/Décrivez la photo/u);
  await expect(page.getByText("Dites ce qu’on y voit.")).toBeVisible();
  await expect(page.getByText("Choisissez une réponse.")).toBeVisible();
  await description(page).fill("Téléviseur Télésahel 43TS, vu de côté");
  await rights(page).selectOption({ label: "Mon Bro a une licence" });
  await exact(page).check();
  await save(page).click();
  await expect(page.getByText("Dites qui a fait la photo, ou quelle est la licence.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Qui l’a faite, ou la licence" })).toBeFocused();
  expect(await commands()).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-a-completer", ["390", "1280"]);
  await rights(page).selectOption({ label: "Mon Bro l’a prise" });
  await expect(page.getByRole("textbox", { name: "Qui l’a faite, ou la licence" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-prete");

  // The file is still being checked at the first look; the press waits for it.
  await mock(context, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent" });
  await resetSeen();
  await save(page).click();
  await expect(page.getByRole("button", { name: "Mise en place des photos…" })).toBeDisabled();
  await inPlace(page);
  await expect(page.getByRole("status", { name: "Photos en place" })).toContainText("Mon Bro les montre maintenant.");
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
      alt_text: "Téléviseur Télésahel 43TS, vu de côté",
      identity_checked: true,
    },
  });
  // The whole list, in its order (ADR-084).
  const [saved] = await sent(`${ENTRY}/draft`, "PUT");
  expect(saved).toMatchObject({ ifMatch: '"4"', body: { image_ids: ["img_telesahel_43ts", "img_web_new"] } });
  const [published] = await sent(`${ENTRY}/publications`, "POST");
  expect(published).toMatchObject({ ifMatch: '"5"', body: { draft_number: 3 } });
  const keys = [asked, decided, published].map((one) => one?.idempotencyKey);
  expect(new Set(keys).size).toBe(3);
  // Its public sizes were waited for: the page shows it at once, under what the press came to.
  const photo = page.getByRole("region", { name: "Photos", exact: true });
  const pictured = photo.getByRole("img");
  await expect(pictured.first()).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/320\.jpg$/u);
  await expect(pictured.nth(1)).toHaveAttribute("src", /\/img_web_new\/1\/160\.jpg$/u);
  await page.setViewportSize({ width: 390, height: 844 });
  const said = await page.getByRole("status", { name: "Photos en place" }).boundingBox();
  expect((said?.y ?? 0) + (said?.height ?? 0)).toBeLessThanOrEqual((await pictured.first().boundingBox())?.y ?? 0);
  nothingUnshown(await page.content());
  await accessible(page);
  await shoot(page, "S02-photo-en-place", ["390", "1280"]);
  // The browser's own way back shows them too, never those it had.
  await page.goBack();
  await expect(page).toHaveURL(`${BASE}${PRODUCT}`);
  await expect(pictured).toHaveCount(2);
});

test("S02 / Modifier les photos / plusieurs: several files at once, five at most, put in order and taken off, all sent with one press (ADR-084)", async ({
  page,
  context,
}) => {
  const requested = await pictures(page);
  await signedIn(context, THREE);
  await page.goto(PHOTO);
  await expect(save(page)).toBeEnabled();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText("Photo principale");
  await expect(rows(page).nth(2)).toContainText("Un produit du même genre");

  // Another one first; the focus stays with the photo moved, on none of its buttons, which the same key would press
  // again.
  await page.getByRole("button", { name: "Mettre en premier · photo 2" }).click();
  await expect(rows(page).locator("img").first()).toHaveAttribute("src", /\/img_telesahel_43ts_v2\/1\/160\.jpg$/u);
  await expect(row(page, 1)).toBeFocused();
  await expect(page.getByText(`Photos\u00a0: 3 sur 5.`)).toBeVisible();
  // One taken off, another already approved in its place; and where one is withdrawn, which isn't the same.
  await remove(page, 3).focus();
  await page.keyboard.press("Enter");
  await expect(rows(page)).toHaveCount(2);
  await expect(row(page, 2)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByText(/^Enlever ne change que ce produit/u)).toBeVisible();
  await expect(
    page.getByRole("link", { name: /^Retirer de Mon Bro · Téléviseur 43 pouces, vu de face/u }),
  ).toHaveAttribute("href", `${REMOVAL}?photo=img_smart_tv_43`);
  await folded(page, APPROVED).click();
  const choices = page.getByRole("group", { name: APPROVED });
  // The one just taken off is offered back, first.
  await expect(choices.getByRole("checkbox", { name: /^Téléviseur 43 pouces, vu de face/u })).toHaveCount(2);
  await choices
    .getByRole("checkbox", { name: /^Téléviseur 43 pouces, vu de face/u })
    .nth(1)
    .check();
  await expect(rows(page)).toHaveCount(3);
  await folded(page, APPROVED).click();

  // Three files, room for two: the last is left out, and that's said.
  await picker(page).setInputFiles([
    await plainPhoto(page, { name: "a.jpg" }),
    await plainPhoto(page, { name: "b.jpg" }),
    await plainPhoto(page, { name: "c.jpg" }),
  ]);
  await expect(rows(page)).toHaveCount(5);
  const full = page.locator("#photos-count");
  await expect(full).toHaveText(`5 photos au plus\u00a0: les dernières n’ont pas été ajoutées.`);
  await expect(full).toBeFocused();
  await expect(picker(page)).toHaveCount(0);
  // Said once for both, each with its own description.
  await expect(exact(page)).toHaveCount(1);
  await exact(page).check();
  await rights(page).selectOption({ label: "Mon Bro les a prises" });
  await expect(description(page, 4)).toHaveValue(`${TITLE}, photo 4`);
  await description(page, 5).fill("Téléviseur Télésahel 43TS, vu de dos");
  await accessible(page);
  await shoot(page, "S02-changer-les-photos");
  // The others can't be taken past five.
  await folded(page, APPROVED).click();
  await expect(choices.getByRole("checkbox", { name: /^Téléviseur 32 pouces, vu de face/u })).toBeDisabled();

  await mock(context, {
    ...THREE,
    getStudioCatalogEntry: "example=web-entry-telesahel-five-photos",
    getStudioCatalogImage: "example=web-photos-two-checked",
    createStudioCatalogUpload: "example=web-photo-ticket-two",
    decideCatalogImage: "example=web-photo-approve",
    saveCatalogVersion: "example=web-telesahel-five-photos-saved",
    publishCatalogEntry: "example=web-telesahel-five-photos-published",
  });
  await resetSeen();
  await save(page).click();
  await inPlace(page);
  expect([...(await commands())].sort()).toEqual(
    [
      "POST /catalog-images",
      "POST /catalog-images",
      "POST /catalog-images/img_web_new/decisions",
      "POST /catalog-images/img_web_second/decisions",
      ...ALL.slice(2),
    ].sort(),
  );
  expect(requested.filter((r) => r.method === "PUT")).toHaveLength(2);
  const [first, second] = await Promise.all(
    [SENT, `${IMAGES}/img_web_second`].map(async (path) => (await sent(`${path}/decisions`, "POST"))[0]),
  );
  expect(first?.body).toMatchObject({ rights_basis: "owned", alt_text: `${TITLE}, photo 4` });
  expect(second?.body).toMatchObject({ rights_basis: "owned", alt_text: "Téléviseur Télésahel 43TS, vu de dos" });
  expect(first?.idempotencyKey).not.toBe(second?.idempotencyKey);
  const [saved] = await sent(`${ENTRY}/draft`, "PUT");
  expect(saved?.body).toEqual({
    image_ids: ["img_telesahel_43ts_v2", "img_telesahel_43ts", "img_tv_43_a", "img_web_new", "img_web_second"],
    ready_for_review: false,
  });
  await expect(page.getByRole("region", { name: "Photos", exact: true }).getByRole("img")).toHaveCount(5);
  await accessible(page);
  await shoot(page, "S02-produit-cinq-photos");
});

test("S02 / Modifier les photos / ordre et retrait seuls: nothing is sent or approved, the list alone is saved and published; unchanged, the press only leads back", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, THREE);
  await page.goto(PHOTO);
  await expect(save(page)).toBeEnabled();
  await save(page).click();
  await expect(page).toHaveURL(`${BASE}${PRODUCT}`);
  expect(await commands()).toEqual([]);

  await page.goto(PHOTO);
  await expect(save(page)).toBeEnabled();
  await page.getByRole("button", { name: "Mettre en premier · photo 3" }).click();
  await remove(page, 2).click();
  await mock(context, { ...CHANGED, getStudioCatalogEntry: THREE.getStudioCatalogEntry });
  await resetSeen();
  await save(page).click();
  await inPlace(page);
  expect(await commands()).toEqual(ALL.slice(2));
  const [saved] = await sent(`${ENTRY}/draft`, "PUT");
  expect(saved?.body).toEqual({ image_ids: ["img_smart_tv_43", "img_telesahel_43ts_v2"], ready_for_review: false });
});

test("S02 / Modifier les photos / la dernière: a product keeps at least one, so taking it off says how it's withdrawn, and it can be taken back", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await page.goto(PHOTO);
  await expect(save(page)).toBeEnabled();
  await remove(page, 1).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(picker(page)).toBeFocused();
  await expect(page.getByText(/^Un produit garde au moins une photo/u)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Retirer de Mon Bro · Téléviseur Télésahel 43TS, vu de face" }),
  ).toHaveAttribute("href", `${REMOVAL}?photo=img_telesahel_43ts`);
  await save(page).click();
  await expect(page.getByText("Ajoutez au moins une photo.")).toBeVisible();
  await expect(picker(page)).toBeFocused();
  expect(await commands()).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-changer-les-photos-aucune", ["390", "1280"]);
  await folded(page, APPROVED).click();
  await page.getByRole("checkbox", { name: /^Téléviseur Télésahel 43TS, vu de face/u }).check();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText(/^Un produit garde au moins une photo/u)).toHaveCount(0);
});

test("S02 / Modifier les photos / au brouillon: its photos are the draft's, said so, and the press publishes them though none changed (ADR-082, ADR-084)", async ({
  page,
  context,
}) => {
  await pictures(page);
  const drafted = { ...WITH_PHOTO, getStudioCatalogImage: "example=web-photo-sent-made" } as const;
  await signedIn(context, { ...drafted, getStudioCatalogEntry: "example=web-entry-telesahel-photo-next" });
  await page.goto(PHOTO);
  await expect(save(page)).toBeEnabled();
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByText("Ces photos sont celles du brouillon, pas encore publiées.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-changer-les-photos-brouillon", ["390", "1280"]);
  await mock(context, { ...CHANGED, ...drafted, getStudioCatalogEntry: "example=web-entry-telesahel-photo-draft" });
  await resetSeen();
  await save(page).click();
  await inPlace(page);
  // Saved once more: the draft may name a photo withdrawn since, which only a save takes off it.
  expect(await commands()).toEqual(ALL.slice(2));
  const [saved] = await sent(`${ENTRY}/draft`, "PUT");
  expect(saved).toMatchObject({ ifMatch: '"5"', body: { image_ids: ["img_telesahel_43ts", "img_web_new"] } });
});

test("S02 / Modifier les photos / publication refusée: the draft holds the list, and still holds it once the page's has changed: said, never that nothing changed (T54)", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await filled(page, { ...CHANGED, publishCatalogEntry: "code=429, example=RATE_LIMITED" });
  await save(page).click();
  await expect(result(page)).toBeFocused();
  const stopped = page.locator("main").getByRole("alert");
  await expect(
    stopped.getByText("Ces changements sont dans le brouillon du produit, pas encore publiés."),
  ).toBeVisible();
  await expect(retry(page)).toBeEnabled();
  await remove(page, 2).click();
  await expect(
    stopped.getByText("La liste d’avant est dans le brouillon du produit, pas encore publiée."),
  ).toBeVisible();
  await expect(stopped).not.toContainText(/[Rr]ien n’a/u);
  await expect(save(page)).toBeEnabled();
  await expect(page.locator("main").getByRole("link", { name: "Voir le produit" })).toBeVisible();
});

test("S02 / Ajouter des photos: on a product never published they go in the draft, which the operator publishes; a general product takes some of one like it", async ({
  page,
  context,
}) => {
  await pictures(page);
  const none = { listStudioCatalogImages: "example=web-photos-none" } as const;
  await signedIn(context, { ...none, getStudioCatalogEntry: "example=web-entry-telesahel-32" });
  const product = "/catalogue/produits/var_telesahel_32ts";
  await page.goto(product);
  await page.getByRole("link", { name: "Ajouter des photos" }).click();
  await expect(title(page)).toHaveText("Ajouter des photos");
  await expect(page.getByText("Mon Bro montrera ces photos quand ce produit sera publié avec elles.")).toBeVisible();
  await expect(page.getByText(/^Mon Bro montre ces photos aussitôt/u)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await expect(save(page)).toBeEnabled();
  await picker(page).setInputFiles(await plainPhoto(page));
  await exact(page).check();
  await rights(page).selectOption({ label: "Mon Bro l’a prise" });
  await mock(context, {
    ...CHANGED,
    getStudioCatalogEntry: "example=web-entry-telesahel-32-photo",
    saveCatalogVersion: "example=web-telesahel-32-photo-saved",
  });
  await resetSeen();
  await save(page).click();
  const said = page.getByRole("status", { name: "Photos ajoutées au brouillon" });
  await expect(said).toContainText("Vérifiez le produit, puis publiez-le");
  expect(await commands()).toEqual([
    "POST /catalog-images",
    "POST /catalog-images/img_web_new/decisions",
    "PUT /catalog-entries/var_telesahel_32ts/draft",
  ]);
  await accessible(page);
  await shoot(page, "S02-photo-au-brouillon", ["390", "1280"]);

  // A general product is no exact article: its photos show one like it, once compared.
  await mock(context, { ...none, getStudioCatalogEntry: "example=web-entry-telesahel" });
  await page.goto("/catalogue/produits/prd_smart_tv_43/photo");
  await expect(save(page)).toBeEnabled();
  await picker(page).setInputFiles(await plainPhoto(page));
  await expect(page.getByRole("radio", { name: "Exactement ce produit" })).toHaveCount(0);
  await rights(page).selectOption({ label: "Mon Bro l’a prise" });
  await save(page).click();
  await expect(page.getByText("Cochez cette case une fois la comparaison faite.")).toBeVisible();
  const tick = page.getByRole("checkbox", { name: /^Un produit du même genre/u });
  await expect(tick).toBeFocused();
  await tick.check();
  await accessible(page);
  await shoot(page, "S02-ajouter-une-photo-produit-general", ["390", "1280"]);
});

test("S02 / Modifier les photos / envoi interrompu: the same press again under the same key, then on from the file that arrived (T54)", async ({
  page,
  context,
}) => {
  const requested = await pictures(page, [500]);
  await signedIn(context, WITH_PHOTO);
  await filled(page, { ...CHANGED, createStudioCatalogUpload: "code=502" });
  await save(page).click();
  await expect(result(page)).toHaveText("Photos pas encore en place");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Le service n’a pas répondu. Réessayez sans rien changer.")).toBeVisible();
  expect(requested.filter((r) => r.method === "PUT")).toHaveLength(0);

  await mock(context, CHANGED);
  await page.getByRole("button", { name: /^(?:Enregistrer les photos|Réessayer)$/u }).click();
  await expect(page.getByText("L’envoi des photos n’a pas abouti. Réessayez.")).toBeVisible();
  await expect(rights(page)).toHaveValue("owned");
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-envoi-interrompu", ["390", "1280"]);

  // It had arrived: the API says so under the same key, and the press goes on from there.
  await mock(context, { ...CHANGED, createStudioCatalogUpload: "example=web-photo-ticket-arrived" });
  await page.getByRole("button", { name: /^(?:Enregistrer les photos|Réessayer)$/u }).click();
  await inPlace(page);
  const keys = (await sent(IMAGES, "POST")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(3);
  expect(new Set(keys).size).toBe(1);
  expect(requested.filter((r) => r.method === "PUT")).toHaveLength(1);
});

test("S02 / Modifier les photos / sans réponse: it may be in place, so the list and its words stay as sent, and the same press ends it (T54)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  await filled(page, { ...CHANGED, publishCatalogEntry: "code=502" });
  await save(page).click();
  await expect(result(page)).toHaveText("Envoi sans réponse");
  await expect(result(page)).toBeFocused();
  // Nothing of what was sent can change, and the way out says where it leads.
  await expect(page.locator("main form").getByRole("link", { name: "Voir le produit" })).toHaveAttribute(
    "href",
    PRODUCT,
  );
  await expect(picker(page)).toBeDisabled();
  await expect(remove(page, 1)).toBeDisabled();
  await folded(page, APPROVED).click();
  await expect(page.getByRole("checkbox", { name: /^Téléviseur 43 pouces, vu de face/u })).toBeDisabled();
  await folded(page, APPROVED).click();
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

test("S02 / Modifier les photos / rôle refusé après un envoi sans réponse: the first may have been recorded, and that's said (T54)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  const answers = { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-to-review" } as const;
  await filled(page, { ...answers, decideCatalogImage: "wait=2, code=502" });
  await save(page).click();
  // Being sent: nothing of the form leads off the page.
  const form = page.locator("main form");
  await expect(form.getByRole("button", { name: "Annuler" })).toBeDisabled();
  await expect(form.getByRole("link")).toHaveCount(0);
  await expect(result(page)).toHaveText("Envoi sans réponse");
  // What was said of it goes again as it was sent.
  await expect(rights(page)).toBeDisabled();
  await expect(description(page)).toHaveAttribute("readonly", "");
  await mock(context, { ...answers, decideCatalogImage: "example=web-photo-approve-forbidden" });
  await retry(page).click();
  await expect(
    page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré."),
  ).toBeVisible();
  const decisions = await sent(`${SENT}/decisions`, "POST");
  expect(decisions).toHaveLength(2);
  expect(decisions[1]).toEqual(decisions[0]);
});

test("S02 / Modifier les photos / réponse perdue en route: Studio's own answer lost, nothing is done twice", async ({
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
  await save(page).click();
  await expect(result(page)).toHaveText("Envoi sans réponse");
  expect(await commands()).toEqual(ALL);
  await mock(context, { ...CHANGED, getStudioCatalogEntry: "example=web-entry-telesahel-photo-changed" });
  await retry(page).click();
  await inPlace(page);
  // Read again, the photo is on the product already: nothing more is sent.
  expect(await commands()).toEqual(ALL);
});

test("S02 / Modifier les photos / refus: a file moved or refused is said at its line; photos changed by someone else are never replaced unread; a role refused", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await filled(page);
  await unreadableOnce(page);
  await save(page).click();
  await expect(rows(page).nth(1)).toContainText("Ce fichier ne s’ouvre pas. Choisissez-en un autre.");
  await expect(remove(page, 2)).toBeFocused();
  expect(await commands()).toEqual([]);

  // The service's own check refuses the file.
  await filled(page, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-refused" });
  await save(page).click();
  await expect(rows(page).nth(1)).toContainText(/Cette photo est trop petite/u);
  await expect(remove(page, 2)).toBeFocused();
  expect(await commands()).toEqual(["POST /catalog-images"]);
  // Taken off, the rest may go.
  await remove(page, 2).click();
  await expect(rows(page)).toHaveCount(1);

  // Someone else changed the product's photos since the page read them: theirs stay, and are shown.
  await filled(page, { ...CHANGED, getStudioCatalogEntry: "example=web-entry-telesahel-photo-other" });
  await save(page).click();
  await expect(result(page)).toHaveText("Photos pas encore en place");
  await expect(page.getByText(/vient de changer les photos de ce produit/u)).toBeVisible();
  await expect(page.getByText("Les nouvelles photos sont enregistrées, mais pas encore sur ce produit.")).toBeVisible();
  expect((await commands()).filter((one) => one.startsWith("PUT"))).toEqual([]);
  await accessible(page);
  const theirs = page.locator("main").getByRole("alert").getByRole("img");
  await expect(theirs).toHaveAttribute("src", /\/img_telesahel_43ts_v2\/1\/160\.jpg$/u);
  await shoot(page, "S02-changer-la-photo-changee-entre-temps", ["390", "1280"]);
  // Seen, they may be replaced: the same photo, approved already and sent no more.
  await retry(page).click();
  await inPlace(page);
  expect(await commands()).toEqual(ALL);

  // The API refuses one of them on this product, without saying which.
  await filled(page, { ...CHANGED, saveCatalogVersion: "example=web-save-images" });
  await save(page).click();
  await expect(page.getByText(/^Une de ces photos ne peut plus aller sur ce produit/u)).toBeVisible();
  await expect(remove(page, 2)).toBeEnabled();

  for (const [operation, reference] of [
    ["createStudioCatalogUpload", "req_web_photo_forbidden"],
    ["decideCatalogImage", "req_web_photo_approve"],
  ] as const) {
    const example = operation === "decideCatalogImage" ? "web-photo-approve-forbidden" : "web-photo-ticket-forbidden";
    await filled(page, { ...CHANGED, [operation]: `example=${example}` });
    await save(page).click();
    await expect(result(page)).toBeFocused();
    await expect(page.getByText(`Référence ${reference}`)).toBeVisible();
  }

  // A role that can't: no way to them from the product's page, and their pages refused.
  await mock(context, { ...WITH_PHOTO, getStudioOverview: "example=web-support" });
  await page.goto(PRODUCT);
  await expect(title(page)).toHaveText(TITLE);
  await expect(page.getByRole("link", { name: "Modifier les photos" })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: /^Retirer/u, includeHidden: true })).toHaveCount(0);
  for (const path of [PHOTO, REMOVAL]) {
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
  }
});

test("S02 / Modifier les photos / une photo déjà approuvée: only those this product may take, found by their description past a few, put with one press", async ({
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
  await expect(save(page)).toBeEnabled();
  const [listed] = await sent(IMAGES);
  expect(listed?.path).toBe(`${IMAGES}?state=approved&limit=100`);
  nothingUnshown(await page.content());
  await folded(page, APPROVED).click();
  // Its own other photo and the looks; never one it shows already, nor another product's own.
  const choices = page.getByRole("group", { name: APPROVED });
  await expect(choices.getByRole("checkbox")).toHaveCount(6);
  await expect(choices).not.toContainText("Écranor");
  const search = page.getByRole("searchbox", { name: "Chercher parmi ces photos" });
  await search.fill("32 POUCES");
  await expect(choices.getByRole("checkbox")).toHaveCount(1);
  const look = choices.getByRole("checkbox", { name: /^Téléviseur 32 pouces, vu de face/u });
  await look.check();
  await expect(rows(page)).toHaveCount(2);
  // One taken stays in sight whatever is searched; and Enter sends nothing.
  await search.fill("zzz");
  await expect(choices).toContainText("Aucune photo ne correspond.");
  await expect(look).toBeChecked();
  await search.press("Enter");
  expect(await commands()).toEqual([]);
  // Unticked, it leaves the list, and the focus stays where it was pressed.
  await look.click();
  await expect(rows(page)).toHaveCount(1);
  await search.fill("telesahel");
  const its = choices.getByRole("checkbox", { name: /^Téléviseur Télésahel 43TS, vu de face/u });
  await its.check();
  await expect(rows(page).nth(1).locator("img")).toHaveAttribute("src", /\/img_telesahel_43ts_v2\/1\/160\.jpg$/u);
  // Approved already, nothing more is asked of it.
  await expect(rights(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-deja-approuvee");

  // One taken may be withdrawn instead, though no product shows it (cat §4.3).
  await choices.getByRole("link", { name: /^Retirer de Mon Bro/u }).click();
  await expect(title(page)).toHaveText("Retirer la photo de Mon Bro");
  await expect(square(page)).toHaveAttribute("src", /\/img_telesahel_43ts_v2\/1\/320\.jpg$/u);
  // Not this product's: nothing is said of it.
  await expect(page.locator(".page-head")).not.toContainText(TITLE);
  await expect(page.getByText(/^Mon Bro ne montrera plus/u)).toHaveCount(0);

  // Put with one press: approved already, it's neither sent nor approved again.
  await page.goto(PHOTO);
  await expect(save(page)).toBeEnabled();
  await folded(page, APPROVED).click();
  await its.check();
  await mock(context, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-made" });
  await resetSeen();
  await save(page).click();
  await inPlace(page);
  expect(await commands()).toEqual(ALL.slice(2));
  const [library] = await sent(`${ENTRY}/draft`, "PUT");
  // A draft marked for review loses the mark with its next save (ADR-073).
  expect(library?.body).toEqual({
    image_ids: ["img_telesahel_43ts", "img_telesahel_43ts_v2"],
    ready_for_review: false,
  });
});

// S02 / Photo retirée (cat §4.3; ADR-046; T54, T72): from the product's page, with the reason and the tick; one that got
// no answer sent again under the same key; the API's refusals.
const REVOCATIONS = `${SHOWN}/revocations`;
const REASON = "Droits de la photographie à vérifier.";
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif", exact: true });
const confirm = (page: Page) => page.getByRole("checkbox", { name: "Je confirme le retrait de cette photo." });
const withdraw = (page: Page) => page.getByRole("button", { name: "Retirer la photo", exact: true });

/** The withdrawal taken: the product, read again with its answer, no longer shows the photo. */
const WITHDRAWN = {
  ...WITH_PHOTO,
  getStudioCatalogEntry: "example=web-entry-telesahel-photo-withdrawn",
  getStudioCatalogImage: "example=web-photo-revoked-telesahel",
  revokeCatalogImage: "example=web-photo-revoke",
} as const;

async function toWithdraw(page: Page): Promise<void> {
  await page.goto(REMOVAL);
  await scripted(page, "#field-confirm");
  await reason(page).fill(REASON);
  await confirm(page).check();
}

test("S02 / Retirer la photo: from the product's page, with a reason and a tick; the product shows none, and may take another (T54, T72)", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await page.goto(PRODUCT);
  await folded(page, "Ce que Mon Bro a noté").click();
  await page.getByRole("link", { name: /^Retirer de Mon Bro/u }).click();
  await expect(title(page)).toHaveText("Retirer la photo de Mon Bro");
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
  await mock(context, WITHDRAWN);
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
  await expect(page.getByRole("link", { name: "Ajouter des photos" })).toHaveAttribute("href", PHOTO);
  await expect(page.getByRole("link", { name: "Voir le produit" })).toHaveAttribute("href", PRODUCT);
  nothingUnshown(await page.content());
  await accessible(page);
  await shoot(page, "S02-photo-retiree", ["390", "1280"]);
  // Nor does the browser's own way back show it any more.
  await page.goBack();
  await expect(page).toHaveURL(`${BASE}${PRODUCT}`);
  await expect(page.getByRole("region", { name: "Photos", exact: true })).toContainText(
    "Ce produit n’a plus de photo depuis un retrait.",
  );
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
  await mock(context, WITHDRAWN);
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo retirée");
  await expect(page.locator(".page-head")).toContainText(TITLE);
  await expect(page.getByRole("link", { name: "Ajouter des photos" })).toBeVisible();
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
  await expect(page.getByRole("link", { name: "Ajouter des photos" })).toHaveAttribute("href", PHOTO);
  const left = page.getByRole("region", { name: "Elle a été retirée de ces autres produits" });
  await expect(left.getByRole("listitem")).toHaveCount(1);
  await expect(left.getByRole("link", { name: "Écranor 43EX1 · 43 pouces" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_ecranor_43ex1",
  );
  await accessible(page);
  await shoot(page, "S02-photo-retiree-plusieurs-produits", ["390", "1280"]);
});

test("S02 / Retirer la photo / une de plusieurs: the others stay, so the product isn't said to be without one, nor asked for another", async ({
  page,
  context,
}) => {
  await pictures(page);
  await signedIn(context, { ...THREE, revokeCatalogImage: "example=web-photo-revoke" });
  await toWithdraw(page);
  await expect(page.getByText(/^Mon Bro ne montrera plus de photo de ce produit/u)).toHaveCount(0);
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo retirée");
  await expect(page.getByRole("link", { name: "Ajouter des photos" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Voir le produit" })).toHaveAttribute("href", PRODUCT);
});

test("S02 / Les photos d'un produit / d'autres au brouillon: those buyers see stay the product's, the draft's are said under them, and each is withdrawn by its own link (cat §4.3; T64)", async ({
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
  const photo = page.getByRole("region", { name: "Photos", exact: true });
  await expect(photo.getByRole("img").first()).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/320\.jpg$/u);
  await expect(photo).toContainText("Exactement ce produit");
  await expect(photo).toContainText("Dans le brouillon, à publier");
  const next = photo.getByRole("listitem").getByRole("img");
  await expect(next).toHaveCount(2);
  await expect(next.nth(1)).toHaveAttribute("src", /\/img_web_new\/1\/160\.jpg$/u);
  await accessible(page);
  await shoot(page, "S02-produit-nouvelle-photo");
  await folded(page, "Ce que Mon Bro a noté").click();
  const withdrawals = photo.getByRole("link", { name: /^Retirer de Mon Bro/u });
  await expect(withdrawals).toHaveCount(2);
  await expect(withdrawals.nth(0)).toHaveAttribute("href", `${REMOVAL}?photo=img_telesahel_43ts`);
  await expect(withdrawals.nth(1)).toHaveAttribute("href", `${REMOVAL}?photo=img_web_new`);
  await withdrawals.nth(1).click();
  await expect(title(page)).toHaveText("Retirer la photo de Mon Bro");
  await expect(square(page)).toHaveAttribute("src", /\/img_web_new\/1\/320\.jpg$/u);
  // Buyers keep the photo they see.
  await expect(page.getByText(/^Un retrait ne s’annule pas/u)).toBeVisible();
  await expect(page.getByText(/^Mon Bro ne montrera plus/u)).toHaveCount(0);
  // Without a photo named, the one buyers see is the one to withdraw, and the address names it from then on.
  await page.goto(REMOVAL);
  await expect(page).toHaveURL(`${BASE}${REMOVAL}?photo=img_telesahel_43ts`);
  await expect(square(page)).toHaveAttribute("src", /\/img_telesahel_43ts\/1\/320\.jpg$/u);
  await expect(page.getByText(/^Mon Bro ne montrera plus de photo de ce produit/u)).toBeVisible();

  // The draft's withdrawn since.
  await mock(context, {
    ...both,
    getStudioCatalogEntry: "example=web-entry-telesahel-photo-next-withdrawn",
    getStudioCatalogImage: "example=web-photo-sent-revoked",
  });
  await page.goto(PRODUCT);
  await expect(photo).toContainText("Le brouillon n’a plus de photo depuis un retrait.");
  await expect(photo.getByRole("img")).toHaveCount(1);
  await expect(photo.getByRole("link", { name: "Ajouter des photos" })).toBeVisible();
});

test("S02 / Modifier les photos / d'autres fichiers: what was said of the last ones says nothing of those chosen once they're gone (T71)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  await filled(page, WITH_PHOTO);
  await description(page).fill("Téléviseur Télésahel 43TS, vu de face");
  // A second one takes what's said once, but the comparison is made again; its description is its own.
  const another = await plainPhoto(page, { name: "autre.jpg" });
  await picker(page).setInputFiles(another);
  await expect(rows(page)).toHaveCount(3);
  await expect(rights(page)).toHaveValue("owned");
  await expect(exact(page)).not.toBeChecked();
  await expect(description(page)).toHaveValue("Téléviseur Télésahel 43TS, vu de face");
  await expect(description(page, 3)).toHaveValue(`${TITLE}, photo 3`);
  // Never the same words as another: one typed by hand stays that photo's alone.
  await description(page).fill(`${TITLE}, photo 3`);
  await expect(description(page, 3)).toHaveValue(`${TITLE}, photo 4`);
  await remove(page, 3).click();
  await remove(page, 2).click();
  await picker(page).setInputFiles(await plainPhoto(page));
  await expect(exact(page)).not.toBeChecked();
  await expect(rights(page)).toHaveValue("");
  await expect(description(page)).toHaveValue(`${TITLE}, photo 2`);
});

test("S02 / Modifier les photos / un des fichiers refusé: it alone is said and taken off, the other goes on under its own key, sent once (T54)", async ({
  page,
  context,
}) => {
  const requested = await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await page.goto(PHOTO);
  await expect(save(page)).toBeEnabled();
  await picker(page).setInputFiles([
    await plainPhoto(page, { name: "a.jpg" }),
    await plainPhoto(page, { name: "b.jpg" }),
  ]);
  await exact(page).check();
  await rights(page).selectOption({ label: "Mon Bro les a prises" });
  const two = { ...CHANGED, createStudioCatalogUpload: "example=web-photo-ticket-two" } as const;
  await mock(context, { ...two, getStudioCatalogImage: "example=web-photos-two-one-refused" });
  await resetSeen();
  await save(page).click();
  await expect(rows(page).nth(2)).toContainText(/Cette photo est trop petite/u);
  await expect(remove(page, 3)).toBeFocused();
  // The other is approved: what was said of it no longer changes, and it's listed as such.
  await expect(rows(page).nth(1)).toContainText("Exactement ce produit");
  await expect(description(page)).toHaveCount(0);
  expect((await commands()).filter((one) => one.startsWith("PUT"))).toEqual([]);
  // Taken off, it's offered back among those approved, and is the same photo.
  await remove(page, 2).click();
  await folded(page, APPROVED).click();
  const back = page.getByRole("checkbox", { name: new RegExp(`^${TITLE}, photo 2`, "u") });
  await expect(back).not.toBeChecked();
  await back.check();
  await expect(rows(page).nth(2).getByRole("img", { name: "Photo 3, choisie" })).toBeVisible();
  await expect(rows(page).nth(1)).toContainText(/Cette photo est trop petite/u);
  await folded(page, APPROVED).click();
  await accessible(page);
  await shoot(page, "S02-changer-les-photos-une-refusee", ["390", "1280"]);
  await remove(page, 2).click();
  await mock(context, { ...two, getStudioCatalogImage: "example=web-photo-sent-made" });
  await retry(page).click();
  await inPlace(page);
  expect(await commands()).toEqual(["POST /catalog-images", ...ALL]);
  expect(requested.filter((r) => r.method === "PUT")).toHaveLength(2);
});

test("S02 / Modifier les photos / tailles pas prêtes: the product names the photos only once buyers can see them; the press takes up there (cat §4.2)", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await pictures(page);
  await signedIn(context, WITH_PHOTO);
  await filled(page, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-unmade" });
  await save(page).click();
  await expect.poll(async () => (await sent(`${SENT}/decisions`, "POST")).length).toBe(1);
  await expect(async () => {
    await page.clock.fastForward(31_000);
    await expect(result(page)).toHaveText("Photos pas encore en place", { timeout: 500 });
  }).toPass();
  await expect(page.getByText(/^Les photos sont arrivées, et Mon Bro les prépare encore/u)).toBeVisible();
  await expect(page.getByText("Les nouvelles photos sont enregistrées, mais pas encore sur ce produit.")).toBeVisible();
  expect(await commands()).toEqual(ALL.slice(0, 2));
  // Approved: what was said of it stays, and others may still be added.
  await expect(rights(page)).toHaveCount(0);
  await expect(rows(page).nth(1)).toContainText(`${TITLE}, photo 2`);
  await expect(page.getByRole("img", { name: "Photo 2, choisie" })).toBeVisible();
  await expect(picker(page)).toBeEnabled();
  await accessible(page);
  await shoot(page, "S02-changer-la-photo-en-preparation", ["390", "1280"]);
  await mock(context, { ...CHANGED, getStudioCatalogImage: "example=web-photo-sent-made" });
  await retry(page).click();
  await inPlace(page);
  expect(await commands()).toEqual(ALL);
});

test("S02 / Modifier les photos / photos approuvées illisibles, ou trop nombreuses: said in their place, and a file still goes", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { ...WITH_PHOTO, listStudioCatalogImages: "code=502" });
  await page.goto(PHOTO);
  await folded(page, APPROVED).click();
  await expect(page.getByText("Les photos déjà approuvées ne répondent pas pour le moment.")).toBeVisible();
  await expect(picker(page)).toBeEnabled();
  await mock(context, { ...WITH_PHOTO, listStudioCatalogImages: "example=web-photos-approved-more" });
  await page.goto(PHOTO);
  await folded(page, APPROVED).click();
  await expect(page.getByText("Les 100 plus récentes.")).toBeVisible();
});

test("S02 / Modifier les photos / envoi sans réponse, puis refusé: the first may have been recorded, and that's said (T54)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  await filled(page, { ...CHANGED, createStudioCatalogUpload: "code=502" });
  await save(page).click();
  await expect(result(page)).toHaveText("Photos pas encore en place");
  await mock(context, { ...CHANGED, createStudioCatalogUpload: "example=web-photo-ticket-forbidden" });
  await save(page).click();
  await expect(page.getByText("Référence req_web_photo_forbidden")).toBeVisible();
  await expect(
    page.getByText("Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré."),
  ).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Voir le produit" })).toHaveAttribute("href", PRODUCT);

  // A role lost once the photo is approved: how far it came is said.
  await filled(page, { ...CHANGED, saveCatalogVersion: "example=web-save-forbidden" });
  await save(page).click();
  await expect(result(page)).toBeVisible();
  await expect(page.getByText("Les nouvelles photos sont enregistrées, mais pas encore sur ce produit.")).toBeVisible();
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

test("S02 / Modifier les photos / connexion perdue: Studio's answer that never comes says so, and the press works again", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, WITH_PHOTO);
  await filled(page);
  await dropAnswers(page, { arrived: false });
  await save(page).click();
  await expect(result(page)).toHaveText("Photos pas encore en place");
  await page.getByRole("button", { name: /^(?:Enregistrer les photos|Réessayer)$/u }).click();
  await inPlace(page);
  expect(await commands()).toEqual(ALL);
});
