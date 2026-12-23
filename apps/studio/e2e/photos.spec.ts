// S02 / Photothèque against the contract's mock (studio §6.4; cat §4.1, §4.2, §4.3; ADR-046; T9, T14,
// T15, T54, T71): the library by state, paged by the API's cursor, with its two empty states; an
// upload, the file put by the browser at the ticket's URL with exactly its headers, retried under the
// same key; a photo in each state; a checked one reviewed from its original, approved as exact (the
// product found by its words) or refused, and the decision's refusals; an approved one withdrawn. The
// storage origin is a test host (playwright.config.ts's SUPABASE_URL) that this file answers itself,
// with no picture: a public derivative's request is answered 404, so the page's `img` shows its alt
// text, and the test reads where it asked; an original to review, one transparent pixel, so the browser
// has something to draw and the decision opens (or 404, where the original can't be shown).
import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
  fact,
  mock,
  notTaken,
  plant,
  refusedInDoubt,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";
import { ORIGINAL, STORAGE, UPLOAD } from "./photo-fixtures.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TOKEN = "mock-access-token-studio";
const LIBRARY = "/v1/studio/catalog-images";
const IMAGE = "/v1/studio/catalog-images/img_telesahel_43ts";
const SHARED = "/v1/studio/catalog-images/img_smart_tv_43";

/** What reached the storage host: each request, its method, headers and body. */
interface StorageSeen {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly bytes: number;
}

/** One transparent pixel, as a PNG: something to draw, and no picture. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

/** Answers the storage host: a `PUT` with `putStatus` (200 unless said); an original signed for
 * review, the pixel (or 404 with `originals: 404`); anything else 404, so no picture is ever served. */
async function storage(
  context: BrowserContext,
  putStatuses: number[] = [],
  { originals = 200 }: { readonly originals?: 200 | 404 } = {},
): Promise<StorageSeen[]> {
  const seen: StorageSeen[] = [];
  await context.route(`${STORAGE}/**`, async (route) => {
    const request = route.request();
    seen.push({
      method: request.method(),
      url: request.url(),
      headers: await request.allHeaders(),
      bytes: request.postDataBuffer()?.length ?? 0,
    });
    const signed = new URL(request.url()).pathname.startsWith("/storage/v1/object/sign/");
    if (request.method() === "GET" && signed && originals === 200) {
      await route.fulfill({ status: 200, headers: { "content-type": "image/png" }, body: PIXEL });
      return;
    }
    const status = request.method() === "PUT" ? (putStatuses.shift() ?? 200) : 404;
    await route.fulfill({
      status,
      headers: { "access-control-allow-origin": BASE, "content-type": "application/json" },
      body: "{}",
    });
  });
  return seen;
}

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const queryOf = (path: string) => Object.fromEntries(new URLSearchParams(path.split("?")[1] ?? ""));
const rows = (page: Page) => page.getByRole("table", { name: "Photos du catalogue" }).locator("tbody tr");
/** The list's filter, as a computer shows it. */
const state = (page: Page) => page.locator(".filters-wide").getByRole("combobox", { name: "État" });
/** One of the two decisions, closed until it's chosen. */
const row = (page: Page, name: string) => page.locator("details.action > summary").filter({ hasText: name });
const approve = (page: Page) => page.getByRole("button", { name: "Approuver la photo" });
const reject = (page: Page) => page.getByRole("button", { name: "Refuser la photo" });
const identity = (page: Page) =>
  page.getByRole("checkbox", { name: /^J’ai comparé la photo au produit\s: elle correspond\.$/u });
const exact = (page: Page) => page.getByRole("radio", { name: /^Ce produit lui-même \(exacte\)/u });
const representative = (page: Page) =>
  page.getByRole("radio", { name: /^Un produit du même genre \(représentative\)/u });
const withdraw = (page: Page) => page.getByRole("button", { name: "Retirer la photo" });
const confirm = (page: Page) => page.getByRole("checkbox", { name: "Je confirme le retrait de cette photo." });
const result = (page: Page) => page.locator("#result-title");

/** Nothing of an answer the page doesn't show reaches its HTML (T9): the operators' ids, an image's
 * checksum before its record shows it, the upload's id and its signed URL. */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await page.content();
  for (const hidden of ["usr_founder", "9b1d3f5a7c9e1b3d", "upl_studio_img_web_new", "token=web-upload"]) {
    expect(html).not.toContain(hidden);
  }
}

/** The approved images a revocation's page and the editor read reach the browser as their id, kind,
 * entry and smallest derivative only (T9): never a checksum (the four images' own), a read URL or an
 * operator's id, in the page or in a server action's answer. */
function nothingOfTheLibrary(text: string): void {
  for (const hidden of [
    "usr_founder",
    "9b1d3f5a7c9e1b3d",
    "3f0a9c1e5b7d2f4a",
    "1d3f5a7c9e1b3d5f",
    "5b7d2f4a6c8e0b1d",
    "/storage/v1/object/sign/",
  ]) {
    expect(text).not.toContain(hidden);
  }
}

test("S02 / Photothèque: every photo, newest first, by state and by page; the CSP names the storage origin alone (studio §6.4)", async ({
  page,
  context,
}) => {
  const requested = await storage(context);
  await signedIn(context, { listStudioCatalogImages: "example=web-photos" });
  const answer = await page.goto("/catalogue/photos");
  await expect(title(page)).toHaveText("Photothèque");
  // The one storage origin, for images and the upload's PUT, and nothing else (T14, T15).
  const csp = answer?.headers()["content-security-policy"] ?? "";
  expect(csp).toContain(`img-src 'self' ${STORAGE}/storage/v1/object/public/ ${STORAGE}/storage/v1/object/sign/;`);
  expect(csp).toContain(`connect-src 'self' ${STORAGE}/storage/v1/object/upload/sign/;`);
  expect(csp).toContain("default-src 'self';");
  await standsIn(page, "Catalogue", { tab: "Photothèque" });
  await expect(state(page)).toHaveValue("");
  const [listed] = await sent(LIBRARY);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({});
  await expect(rows(page)).toHaveText([
    /^Aucun produit\s*Envoi en cours\s*2\s+décembre à 08:10\s*Ouvrir/u,
    /^Aucun produit\s*Vérification en cours/u,
    /^Aucun produit\s*À vérifier/u,
    /^Aucun produit\s*Fichier refusé/u,
    // Revoked: its kind kept, its derivatives withdrawn.
    /^Écranor 43EX1 · 43 pouces\s*exacte\s*Retirée/u,
    /^Smart TV 43 pouces\s*représentative\s*Approuvée/u,
  ]);
  // Approved alone: its smallest derivative from the storage origin, with its alt text (T71).
  await expect(rows(page).getByRole("img")).toHaveCount(1);
  const thumb = rows(page).nth(5).getByRole("img", { name: "Téléviseur 43 pouces, vu de face" });
  await expect(thumb).toHaveAttribute(
    "src",
    `${STORAGE}/storage/v1/object/public/monbro-public/catalog/img_smart_tv_43/1/160.jpg`,
  );
  // Loaded lazily, once on screen.
  await thumb.scrollIntoViewIfNeeded();
  await expect
    .poll(() => requested.filter((r) => r.url.endsWith("/img_smart_tv_43/1/160.jpg")).length)
    .toBeGreaterThan(0);
  // No referrer and no cookie leave for storage.
  for (const request of requested) {
    expect(request.headers["referer"]).toBeUndefined();
    expect(request.headers["cookie"]).toBeUndefined();
  }
  await expect(
    page.getByRole("link", {
      name: /^Ouvrir la photo de Écranor 43EX1 · 43 pouces, envoyée le 1er\s+décembre à 09:50$/u,
    }),
  ).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Ajouter une photo" })).toHaveAttribute(
    "href",
    "/catalogue/photos/nouvelle",
  );
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S02-phototheque");

  // Pages follow the API's cursor, opaque to Studio.
  await mock(context, { listStudioCatalogImages: "example=web-photos-last" });
  await page.getByRole("link", { name: "Page suivante" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos?curseur=web-photos-2`);
  await expect(rows(page)).toHaveCount(1);
  expect(queryOf((await sent(LIBRARY)).at(-1)?.path ?? "")).toEqual({ cursor: "web-photos-2" });
  await expect(page.getByRole("link", { name: "Première page" })).toHaveAttribute("href", "/catalogue/photos");

  // One state: the API is asked for it, and a photo opened from there leads back to it.
  await mock(context, {
    listStudioCatalogImages: "example=web-photos-to-review",
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=web-photo-original",
  });
  await state(page).selectOption({ label: "À vérifier" });
  await page.locator(".filters-wide").getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos?etat=to_review`);
  await expect(state(page)).toHaveValue("to_review");
  expect(queryOf((await sent(LIBRARY)).at(-1)?.path ?? "")).toEqual({ state: "to_review" });
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("link", { name: /^Ouvrir /u }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/img_telesahel_43ts?etat=to_review`);
  await expect(wayBack(page)).toHaveText("Retour\u00a0: Photothèque");
  await expect(wayBack(page)).toHaveAttribute("href", "/catalogue/photos?etat=to_review");
});

test("S02 / Photothèque / vide and aucun résultat: an empty library, apart from nothing in one state; a page no longer there is the first", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioCatalogImages: "example=web-photos-empty" });
  await page.goto("/catalogue/photos");
  await expect(page.getByRole("heading", { name: "Aucune photo", exact: true })).toBeVisible();
  await expect(
    page.getByText(/^Ajoutez une première photo\s: elle reste privée jusqu’à son approbation\.$/u),
  ).toBeVisible();
  // Nothing to filter, and one way to add the first photo.
  await expect(page.locator(".filters")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ajouter une photo" })).toHaveCount(1);
  await accessible(page);
  await shoot(page, "S02-phototheque-vide", ["390", "1280"]);

  await page.goto("/catalogue/photos?etat=approved");
  await expect(page.getByRole("heading", { name: "Aucune photo dans cet état" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/catalogue/photos");
  await accessible(page);
  await shoot(page, "S02-phototheque-aucun-resultat", ["390", "1280"]);

  // The last photos of a page decided since: the first page, with the same filter.
  await page.goto("/catalogue/photos?etat=approved&curseur=web-photos-2");
  await expect(page).toHaveURL(`${BASE}/catalogue/photos?etat=approved`);
});

const JPEG = { name: "telesahel-43ts.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture, only bytes") };

test("S02 / Ajouter une photo: the file put once at the ticket's URL with exactly its headers, then the image's check (T15, T54)", async ({
  page,
  context,
}) => {
  const requested = await storage(context);
  await signedIn(context, {
    createStudioCatalogUpload: "example=web-photo-ticket",
    getStudioCatalogImage: "example=web-photo-uploading",
  });
  await page.goto("/catalogue/photos/nouvelle");
  await expect(title(page)).toHaveText("Ajouter une photo");
  const send = page.getByRole("button", { name: "Envoyer la photo" });
  await expect(send).toBeEnabled();
  // The browser's field speaks French through its button and its file's name.
  const control = page.locator(".file-control");
  await expect(control).toContainText(/Choisir un fichier.*Aucun fichier choisi/su);
  await expect(page.locator("#field-file")).toHaveAccessibleName("Photo Choisir un fichier");
  await accessible(page);
  await shoot(page, "S02-ajouter-une-photo", ["390", "1280"]);

  // No file, then a type the library doesn't take: said, and nothing asked.
  await send.click();
  await expect(page.getByText("Choisissez un fichier.")).toBeVisible();
  await expect(page.getByLabel(/^Photo/u)).toBeFocused();
  // A field to fill, never the dashed box of what a schema's published version fixes.
  await expect(page.locator(".file-control")).toHaveCSS("border-style", "solid");
  await shoot(page, "S02-ajouter-une-photo-sans-fichier");
  await page.getByLabel(/^Photo/u).setInputFiles({ ...JPEG, name: "x.gif", mimeType: "image/gif" });
  await send.click();
  await expect(page.getByText("Ce type de fichier n’est pas accepté : JPEG, PNG ou WebP.")).toBeVisible();
  expect(await sent(LIBRARY, "POST")).toHaveLength(0);

  await page.getByLabel(/^Photo/u).setInputFiles(JPEG);
  await expect(control).toContainText("telesahel-43ts.jpg");
  await expect(control).not.toContainText("Aucun fichier choisi");
  await send.click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/img_web_new`);
  await expect(page.getByText(/^Le fichier n’est pas encore arrivé\./u)).toBeVisible();
  const [asked] = await sent(LIBRARY, "POST");
  expect(asked).toMatchObject({ bearer: TOKEN, body: { content_type: "image/jpeg", byte_size: JPEG.buffer.length } });
  expect(asked?.idempotencyKey).toMatch(UUID);
  const puts = requested.filter((r) => r.method === "PUT");
  expect(puts).toHaveLength(1);
  expect(puts[0]?.url).toBe(UPLOAD);
  expect(puts[0]?.headers["content-type"]).toBe("image/jpeg");
  expect(puts[0]?.headers["cache-control"]).toBe("no-store");
  expect(puts[0]?.headers["cookie"]).toBeUndefined();
  expect(puts[0]?.headers["referer"]).toBeUndefined();
  expect(puts[0]?.headers["authorization"]).toBeUndefined();
  expect(puts[0]?.bytes).toBe(JPEG.buffer.length);
  await nothingUnshown(page);
});

test("S02 / Ajouter une photo / envoi interrompu: the retry asks again under the same key, then goes to the image once its file arrived", async ({
  page,
  context,
}) => {
  const requested = await storage(context, [500, 503]);
  await signedIn(context, {
    createStudioCatalogUpload: "example=web-photo-ticket",
    getStudioCatalogImage: "example=web-photo-checking",
  });
  await page.goto("/catalogue/photos/nouvelle");
  await page.getByLabel(/^Photo/u).setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Fichier non envoyé");
  await expect(result(page)).toBeFocused();
  // The file it will send again stays named.
  await expect(page.locator(".fieldbox > .code")).toHaveText("telesahel-43ts.jpg");
  await expect(page.locator(".file-control")).toBeHidden();
  await expect(page.getByRole("link", { name: "Voir la photo en attente" })).toHaveAttribute(
    "href",
    "/catalogue/photos/img_web_new",
  );
  await accessible(page);
  await shoot(page, "S02-ajouter-une-photo-interrompue", ["390", "1280"]);

  // Again: the same key, a fresh URL, storage refuses once more.
  await page.getByRole("button", { name: "Réessayer l’envoi" }).click();
  await expect.poll(async () => (await sent(LIBRARY, "POST")).length).toBe(2);
  await expect(result(page)).toHaveText("Fichier non envoyé");
  // The file arrived meanwhile, from the first try whose answer was lost: the image's page.
  await mock(context, {
    createStudioCatalogUpload: "example=web-photo-ticket-arrived",
    getStudioCatalogImage: "example=web-photo-checking",
  });
  await page.getByRole("button", { name: "Réessayer l’envoi" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/img_web_new`);
  await expect(page.getByText("Mon Bro vérifie le fichier. Actualisez dans un instant.")).toBeVisible();
  const keys = (await sent(LIBRARY, "POST")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(3);
  expect(new Set(keys).size).toBe(1);
  expect(requested.filter((r) => r.method === "PUT")).toHaveLength(2);
});

test("S02 / Ajouter une photo / envoi peut-être préparé: no answer, then the same file under the same key makes one image", async ({
  page,
  context,
}) => {
  const requested = await storage(context);
  await signedIn(context, { createStudioCatalogUpload: "code=502" });
  await page.goto("/catalogue/photos/nouvelle");
  await expect(page.getByRole("button", { name: "Envoyer la photo" })).toBeEnabled();
  await page.getByLabel(/^Photo/u).setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Envoi peut-être préparé");
  await expect(result(page)).toBeFocused();
  expect(requested).toHaveLength(0);
  await mock(context, {
    createStudioCatalogUpload: "example=web-photo-ticket",
    getStudioCatalogImage: "example=web-photo-checking",
  });
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/img_web_new`);
  const keys = (await sent(LIBRARY, "POST")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  expect(requested.filter((r) => r.method === "PUT")).toHaveLength(1);
});

test("S02 / Ajouter une photo / refus après un envoi sans réponse: another file refused says the first may have made an image, never that nothing changed", async ({
  page,
  context,
}) => {
  const requested = await storage(context);
  await signedIn(context, { createStudioCatalogUpload: "code=502" });
  await page.goto("/catalogue/photos/nouvelle");
  await expect(page.getByRole("button", { name: "Envoyer la photo" })).toBeEnabled();
  await page.getByLabel(/^Photo/u).setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Envoi peut-être préparé");
  // Another file: another key, so the first stays in doubt whatever this one's answer.
  await mock(context, { createStudioCatalogUpload: "code=422, example=INVALID_REQUEST" });
  await page
    .getByLabel(/^Photo/u)
    .setInputFiles({ ...JPEG, name: "autre.jpg", buffer: Buffer.from("other bytes, still no picture") });
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Envoi non préparé");
  await expect(result(page)).toBeFocused();
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const keys = (await sent(LIBRARY, "POST")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
  expect(requested).toHaveLength(0);
  await shoot(page, "S02-ajouter-une-photo-refus-apres-doute", ["390", "1280"]);
});

test("S02 / Ajouter une photo / réponse perdue en route: the first key comes with the page, so the retry sends it again", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, {
    createStudioCatalogUpload: "example=web-photo-ticket",
    getStudioCatalogImage: "example=web-photo-checking",
  });
  await page.goto("/catalogue/photos/nouvelle");
  await expect(page.getByRole("button", { name: "Envoyer la photo" })).toBeEnabled();
  // Studio's server asks the API, but its answer never reaches the page.
  let lost = false;
  await page.route(
    (url) => url.pathname === "/catalogue/photos/nouvelle",
    async (route) => {
      if (route.request().method() !== "POST" || lost) {
        await route.fallback();
        return;
      }
      lost = true;
      await route.fetch();
      await route.abort("connectionreset");
    },
  );
  await page.getByLabel(/^Photo/u).setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Envoi peut-être préparé");
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/img_web_new`);
  const keys = (await sent(LIBRARY, "POST")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
});

test("S02 / Ajouter une photo / réponse perdue, puis un autre fichier refusé: the lost send stays in doubt, and the other file goes under a new key", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { createStudioCatalogUpload: "example=web-photo-ticket" });
  await page.goto("/catalogue/photos/nouvelle");
  await expect(page.getByRole("button", { name: "Envoyer la photo" })).toBeEnabled();
  let lost = false;
  await page.route(
    (url) => url.pathname === "/catalogue/photos/nouvelle",
    async (route) => {
      if (route.request().method() !== "POST" || lost) {
        await route.fallback();
        return;
      }
      lost = true;
      await route.fetch();
      await route.abort("connectionreset");
    },
  );
  await page.getByLabel(/^Photo/u).setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Envoi peut-être préparé");
  await mock(context, { createStudioCatalogUpload: "code=422, example=INVALID_REQUEST" });
  await page
    .getByLabel(/^Photo/u)
    .setInputFiles({ ...JPEG, name: "autre.jpg", buffer: Buffer.from("other bytes, still no picture") });
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Envoi non préparé");
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const keys = (await sent(LIBRARY, "POST")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(2);
  expect(keys[1]).toMatch(UUID);
  expect(keys[1]).not.toBe(keys[0]);
});

test("S02 / Ajouter une photo / retour arrière: the page shown again from the history makes a new key, so the next file is never the last one's", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, {
    createStudioCatalogUpload: "example=web-photo-ticket",
    getStudioCatalogImage: "example=web-photo-checking",
  });
  await page.goto("/catalogue/photos/nouvelle");
  await expect(page.getByRole("button", { name: "Envoyer la photo" })).toBeEnabled();
  await page.getByLabel(/^Photo/u).setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/img_web_new`);
  await page.goBack();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/nouvelle`);
  await expect(page.getByRole("button", { name: "Envoyer la photo" })).toBeEnabled();
  await page
    .getByLabel(/^Photo/u)
    .setInputFiles({ ...JPEG, name: "autre.jpg", buffer: Buffer.from("other bytes, still no picture") });
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect.poll(async () => (await sent(LIBRARY, "POST")).length).toBe(2);
  const keys = (await sent(LIBRARY, "POST")).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toMatch(UUID);
  expect(keys[1]).not.toBe(keys[0]);
});

test("S02 / Ajouter une photo / refusé: a role that can't upload reads why, and nothing is put", async ({
  page,
  context,
}) => {
  const requested = await storage(context);
  await signedIn(context, { createStudioCatalogUpload: "example=web-photo-ticket-forbidden" });
  await page.goto("/catalogue/photos/nouvelle");
  await page.getByLabel(/^Photo/u).setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Référence req_web_photo_forbidden")).toBeVisible();
  expect(requested).toHaveLength(0);
});

test("S02 / Une photo à vérifier: the original reviewed in squares, the product found by its words, approved as exact (cat §4.2; T14, T54, T71)", async ({
  page,
  context,
}) => {
  const requested = await storage(context);
  await signedIn(context, {
    getStudioCatalogImage: "example=web-photo-to-review-then-approved",
    createCatalogImageReadUrl: "example=web-photo-original",
    listStudioCatalog: "example=web-photo-variants",
    decideCatalogImage: "example=web-photo-approve-exact",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts?etat=to_review");
  await expect(title(page)).toHaveText("Photo sans produit");
  await expect(page.locator(".head-line")).toHaveText("À vérifier");
  // The original, issued for this operator at this read, from the storage origin alone (T14).
  expect(await sent(`${IMAGE}/read-urls`, "POST")).toHaveLength(1);
  const previews = page.locator(".previewsquare img");
  await expect(previews).toHaveCount(3);
  for (const index of [0, 1, 2]) await expect(previews.nth(index)).toHaveAttribute("src", ORIGINAL);
  await expect(page.getByRole("img", { name: "Photo à vérifier" })).toBeVisible();
  await expect(page.getByText(/^Lien valable jusqu’au 2\s+décembre à 08:44\.$/u)).toBeVisible();
  await expect(fact(page, "Dimensions")).toHaveText(/^1\s400 × 1\s400 pixels$/u);
  await expect(fact(page, "Envoyée")).toHaveText(/^Ben · 2\s+décembre à 08:10$/u);
  await expect.poll(() => requested.filter((r) => r.url === ORIGINAL).length).toBeGreaterThan(0);
  for (const request of requested) expect(request.headers["referer"]).toBeUndefined();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S02-photo-a-verifier");

  // Two decisions, each closed until it's chosen, one open at a time.
  await expect(approve(page)).toBeHidden();
  await row(page, "Refuser la photo").click();
  await expect(reject(page)).toBeVisible();
  await row(page, "Approuver la photo").click();
  await expect(reject(page)).toBeHidden();
  // It opens once the browser has drawn the original.
  await expect(approve(page)).toBeEnabled();
  await expect(page.getByText("Les boutons s’activent une fois la photo affichée.")).toHaveCount(0);
  // Nothing chosen: each field the approval needs is said, the first focused.
  await approve(page).click();
  await expect(page.getByText("Choisissez ce que montre la photo.")).toBeVisible();
  await expect(exact(page)).toBeFocused();
  await expect(page.getByText("Cochez cette case une fois la photo comparée au produit.")).toBeVisible();
  await expect(page.getByText("Choisissez une réponse.")).toBeVisible();
  expect(await sent(`${IMAGE}/decisions`, "POST")).toHaveLength(0);

  // The source typed first stays through the product's search, which an exact photo alone needs.
  const source = "Photographie Mon Bro, prise en boutique le 1er décembre 2026";
  await page.getByLabel("Source", { exact: true }).fill(source);
  await expect(page.getByLabel("Chercher le produit")).toHaveCount(0);
  await exact(page).check();
  await page.getByLabel("Chercher le produit").fill("télésahel");
  await page.getByRole("button", { name: "Chercher" }).click();
  await expect(page).toHaveURL(
    `${BASE}/catalogue/photos/img_telesahel_43ts?variante=t%C3%A9l%C3%A9sahel&etat=to_review`,
  );
  const [searched] = await sent("/v1/studio/catalog-entries");
  expect(queryOf(searched?.path ?? "")).toEqual({ kind: "variant", q: "télésahel", limit: "20" });
  const products = page.getByRole("group", { name: "Produit montré" });
  await expect(products.getByRole("radio")).toHaveCount(2);
  await expect(products).toContainText(
    /Télésahel 43TS · 43 pouces\s*var_telesahel_43ts\s*Télésahel 32TS · 32 pouces \(brouillon\)/u,
  );
  await expect(products).not.toContainText("40TS");
  await expect(page.getByLabel("Source", { exact: true })).toHaveValue(source);
  await expect(exact(page)).toBeChecked();
  await accessible(page);
  await confirmedBy(page, approve(page), "Ben · Administration · décision à la confirmation");
  await shoot(page, "S02-approbation-d-une-photo");

  await products.getByRole("radio", { name: /Télésahel 43TS/u }).check();
  await identity(page).check();
  await page.getByRole("radio", { name: "Photo prise par Mon Bro" }).check();
  // Enter in a text field sends nothing: one key never approves.
  await page.getByLabel("Description", { exact: true }).fill("Téléviseur Télésahel 43TS, vu de face");
  await page.getByLabel("Description", { exact: true }).press("Enter");
  await page.getByLabel("Source", { exact: true }).press("Enter");
  // Nor in a box or a choice.
  await identity(page).press("Enter");
  await page.getByRole("radio", { name: "Photo prise par Mon Bro" }).press("Enter");
  await products.getByRole("radio", { name: /Télésahel 43TS/u }).press("Enter");
  await expect(approve(page)).toBeEnabled();
  expect(await sent(`${IMAGE}/decisions`, "POST")).toHaveLength(0);
  await approve(page).click();
  await expect(result(page)).toHaveText("Photo approuvée");
  await expect(result(page)).toBeFocused();
  const [decided] = await sent(`${IMAGE}/decisions`, "POST");
  expect(decided).toMatchObject({ bearer: TOKEN, ifMatch: '"2"' });
  expect(decided?.body).toEqual({
    outcome: "approve",
    shows: { kind: "exact", variant_id: "var_telesahel_43ts" },
    rights_basis: "owned",
    source,
    alt_text: "Téléviseur Télésahel 43TS, vu de face",
    identity_checked: true,
  });
  expect(decided?.idempotencyKey).toMatch(UUID);
  // Read again: the record, and no decision left to take.
  await expect(title(page)).toHaveText("Photo\u00a0: Télésahel 43TS · 43 pouces");
  await expect(page.locator(".head-line")).toHaveText("Approuvée");
  await expect(page.locator("details.action")).toHaveCount(0);
  await expect(fact(page, "Produits qui la montrent").getByRole("link")).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_43ts",
  );
  await expect(fact(page, "Ce qu’elle montre")).toHaveText("Télésahel 43TS · 43 pouces (exacte)");
  await expect(fact(page, "Droits")).toHaveText("Photo prise par Mon Bro");
  await expect(fact(page, "Approuvée")).toHaveText(/^Ben · 2\s+décembre à 08:40$/u);
  // The checked original's checksum, as the record holds it (cat §4.2).
  await expect(fact(page, "Empreinte du fichier")).toHaveText(/^9b1d3f5a7c9e1b3d[0-9a-f]{48}$/u);
  await expect(page.getByRole("img", { name: "Téléviseur Télésahel 43TS, vu de face" })).toHaveAttribute(
    "src",
    `${STORAGE}/storage/v1/object/public/monbro-public/catalog/img_telesahel_43ts/1/320.jpg`,
  );
  await expect(page.getByRole("link", { name: "Retirer la photo" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-photo-approuvee");
});

test("S02 / Une photo refusée: refused with the reason alone", async ({ page, context }) => {
  await storage(context);
  await signedIn(context, {
    getStudioCatalogImage: "example=web-photo-to-review-then-rejected",
    createCatalogImageReadUrl: "example=web-photo-original",
    decideCatalogImage: "example=web-photo-reject",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await row(page, "Refuser la photo").click();
  // Refusing needs the reason.
  await reject(page).click();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByLabel("Motif", { exact: true })).toBeFocused();
  const reason = "Un numéro de téléphone est visible sur le carton.";
  await page.getByLabel("Motif", { exact: true }).fill(reason);
  await shoot(page, "S02-photo-refuser", ["390", "1280"]);
  await reject(page).click();
  await expect(result(page)).toHaveText("Photo refusée");
  await expect(result(page)).toBeFocused();
  const [decided] = await sent(`${IMAGE}/decisions`, "POST");
  expect(decided).toMatchObject({ ifMatch: '"2"', body: { outcome: "reject", reason } });
  await expect(page.locator(".head-line")).toHaveText("Refusée");
  await expect(fact(page, "Refusée")).toHaveText(
    /^Ben · 2\s+décembre à 08:40\s*Motif\s: Un numéro de téléphone est visible sur le carton\.$/u,
  );
  await accessible(page);
  await shoot(page, "S02-photo-refusee", ["390", "1280"]);
});

test("S02 / Une photo à vérifier / représentative, décision peut-être enregistrée: the same words send the same key, If-Match the same version", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, {
    getStudioCatalogImage: "example=web-photo-to-review-then-representative",
    createCatalogImageReadUrl: "example=web-photo-original",
    decideCatalogImage: "code=502",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await row(page, "Approuver la photo").click();
  await expect(approve(page)).toBeEnabled();
  // Representative: no product to find.
  await representative(page).check();
  await expect(page.getByLabel("Chercher le produit")).toHaveCount(0);
  await identity(page).check();
  const source = "Licence de l’agence Sahel Images, contrat 2026-14";
  await page.getByLabel("Source", { exact: true }).fill(source);
  await page.getByRole("radio", { name: "Licence" }).check();
  await page.getByLabel("Description", { exact: true }).fill("Téléviseur 43 pouces, vu de face");
  await approve(page).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(page.getByLabel("Description", { exact: true })).toHaveValue("Téléviseur 43 pouces, vu de face");
  await expect(page.getByRole("radio", { name: "Licence" })).toBeChecked();

  // Sent again with nothing changed: the same key and version, so the API records it once (T54).
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-to-review-then-representative",
    createCatalogImageReadUrl: "example=web-photo-original",
    decideCatalogImage: "example=web-photo-approve-representative",
  });
  await approve(page).click();
  await expect(result(page)).toHaveText("Photo approuvée");
  const tries = await sent(`${IMAGE}/decisions`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries.map((r) => r.ifMatch)).toEqual(['"2"', '"2"']);
  expect(tries[1]?.body).toEqual({
    outcome: "approve",
    shows: { kind: "representative" },
    rights_basis: "licensed",
    source,
    alt_text: "Téléviseur 43 pouces, vu de face",
    identity_checked: true,
  });
  await expect(fact(page, "Ce qu’elle montre")).toHaveText("Un produit du même genre (représentative)");
  await expect(fact(page, "Droits")).toHaveText("Licence");
});

test("S02 / Une photo à vérifier / refus de l'API: a product that can't take it said at the product, a decision made meanwhile said, the words kept", async ({
  page,
  context,
}) => {
  await storage(context);
  const answers = {
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=web-photo-original",
    listStudioCatalog: "example=web-photo-variants",
  } as const;
  await signedIn(context, { ...answers, decideCatalogImage: "example=web-photo-decision-shows" });
  // The search is the approval's, for an exact photo: a page that searched shows both.
  await page.goto("/catalogue/photos/img_telesahel_43ts?variante=t%C3%A9l%C3%A9sahel");
  await expect(exact(page)).toBeChecked();
  await page.getByRole("radio", { name: /Télésahel 32TS/u }).check();
  await identity(page).check();
  await page.getByLabel("Source", { exact: true }).fill("Photographie Mon Bro");
  await page.getByRole("radio", { name: "Licence" }).check();
  const description = page.getByLabel("Description", { exact: true });
  await description.fill("Téléviseur Télésahel 32TS, vu de face");
  await approve(page).click();
  await expect(page.getByText(/^Ce produit ne peut pas recevoir la photo\s:/u)).toBeVisible();
  await expect(page.getByRole("radio", { name: /Télésahel 43TS/u })).toBeFocused();
  await expect(description).toHaveValue("Téléviseur Télésahel 32TS, vu de face");

  // Changed meanwhile and still to review: the form stays, with everything chosen and typed.
  await mock(context, { ...answers, decideCatalogImage: "example=web-photo-decision-conflict" });
  const reason = page.getByLabel("Motif (facultatif)");
  await reason.fill("Vue de face.");
  await approve(page).click();
  await expect(result(page)).toHaveText("La photo a changé");
  await expect(result(page)).toBeFocused();
  await expect(approve(page)).toBeEnabled();
  await expect(reason).toHaveValue("Vue de face.");
  await expect(description).toHaveValue("Téléviseur Télésahel 32TS, vu de face");
  await expect(page.getByRole("radio", { name: /Télésahel 32TS/u })).toBeChecked();
  await accessible(page);

  // Decided meanwhile: the photo read again as it now stands, the reason typed kept.
  await mock(context, {
    ...answers,
    getStudioCatalogImage: "example=web-photo-rejected",
    decideCatalogImage: "example=web-photo-decision-conflict",
  });
  await page.getByRole("radio", { name: /Télésahel 43TS/u }).check();
  await reason.fill("Vue de face conforme.");
  await approve(page).click();
  await expect(result(page)).toHaveText("Une décision existe déjà");
  const ending = page.getByRole("alert").filter({ hasText: "Une décision existe déjà" });
  await expect(ending).toContainText(
    /Votre envoi n’a rien changé\.\s*Votre texte, non enregistré\s*Vue de face conforme\./u,
  );
  await expect(fact(page, "Refusée")).toContainText("Un numéro de téléphone est visible sur le carton.");
  await expect(page.locator("details.action")).toHaveCount(0);
  const keys = (await sent(`${IMAGE}/decisions`, "POST")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(3);
  // Another body, another key.
  expect(new Set(keys).size).toBe(3);
  await accessible(page);
  await shoot(page, "S02-approbation-d-une-photo-conflit");
});

test("S02 / Une photo: in each other state, and the original that can't be shown", async ({ page, context }) => {
  await storage(context);
  await signedIn(context, { getStudioCatalogImage: "example=web-photo-checking" });
  await page.goto("/catalogue/photos/img_web_checking");
  await expect(page.locator(".head-line")).toHaveText("Vérification en cours");
  await expect(page.getByText("Mon Bro vérifie le fichier. Actualisez dans un instant.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Actualiser" })).toHaveAttribute(
    "href",
    "/catalogue/photos/img_web_checking",
  );
  await accessible(page);
  await shoot(page, "S02-photo-verification", ["390", "1280"]);

  await mock(context, { getStudioCatalogImage: "example=web-photo-refused" });
  await page.goto("/catalogue/photos/img_web_refused");
  await expect(page.locator(".head-line")).toHaveText("Fichier refusé");
  await expect(page.getByText("Les dimensions de l’image ne conviennent pas au catalogue.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ajouter une autre photo" })).toHaveAttribute(
    "href",
    "/catalogue/photos/nouvelle",
  );
  await accessible(page);
  await shoot(page, "S02-photo-fichier-refuse", ["390", "1280"]);

  await mock(context, { getStudioCatalogImage: "example=web-photo-revoked" });
  await page.goto("/catalogue/photos/img_ecranor_43ex1");
  await expect(title(page)).toHaveText("Photo\u00a0: Écranor 43EX1 · 43 pouces");
  await expect(page.locator(".head-line")).toHaveText("Retirée");
  await expect(fact(page, "Retirée")).toContainText("Droits de la photographie à vérifier.");
  // Its derivatives withdrawn: never an image, and nothing left to do.
  await expect(page.locator(".record img")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Actions" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-photo-retiree-fiche", ["390", "1280"]);

  // An original the browser couldn't draw (its link lapsed, storage failed): said in place of the
  // squares, and no decision, since the identity can't be checked.
  await context.unroute(`${STORAGE}/**`);
  await storage(context, [], { originals: 404 });
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=web-photo-original",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(page.getByRole("heading", { name: "Photo impossible à afficher" })).toBeVisible();
  await expect(page.locator("details.action")).toHaveCount(0);
  await expect(page.locator(".previewsquare img")).toHaveCount(0);
  // Storage answers again: "Actualiser" asks for a new original and the decisions are offered.
  await context.unroute(`${STORAGE}/**`);
  await storage(context);
  await page.getByRole("link", { name: "Actualiser" }).click();
  await expect(page.locator("details.action")).toHaveCount(2);
  await expect(page.locator(".previewsquare img")).toHaveCount(3);

  // The read the API refuses (the contract's example points elsewhere than the storage origin): no
  // decision is offered, since the identity can't be checked.
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=url",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(page.getByRole("heading", { name: "Photo impossible à afficher" })).toBeVisible();
  await expect(page.locator("details.action")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-photo-original-indisponible", ["390", "1280"]);

  // An id Studio wouldn't send: missing, and the API isn't asked.
  await resetSeen();
  await page.goto("/catalogue/photos/x%20y");
  await expect(page.getByRole("heading", { name: "Photo introuvable", level: 1 })).toBeVisible();
  expect((await seenByApi()).filter((r) => r.path.startsWith(LIBRARY))).toHaveLength(0);
});

test("S02 / Photothèque: a request to the storage host carries nothing of Studio's", async ({ page, context }) => {
  const outgoing: Request[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(STORAGE)) outgoing.push(request);
  });
  await storage(context);
  await signedIn(context, { getStudioCatalogImage: "example=web-photo-approved" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(title(page)).toHaveText("Photo\u00a0: Télésahel 43TS · 43 pouces");
  await expect.poll(() => outgoing.length).toBeGreaterThan(0);
  for (const request of outgoing) {
    expect(request.method()).toBe("GET");
    expect(new URL(request.url()).pathname.startsWith("/storage/v1/object/public/")).toBe(true);
  }
});

// S02 / Photo retirée (cat §4.3; ADR-046; T54, T72): an approved photo withdrawn from its page, with the
// reason, what its products show in its place, and the tick; one that got no answer retried under the
// same key; the API's refusals.
const REVOKE = "/catalogue/photos/img_telesahel_43ts/retirer";
const REVOCATIONS = `${IMAGE}/revocations`;
const REVOKE_ANSWERS = {
  getStudioCatalogImage: "example=web-photo-approved",
  listStudioCatalogImages: "example=web-photos-approved",
} as const;

test("S02 / Photo retirée: an approved photo withdrawn, its product showing the labelled placeholder (T54, T72)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await page.getByRole("link", { name: "Retirer la photo" }).click();
  await expect(title(page)).toHaveText("Retirer la photo");
  await expect(page).toHaveURL(new RegExp(`${REVOKE}$`, "u"));
  // Read afresh, the page carries nothing it doesn't show (the image's record, read on its own page,
  // isn't this page's).
  await page.reload();
  await expect(withdraw(page)).toBeEnabled();
  await nothingUnshown(page);
  nothingOfTheLibrary(await page.content());
  await expect(wayBack(page)).toHaveText("Retour\u00a0: Photo");
  // The products that show it, and the replacements allowed on each: the family's representative look,
  // never the photo itself, nor an exact one of another variant.
  await expect(fact(page, "Produits qui la montrent")).toHaveText("Télésahel 43TS · 43 pouces");
  const replacement = page.getByRole("group", { name: "Photo montrée à la place" });
  await expect(replacement.getByRole("radio")).toHaveCount(2);
  await expect(replacement.getByRole("radio", { name: /^Aucune/u })).toBeChecked();
  await expect(
    replacement.getByRole("radio", { name: /Smart TV 43 pouces\s*représentative · img_smart_tv_43$/u }),
  ).toBeVisible();
  await expect(replacement.getByRole("radio", { name: /img_ecranor_43ex1_v2/u })).toHaveCount(0);
  // Two choices need no search.
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect(page.getByText(/^Un retrait ne s’annule pas\./u)).toBeVisible();
  const [listed] = await sent(LIBRARY);
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "approved", limit: "100" });
  await confirmedBy(page, withdraw(page));
  await accessible(page);
  await shoot(page, "S02-retirer-une-image");

  // Nothing sent without the reason and the tick: each said at its field.
  await withdraw(page).click();
  await expect(page.getByText("Indiquez le motif du retrait, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByText("Cochez la confirmation pour retirer la photo.")).toBeVisible();
  await expect(page.getByLabel("Motif", { exact: true })).toBeFocused();
  expect(await sent(REVOCATIONS, "POST")).toHaveLength(0);
  // Enter in the reason's field sends nothing: only the button revokes.
  await page.getByLabel("Motif", { exact: true }).fill("Droits de la photographie à vérifier.");
  await confirm(page).check();
  await confirm(page).press("Enter");
  expect(await sent(REVOCATIONS, "POST")).toHaveLength(0);
  // The server action's own answer carries no more than the page shows. It's read through the route,
  // as e2e/support.spec.ts does: the browser may drop a streamed answer's body once the action's
  // refresh moves the page on.
  const answers: string[] = [];
  await page.route(
    (url) => url.pathname === REVOKE,
    async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      answers.push(await response.text());
      await route.fulfill({ response });
    },
  );
  await withdraw(page).click();

  await expect(title(page)).toHaveText("Photo retirée");
  expect(answers).toHaveLength(1);
  nothingOfTheLibrary(answers[0] ?? "");
  await expect(title(page)).toBeFocused();
  const [revoked] = await sent(REVOCATIONS, "POST");
  expect(revoked?.ifMatch).toBe('"3"');
  expect(revoked?.idempotencyKey).toMatch(UUID);
  expect(revoked?.body).toEqual({ reason: "Droits de la photographie à vérifier." });
  await expect(page.locator(".page-head")).toContainText(/Ben · 2\s+décembre à 11\s+h/u);
  await expect(
    page.getByText(
      /^Mon Bro ne la montre plus, mais un téléphone, un navigateur ou une messagerie peut en garder une copie\.$/u,
    ),
  ).toBeVisible();
  const now = page.getByRole("table", { name: "Ce que montrent ces produits maintenant" });
  await expect(now.getByRole("rowheader")).toHaveText(["Télésahel 43TS · 43 pouces"]);
  await expect(now.getByRole("cell").first()).toHaveText("Visuel non disponible");
  await expect(
    page.getByRole("link", { name: "Choisir une photo Télésahel 43TS · 43 pouces", exact: true }),
  ).toHaveAttribute("href", "/catalogue/produits/var_telesahel_43ts/modifier#image");
  await expect(page.getByRole("link", { name: "Voir la photo" })).toHaveAttribute(
    "href",
    "/catalogue/photos/img_telesahel_43ts",
  );
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S02-photo-retiree", ["390", "1280"]);
});

test("S02 / Photo retirée / sans réponse: the same words send the same key, then the replacement shows", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "code=502" });
  await page.goto(REVOKE);
  await page.getByLabel("Motif", { exact: true }).fill("Image inexacte : ce n’est pas ce modèle.");
  await page.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  await confirm(page).check();
  await withdraw(page).click();
  await expect(result(page)).toHaveText("Retrait sans réponse");
  await expect(result(page)).toBeFocused();
  // What was chosen and typed stays.
  await expect(page.getByRole("radio", { name: /img_smart_tv_43/u })).toBeChecked();
  const reason = page.getByLabel("Motif", { exact: true });
  await expect(reason).toHaveValue("Image inexacte : ce n’est pas ce modèle.");
  // Locked, since the retry is the same send: neither the reason, the image nor the tick moves.
  await expect(reason).toHaveAttribute("readonly", "");
  // `force`: the boxes read as disabled, and a press must still change nothing.
  await page.getByRole("radio", { name: /^Aucune/u }).click({ force: true });
  await expect(page.getByRole("radio", { name: /img_smart_tv_43/u })).toBeChecked();
  const tick = confirm(page);
  await tick.click({ force: true });
  await expect(tick).toBeChecked();
  await accessible(page);
  await shoot(page, "S02-retrait-sans-reponse", ["390", "1280"]);

  await mock(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke-replaced" });
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo retirée");
  const tries = await sent(REVOCATIONS, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries[1]?.body).toEqual({
    reason: "Image inexacte : ce n’est pas ce modèle.",
    replacement_image_id: "img_smart_tv_43",
  });
  await expect(page.getByRole("table").getByRole("cell").first()).toHaveText("Photo choisie (représentative)");
  await accessible(page);
  await shoot(page, "S02-photo-retiree-remplacement", ["1280"]);
});

test("S02 / Photo retirée / refus de l'API: a changed image read again, a replacement refused at its field, an image revoked meanwhile, a role refused", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke-version" });
  await page.goto(REVOKE);
  await page.getByLabel("Motif", { exact: true }).fill("Droits de la photographie à vérifier.");
  await confirm(page).check();
  await resetSeen();
  await withdraw(page).click();
  await expect(result(page)).toHaveText("La photo a changé");
  // The page read again, the words kept.
  await expect.poll(async () => (await sent(IMAGE)).length).toBeGreaterThan(0);
  await expect(page.getByLabel("Motif", { exact: true })).toHaveValue("Droits de la photographie à vérifier.");

  await mock(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke-replacement" });
  await page.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  await withdraw(page).click();
  const refused = page.getByText(/^Cette photo ne convient plus à chaque produit\s:/u);
  await expect(refused).toBeVisible();
  // The refused photo is taken off, and the tick with it, so the next send is a new choice.
  const none = page.getByRole("radio", { name: /^Aucune/u });
  await expect(none).toBeFocused();
  await expect(
    page.getByRole("group", { name: "Photo montrée à la place" }).getByRole("radio", { checked: true }),
  ).toHaveCount(0);
  const again = confirm(page);
  await expect(again).not.toBeChecked();
  await expect(page.getByLabel("Motif", { exact: true })).toHaveValue("Droits de la photographie à vérifier.");
  await accessible(page);
  await shoot(page, "S02-retrait-remplacement-refuse", ["390", "1280"]);
  // Nothing chosen is never sent as the placeholder.
  const before = (await sent(REVOCATIONS, "POST")).length;
  await again.check();
  await withdraw(page).click();
  await expect(none).toBeFocused();
  expect(await sent(REVOCATIONS, "POST")).toHaveLength(before);

  // Revoked meanwhile: the page, read again, says so, and offers nothing more to send.
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-revoked-telesahel",
    listStudioCatalogImages: "example=web-photos-approved",
    revokeCatalogImage: "example=web-photo-revoke-state",
  });
  await page.getByRole("radio", { name: /^Aucune/u }).check();
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo déjà retirée");
  await expect(page.getByText("Sa page garde le motif et la date du retrait.")).toBeVisible();
  await expect(withdraw(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-image-deja-retiree", ["390", "1280"]);

  // A revoked image's page offers no revocation; its revocation page says it's done.
  await mock(context, { getStudioCatalogImage: "example=web-photo-revoked-telesahel" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(title(page)).toHaveText("Photo\u00a0: Télésahel 43TS · 43 pouces");
  await expect(page.getByRole("link", { name: "Retirer la photo" })).toHaveCount(0);
  await page.goto(REVOKE);
  await expect(title(page)).toHaveText("Photo déjà retirée");
  await expect(page.getByText("Votre tentative restée sans réponse l’a peut-être retirée.")).toHaveCount(0);

  // An administrator the API refuses all the same: the service's refusal with its reference, not a
  // missing role.
  await mock(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke-forbidden" });
  await page.goto(REVOKE);
  await page.getByLabel("Motif", { exact: true }).fill("Droits de la photographie à vérifier.");
  await confirm(page).check();
  await withdraw(page).click();
  await expect(page.getByRole("heading", { name: "Le service a refusé cette action." })).toBeVisible();
  await expect(page.getByText(/req_web_revoke_forbidden/u)).toBeVisible();

  // A role that can't revoke: no way to it from the image's page, and the page refused.
  await mock(context, { ...REVOKE_ANSWERS, getStudioOverview: "example=web-support" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(title(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Retirer la photo" })).toHaveCount(0);
  await page.goto(REVOKE);
  await expect(title(page)).toHaveText("Accès refusé");
});

test("S02 / Une photo à vérifier: a refusal after a decision that got no answer says the decision may have been recorded, never that nothing changed", async ({
  page,
  context,
}) => {
  await storage(context);
  const answers = {
    getStudioCatalogImage: "example=web-photo-to-review-then-representative",
    createCatalogImageReadUrl: "example=web-photo-original",
  } as const;
  await signedIn(context, { ...answers, decideCatalogImage: "code=502" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await row(page, "Approuver la photo").click();
  await expect(approve(page)).toBeEnabled();
  await representative(page).check();
  await identity(page).check();
  await page.getByLabel("Source", { exact: true }).fill("Licence de l’agence Sahel Images, contrat 2026-14");
  await page.getByRole("radio", { name: "Licence" }).check();
  const alt = page.getByLabel("Description", { exact: true });
  await alt.fill("Téléviseur 43 pouces, vu de face");
  await approve(page).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, { ...answers, decideCatalogImage: "code=422, example=INVALID_REQUEST" });
  await alt.fill("Téléviseur 43 pouces noir, vu de face");
  await approve(page).click();
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const tries = await sent(`${IMAGE}/decisions`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
});

test("S02 / Retirer une photo / liste longue: past a few replacements, a search by id or product beside a list of their own", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, {
    ...REVOKE_ANSWERS,
    listStudioCatalogImages: "example=web-photos-approved-long",
    revokeCatalogImage: "example=web-photo-revoke-replaced",
  });
  await page.goto(REVOKE);
  const replacement = page.getByRole("group", { name: "Photo montrée à la place" });
  // The Télésahel's own other photograph and the five looks; never the image itself nor the Écranor's.
  await expect(replacement.getByRole("radio")).toHaveCount(7);
  const search = page.getByLabel("Chercher parmi ces photos");
  await accessible(page);
  await shoot(page, "S02-retirer-une-image-liste-longue");

  // By product, without its accents or its case; "Aucune" always stays.
  await search.fill("SMART TV 32");
  await expect(replacement.getByRole("radio")).toHaveCount(2);
  await replacement.getByRole("radio", { name: /img_tv_32/u }).check();
  // The chosen one stays listed whatever is searched, so what will be sent is always on screen.
  await search.fill("telesahel");
  await expect(replacement.getByRole("radio", { name: /img_tv_32/u })).toBeChecked();
  await expect(replacement.getByRole("radio", { name: /img_telesahel_43ts_v2/u })).toBeVisible();
  await search.fill("zzz");
  await expect(replacement).toContainText("Aucune photo ne correspond.");
  await expect(replacement.getByRole("radio")).toHaveCount(2);
  await accessible(page);
  await search.fill("img_smart");
  await replacement.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  // Enter in the search sends nothing.
  await page.getByLabel("Motif", { exact: true }).fill("Droits de la photographie à vérifier.");
  await confirm(page).check();
  await search.press("Enter");
  expect(await sent(REVOCATIONS, "POST")).toHaveLength(0);
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo retirée");
  const [revoked] = await sent(REVOCATIONS, "POST");
  expect(revoked?.body).toEqual({
    reason: "Droits de la photographie à vérifier.",
    replacement_image_id: "img_smart_tv_43",
  });
});

test("S02 / Photo retirée / plusieurs produits: each product on a line, with its own way to another photo", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, {
    getStudioCatalogImage: "example=web-photo-approved-shared",
    listStudioCatalogImages: "example=web-photos-approved",
    revokeCatalogImage: "example=web-photo-revoke-shared",
  });
  await page.goto("/catalogue/photos/img_smart_tv_43/retirer");
  // Shown by two variants: an exact photograph fits one alone, so only the placeholder is offered.
  await expect(page.getByRole("group", { name: "Photo montrée à la place" }).getByRole("radio")).toHaveCount(1);
  await page.getByLabel("Motif", { exact: true }).fill("Droits de la photographie à vérifier.");
  await confirm(page).check();
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo retirée");
  expect(await sent(`${SHARED}/revocations`, "POST")).toHaveLength(1);
  const now = page.getByRole("table", { name: "Ce que montrent ces produits maintenant" });
  await expect(now.getByRole("rowheader")).toHaveText(["Télésahel 43TS · 43 pouces", "Écranor 43EX1 · 43 pouces"]);
  const choose = now.getByRole("link", { name: /^Choisir une photo/u });
  await expect(choose).toHaveCount(2);
  await expect(choose.nth(0)).toHaveAttribute("href", "/catalogue/produits/var_telesahel_43ts/modifier#image");
  await expect(choose.nth(1)).toHaveAttribute("href", "/catalogue/produits/var_ecranor_43ex1/modifier#image");
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S02-photo-retiree-plusieurs-produits");
});

test("S02 / Retirer une photo / sans réponse, modifiée pendant l'envoi: what was sent is what goes again, under the same key (T54)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "wait=2, code=502" });
  await page.goto(REVOKE);
  const reason = page.getByLabel("Motif", { exact: true });
  const family = page.getByRole("radio", { name: /img_smart_tv_43/u });
  await reason.fill("Droits de la photographie à vérifier.");
  await family.check();
  await confirm(page).check();
  await withdraw(page).click();
  // On its way: nothing it holds can change any more.
  await expect(reason).toHaveAttribute("readonly", "");
  await page.getByRole("radio", { name: /^Aucune/u }).click({ force: true });
  await expect(family).toBeChecked();
  await expect(result(page)).toHaveText("Retrait sans réponse");
  await mock(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke-replaced" });
  await withdraw(page).click();
  await expect(title(page)).toHaveText("Photo retirée");
  const tries = await sent(REVOCATIONS, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries[1]?.body).toEqual(tries[0]?.body);
});

/** The approval of a photo to review, filled as representative. */
async function fillRepresentative(page: Page): Promise<void> {
  if (!(await approve(page).isVisible())) await row(page, "Approuver la photo").click();
  await expect(approve(page)).toBeEnabled();
  await representative(page).check();
  await page.getByRole("radio", { name: "Licence" }).check();
  await page.getByLabel("Source", { exact: true }).fill("Licence de l’agence Sahel Images, contrat 2026-14");
  await page.getByLabel("Description", { exact: true }).fill("Téléviseur 43 pouces, vu de face");
  await page.getByLabel("Motif (facultatif)").fill("Vue de face conforme.");
  await identity(page).check();
}

test("S02 / Une photo à vérifier / sans réponse, puis décidée: the page says the decision may be this one, never that it wasn't recorded nor to send it again", async ({
  page,
  context,
}) => {
  await storage(context);
  const answers = {
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=web-photo-original",
  } as const;
  await signedIn(context, { ...answers, decideCatalogImage: "code=502" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await fillRepresentative(page);
  await approve(page).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await shoot(page, "S02-photo-sans-reponse", ["390", "1280"]);
  // Changed, it goes under a new key, and is refused since the photo is decided: maybe by the first.
  await page.getByLabel("Description", { exact: true }).fill("Téléviseur 43 pouces noir, vu de face");
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-approved",
    decideCatalogImage: "example=web-photo-decision-conflict",
  });
  await approve(page).click();
  await expect(result(page)).toHaveText("Une décision existe déjà");
  const ending = page.getByRole("alert").filter({ hasText: "Une décision existe déjà" });
  await expect(ending).toContainText(
    "Votre envoi précédent, resté sans réponse, est peut-être celui qui a été enregistré.",
  );
  await expect(ending).not.toContainText("n’a rien changé");
  await expect(ending).not.toContainText("non enregistré");
  await expect(page.locator(".head-line")).toHaveText("Approuvée");
  await accessible(page);
  await shoot(page, "S02-photo-peut-etre-decidee", ["390", "1280"]);
  // Read again, the page shows the decision the record holds, and nothing of the sends.
  await page.reload();
  await expect(page.locator(".head-line")).toHaveText("Approuvée");
  await expect(result(page)).toHaveCount(0);
});

test("S02 / Une photo à vérifier / impossible à afficher en cours de route: read again, the original comes back with everything chosen and typed; decided meanwhile, it says so", async ({
  page,
  context,
}) => {
  await storage(context);
  const answers = { getStudioCatalogImage: "example=web-photo-to-review" } as const;
  await signedIn(context, {
    ...answers,
    createCatalogImageReadUrl: "example=web-photo-original",
    decideCatalogImage: "code=502",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await fillRepresentative(page);
  // The send that got no answer reads nothing again; the photo then changed, and its original is gone.
  await approve(page).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await mock(context, {
    ...answers,
    createCatalogImageReadUrl: "example=url",
    decideCatalogImage: "example=web-photo-decision-conflict",
  });
  await page.getByLabel("Description", { exact: true }).fill("Téléviseur 43 pouces noir, vu de face");
  await approve(page).click();
  await expect(page.getByRole("heading", { name: "Photo impossible à afficher" })).toBeVisible();
  await expect(page.locator("details.action")).toHaveCount(0);
  await mock(context, { ...answers, createCatalogImageReadUrl: "example=web-photo-original" });
  await page.getByRole("link", { name: "Actualiser" }).click();
  await expect(approve(page)).toBeEnabled();
  await expect(page.getByRole("heading", { name: "La photo", exact: true })).toBeFocused();
  await expect(identity(page)).toBeChecked();
  await expect(page.getByRole("radio", { name: "Licence" })).toBeChecked();
  await expect(page.getByLabel("Description", { exact: true })).toHaveValue("Téléviseur 43 pouces noir, vu de face");
  await expect(page.getByLabel("Motif (facultatif)")).toHaveValue("Vue de face conforme.");
});
