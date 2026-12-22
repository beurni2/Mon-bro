// S02 / Photothèque against the contract's mock (F25, F26; cat §4.1, §4.2; ADR-046; T9, T14, T15, T54,
// T71): the library by state, paged by the API's cursor, with its two empty states; an upload, the
// file put by the browser at the ticket's URL with exactly its headers, retried under the same key;
// an image in each state; a checked image reviewed from its original, approved as exact (the variant
// found by its words) or refused, and the decision's refusals. The storage origin is a test host
// (playwright.config.ts's SUPABASE_URL) that this file answers itself, with no picture: a public
// derivative's request is answered 404, so the page's `img` shows its alt text, and the test reads
// where it asked; an original to review, one transparent pixel, so the browser has something to draw
// and the decision opens (or 404, where the original can't be shown).
import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";

import {
  accessible,
  BASE,
  confirmedBy,
  mock,
  plant,
  refusedInDoubt,
  resetSeen,
  seenByApi,
  shoot,
  studioSession,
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
const cards = (page: Page) => page.getByRole("list", { name: "Images de la photothèque" }).getByRole("listitem");
const byState = (page: Page) => page.getByRole("navigation", { name: "Filtrer par état" });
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

test("S02 / Photothèque: every image, newest first, as F25 draws it, by state and by page; the CSP names the storage origin alone", async ({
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
  const sections = page.getByRole("navigation", { name: "Rubriques de Catalogue" }).first();
  await expect(sections.getByRole("link", { name: "Photothèque" })).toHaveAttribute("aria-current", "page");
  await expect(byState(page).getByRole("link", { name: "Tous les états" })).toHaveAttribute("aria-current", "page");
  const [listed] = await sent(LIBRARY);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({});
  await expect(cards(page)).toHaveCount(6);
  await expect(cards(page).nth(0)).toContainText(
    /Photo du catalogue.*Visuel non disponible.*img_web_new.*Envoi en cours.*Envoyée le 2\s+décembre à 08:10.*Version 1/su,
  );
  await expect(cards(page).nth(1)).toContainText(/img_web_checking.*Vérification en cours/su);
  await expect(cards(page).nth(2)).toContainText(/img_telesahel_43ts.*À vérifier.*Version 2.*Droits · à vérifier/su);
  await expect(cards(page).nth(3)).toContainText(/img_web_refused.*Fichier refusé/su);
  // Revoked: its kind kept, its derivatives withdrawn.
  await expect(cards(page).nth(4)).toContainText(
    /Photo du catalogue.*exacte.*Visuel non disponible.*img_ecranor_43ex1.*Retirée.*Écranor 43EX1 · 43 pouces.*Version 4.*Droits · Photo prise par Mon Bro/su,
  );
  // Approved: its 320 px derivative from the storage origin, with its alt text and kind (T71).
  const approved = cards(page).nth(5);
  await expect(approved).toContainText(
    /représentative.*img_smart_tv_43.*Approuvée.*Smart TV 43 pouces.*Version 3.*Droits · Autorisation du titulaire/su,
  );
  const square = approved.getByRole("img", { name: "Téléviseur 43 pouces, vu de face" });
  await expect(square).toHaveAttribute(
    "src",
    `${STORAGE}/storage/v1/object/public/monbro-public/catalog/img_smart_tv_43/1/320.jpg`,
  );
  // Loaded lazily, once on screen.
  await square.scrollIntoViewIfNeeded();
  await expect
    .poll(() => requested.filter((r) => r.url.endsWith("/img_smart_tv_43/1/320.jpg")).length)
    .toBeGreaterThan(0);
  // No referrer and no cookie leave for storage.
  for (const request of requested) {
    expect(request.headers["referer"]).toBeUndefined();
    expect(request.headers["cookie"]).toBeUndefined();
  }
  await expect(page.getByRole("link", { name: "Examiner l’image img_telesahel_43ts" })).toHaveAttribute(
    "href",
    "/catalogue/photos/img_telesahel_43ts",
  );
  await expect(page.getByRole("link", { name: "Ajouter une photo" })).toHaveAttribute(
    "href",
    "/catalogue/photos/nouvelle",
  );
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S02-phototheque");

  // Pages follow the API's cursor, opaque to Studio.
  await mock(context, { listStudioCatalogImages: "example=web-photos-last" });
  await page.getByRole("link", { name: "Images suivantes" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos?curseur=web-photos-2`);
  await expect(cards(page)).toHaveCount(1);
  expect(queryOf((await sent(LIBRARY)).at(-1)?.path ?? "")).toEqual({ cursor: "web-photos-2" });
  await expect(page.getByRole("link", { name: "Revenir au début" })).toHaveAttribute("href", "/catalogue/photos");

  // One state: the API is asked for it.
  await mock(context, { listStudioCatalogImages: "example=web-photos-to-review" });
  await byState(page).getByRole("link", { name: "À vérifier" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos?etat=to_review`);
  await expect(byState(page).getByRole("link", { name: "À vérifier" })).toHaveAttribute("aria-current", "page");
  expect(queryOf((await sent(LIBRARY)).at(-1)?.path ?? "")).toEqual({ state: "to_review" });
  await expect(cards(page)).toHaveCount(1);
});

test("S02 / Photothèque / vide and aucun résultat: an empty library, apart from nothing in one state", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioCatalogImages: "example=web-photos-empty" });
  await page.goto("/catalogue/photos");
  await expect(page.getByRole("heading", { name: "Aucune image dans la photothèque" })).toBeVisible();
  await expect(page.getByText("Ajoutez une première photo : elle reste privée jusqu’à son approbation.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Voir tous les états" })).toHaveCount(0);
  // One way to add the first photo, in the empty card (F44).
  await expect(page.getByRole("link", { name: "Ajouter une photo" })).toHaveCount(1);
  await accessible(page);
  await shoot(page, "S02-phototheque-vide", ["390", "1280"]);

  await page.goto("/catalogue/photos?etat=approved");
  await expect(page.getByRole("heading", { name: "Aucun résultat pour ces filtres" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Voir tous les états" })).toHaveAttribute("href", "/catalogue/photos");
  await accessible(page);
  await shoot(page, "S02-phototheque-aucun-resultat", ["390", "1280"]);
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
  // The browser's field speaks French through its button and its file's name (F46).
  const control = page.locator(".file-control");
  await expect(control).toContainText(/Choisir un fichier.*Aucun fichier choisi/su);
  await expect(page.locator("#field-file")).toHaveAccessibleName("Fichier de la photo Choisir un fichier");
  await accessible(page);
  await shoot(page, "S02-ajouter-une-photo", ["390", "1280"]);

  // No file, then a type the library doesn't take: said, and nothing asked.
  await send.click();
  await expect(page.getByText("Choisissez un fichier.")).toBeVisible();
  await expect(page.getByLabel("Fichier de la photo")).toBeFocused();
  // A field to fill, never the dashed box of what a schema's published version fixes.
  await expect(page.locator(".file-control")).toHaveCSS("border-style", "solid");
  await shoot(page, "S02-ajouter-une-photo-sans-fichier");
  await page.getByLabel("Fichier de la photo").setInputFiles({ ...JPEG, name: "x.gif", mimeType: "image/gif" });
  await send.click();
  await expect(page.getByText("Ce type de fichier n’est pas accepté : JPEG, PNG ou WebP.")).toBeVisible();
  expect(await sent(LIBRARY, "POST")).toHaveLength(0);

  await page.getByLabel("Fichier de la photo").setInputFiles(JPEG);
  await expect(control).toContainText("telesahel-43ts.jpg");
  await expect(control).not.toContainText("Aucun fichier choisi");
  await send.click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/img_web_new`);
  await expect(page.getByRole("heading", { name: "Fichier en attente" })).toBeVisible();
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
  await page.getByLabel("Fichier de la photo").setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Fichier non envoyé");
  await expect(result(page)).toBeFocused();
  // The file it will send again stays named (F47).
  await expect(page.locator(".card > .code")).toHaveText("telesahel-43ts.jpg");
  await expect(page.locator(".file-control")).toBeHidden();
  await expect(page.getByRole("link", { name: "Voir l’image img_web_new" })).toHaveAttribute(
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
  await expect(page.getByRole("heading", { name: "Vérification du fichier en cours" })).toBeVisible();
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
  await page.getByLabel("Fichier de la photo").setInputFiles(JPEG);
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
  await page.getByLabel("Fichier de la photo").setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Envoi peut-être préparé");
  // Another file: another key, so the first stays in doubt whatever this one's answer.
  await mock(context, { createStudioCatalogUpload: "code=422, example=INVALID_REQUEST" });
  await page
    .getByLabel("Fichier de la photo")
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
  await page.getByLabel("Fichier de la photo").setInputFiles(JPEG);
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
  await page.getByLabel("Fichier de la photo").setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toHaveText("Envoi peut-être préparé");
  await mock(context, { createStudioCatalogUpload: "code=422, example=INVALID_REQUEST" });
  await page
    .getByLabel("Fichier de la photo")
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
  await page.getByLabel("Fichier de la photo").setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/img_web_new`);
  await page.goBack();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/nouvelle`);
  await expect(page.getByRole("button", { name: "Envoyer la photo" })).toBeEnabled();
  await page
    .getByLabel("Fichier de la photo")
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
  await page.getByLabel("Fichier de la photo").setInputFiles(JPEG);
  await page.getByRole("button", { name: "Envoyer la photo" }).click();
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("Référence req_web_photo_forbidden")).toBeVisible();
  expect(requested).toHaveLength(0);
});

test("S02 / Approbation d'une photo: the original reviewed in squares, the variant found by its words, approved as exact (F26; T14, T54, T71)", async ({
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
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(title(page)).toHaveText("Vérifier une image");
  await expect(page.getByText("img_telesahel_43ts · version 2", { exact: true })).toBeVisible();
  // The original, issued for this operator at this read, from the storage origin alone (T14).
  expect(await sent(`${IMAGE}/read-urls`, "POST")).toHaveLength(1);
  const previews = page.locator(".previewsquare img");
  await expect(previews).toHaveCount(3);
  for (const index of [0, 1, 2]) await expect(previews.nth(index)).toHaveAttribute("src", ORIGINAL);
  await expect(page.getByRole("img", { name: "Original de l’image img_telesahel_43ts, à vérifier" })).toBeVisible();
  await expect(page.getByText(/^Original · 1\s400 × 1\s400 px$/u)).toBeVisible();
  await expect(page.getByText("Dérivés prévus · 160, 320, 640 et 1 200 px")).toBeVisible();
  await expect(page.getByText(/valable jusqu’à 2\s+décembre à 08:44/u)).toBeVisible();
  await expect.poll(() => requested.filter((r) => r.url === ORIGINAL).length).toBeGreaterThan(0);
  for (const request of requested) expect(request.headers["referer"]).toBeUndefined();
  await nothingUnshown(page);
  await accessible(page);
  // The decision opens once the browser has drawn the original.
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toBeEnabled();
  await expect(page.getByText("Les boutons s’activent une fois l’original affiché.")).toHaveCount(0);
  await confirmedBy(
    page,
    page.getByRole("button", { name: "Approuver l’image", exact: true }),
    "Ben · Administration · décision à la confirmation",
  );
  await shoot(page, "S02-approbation-d-une-photo");

  // Nothing chosen: each field the approval needs is said, the first focused.
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(page.getByText("Choisissez exacte ou représentative.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "L’image correspond à l’entrée décrite" })).toBeFocused();
  await expect(page.getByText("Cochez cette case une fois l’image comparée à l’entrée.")).toBeVisible();
  await expect(page.getByText("Choisissez la base de droits.")).toBeVisible();
  expect(await sent(`${IMAGE}/decisions`, "POST")).toHaveLength(0);

  // The source typed first stays through the variant search.
  const source = "Photographie Mon Bro, prise en boutique le 1er décembre 2026";
  await page.getByLabel("Source", { exact: true }).fill(source);
  await page.getByRole("radio", { name: /^exacte/u }).check();
  await page.getByLabel("Chercher la variante").fill("télésahel");
  await page.getByRole("button", { name: "Chercher" }).click();
  await expect(page).toHaveURL(`${BASE}/catalogue/photos/img_telesahel_43ts?variante=t%C3%A9l%C3%A9sahel`);
  const [searched] = await sent("/v1/studio/catalog-entries");
  expect(queryOf(searched?.path ?? "")).toEqual({ kind: "variant", q: "télésahel", limit: "20" });
  const variants = page.getByRole("group", { name: "Variante", exact: true });
  await expect(variants.getByRole("radio")).toHaveCount(2);
  await expect(variants).toContainText(/Télésahel 43TS · 43 pouces.*Télésahel 32TS · 32 pouces · brouillon/su);
  await expect(variants).not.toContainText("40TS");
  // In the search's own card, each with its kind, its id and its version (R04).
  await expect(page.getByRole("region", { name: "Variante montrée" }).getByRole("radio")).toHaveCount(2);
  await expect(variants).toContainText(
    /Variante exacte.*Identifiant stable\s: var_telesahel_43ts · version publiée 1/su,
  );
  await expect(page.getByLabel("Source", { exact: true })).toHaveValue(source);
  await expect(page.getByRole("radio", { name: /^exacte/u })).toBeChecked();
  await accessible(page);

  await variants.getByRole("radio", { name: /Télésahel 43TS/u }).check();
  await page.getByRole("checkbox", { name: "L’image correspond à l’entrée décrite" }).check();
  await page.getByRole("radio", { name: "Photo prise par Mon Bro" }).check();
  // Enter in a text field sends nothing: one key never approves.
  await page.getByLabel("Texte alternatif français").fill("Téléviseur Télésahel 43TS, vu de face");
  await page.getByLabel("Texte alternatif français").press("Enter");
  await page.getByLabel("Source", { exact: true }).press("Enter");
  // Nor in a box or a choice, the variants' over the form included.
  await page.getByRole("checkbox", { name: "L’image correspond à l’entrée décrite" }).press("Enter");
  await page.getByRole("radio", { name: "Photo prise par Mon Bro" }).press("Enter");
  await variants.getByRole("radio", { name: /Télésahel 43TS/u }).press("Enter");
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toBeEnabled();
  expect(await sent(`${IMAGE}/decisions`, "POST")).toHaveLength(0);
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("Image approuvée");
  await expect(result(page)).toBeFocused();
  const [decided] = await sent(`${IMAGE}/decisions`, "POST");
  expect(decided).toMatchObject({
    bearer: TOKEN,
    ifMatch: '"2"',
    body: {
      outcome: "approve",
      shows: { kind: "exact", variant_id: "var_telesahel_43ts" },
      rights_basis: "owned",
      source,
      alt_text: "Téléviseur Télésahel 43TS, vu de face",
      identity_checked: true,
    },
  });
  expect(decided?.idempotencyKey).toMatch(UUID);
  // Read again: the record, no form; the decision said once, by the image's own state (F50).
  await expect(title(page)).toHaveText("Image img_telesahel_43ts");
  await expect(page.getByText("Approuvée · version 3", { exact: true })).toBeVisible();
  await expect(page.getByText("Image approuvée", { exact: true })).toHaveCount(1);
  await expect(
    page.getByRole("region", { name: "Entrées qui la montrent" }).getByRole("link", { name: /Ouvrir l’entrée/u }),
  ).toHaveAttribute("href", "/catalogue/produits/var_telesahel_43ts");
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Fiche de l’image" })).toBeVisible();
  await expect(page.getByText("exacte · Télésahel 43TS · 43 pouces")).toBeVisible();
  // The checked original's checksum, as the record holds it (cat §4.2).
  await expect(page.getByText("Empreinte SHA-256")).toBeVisible();
  await expect(page.getByText(/^9b1d3f5a7c9e1b3d[0-9a-f]{48}$/u)).toBeVisible();
  await expect(page.getByRole("img", { name: "Téléviseur Télésahel 43TS, vu de face" })).toHaveAttribute(
    "src",
    `${STORAGE}/storage/v1/object/public/monbro-public/catalog/img_telesahel_43ts/1/320.jpg`,
  );
  await accessible(page);
  await shoot(page, "S02-photo-approuvee");
});

test("S02 / Approbation d'une photo / refusée: refused with the reason alone", async ({ page, context }) => {
  await storage(context);
  await signedIn(context, {
    getStudioCatalogImage: "example=web-photo-to-review-then-rejected",
    createCatalogImageReadUrl: "example=web-photo-original",
    decideCatalogImage: "example=web-photo-reject",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  // Refusing needs the reason.
  await page.getByRole("button", { name: "Refuser avec ce motif" }).click();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByLabel("Motif", { exact: true })).toBeFocused();
  const reason = "Un numéro de téléphone est visible sur le carton.";
  await page.getByLabel("Motif", { exact: true }).fill(reason);
  await page.getByRole("button", { name: "Refuser avec ce motif" }).click();
  // Said once, by the image's own card with its reason (F51).
  await expect(result(page)).toHaveText("Refusée");
  await expect(result(page)).toBeFocused();
  const [decided] = await sent(`${IMAGE}/decisions`, "POST");
  expect(decided).toMatchObject({ ifMatch: '"2"', body: { outcome: "reject", reason } });
  await expect(title(page)).toHaveText("Image img_telesahel_43ts");
  const card = page.getByRole("region", { name: "Refusée" });
  await expect(card).toContainText(`Motif · ${reason}`);
  await expect(card).toContainText(/Décision de Ben le 2\s+décembre à 08:40/u);
  await expect(page.getByRole("region", { name: "Fiche de l’image" })).toContainText(reason);
  await accessible(page);
  await shoot(page, "S02-photo-refusee", ["390", "1280"]);
});

test("S02 / Approbation d'une photo / représentative, décision peut-être enregistrée: the same words send the same key, If-Match the same version", async ({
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
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toBeEnabled();
  // Representative: no variant to find.
  await page.getByRole("radio", { name: /^représentative/u }).check();
  await page.getByRole("checkbox", { name: "L’image correspond à l’entrée décrite" }).check();
  const source = "Licence de l’agence Sahel Images, contrat 2026-14";
  await page.getByLabel("Source", { exact: true }).fill(source);
  await page.getByRole("radio", { name: "Licence" }).check();
  await page.getByLabel("Texte alternatif français").fill("Téléviseur 43 pouces, vu de face");
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await expect(result(page)).toBeFocused();
  await expect(page.getByLabel("Texte alternatif français")).toHaveValue("Téléviseur 43 pouces, vu de face");
  await expect(page.getByRole("radio", { name: "Licence" })).toBeChecked();

  // Sent again with nothing changed: the same key and version, so the API records it once (T54).
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-to-review-then-representative",
    createCatalogImageReadUrl: "example=web-photo-original",
    decideCatalogImage: "example=web-photo-approve-representative",
  });
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("Image approuvée");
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
  await expect(title(page)).toHaveText("Image img_telesahel_43ts");
  await expect(page.getByText("représentative", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Licence", { exact: true })).toBeVisible();
});

test("S02 / Approbation d'une photo / refus de l'API: a variant that can't take it said at the variant, a decision made meanwhile said, the words kept", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, {
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=web-photo-original",
    listStudioCatalog: "example=web-photo-variants",
    decideCatalogImage: "example=web-photo-decision-shows",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts?variante=t%C3%A9l%C3%A9sahel");
  await page.getByRole("radio", { name: /^exacte/u }).check();
  await page.getByRole("radio", { name: /Télésahel 32TS/u }).check();
  await page.getByRole("checkbox", { name: "L’image correspond à l’entrée décrite" }).check();
  await page.getByLabel("Source", { exact: true }).fill("Photographie Mon Bro");
  await page.getByRole("radio", { name: "Licence" }).check();
  await page.getByLabel("Texte alternatif français").fill("Téléviseur Télésahel 32TS, vu de face");
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(page.getByText(/Cette variante ne peut pas recevoir l’image/u)).toBeVisible();
  await expect(page.getByRole("radio", { name: /Télésahel 43TS/u })).toBeFocused();
  await expect(page.getByLabel("Texte alternatif français")).toHaveValue("Téléviseur Télésahel 32TS, vu de face");

  // Changed meanwhile and still to review: the form stays, with everything chosen and typed.
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=web-photo-original",
    listStudioCatalog: "example=web-photo-variants",
    decideCatalogImage: "example=web-photo-decision-conflict",
  });
  await page.getByLabel("Motif", { exact: true }).fill("Vue de face.");
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("L’image a changé");
  await expect(result(page)).toBeFocused();
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toBeEnabled();
  await expect(page.getByLabel("Motif", { exact: true })).toHaveValue("Vue de face.");
  await expect(page.getByLabel("Texte alternatif français")).toHaveValue("Téléviseur Télésahel 32TS, vu de face");
  await expect(page.getByRole("radio", { name: /Télésahel 32TS/u })).toBeChecked();
  await expect(page.getByRole("heading", { name: "Votre motif, non enregistré" })).toHaveCount(0);

  // Decided meanwhile (F53): the image read again as it now stands, the reason typed kept beside it.
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-rejected",
    createCatalogImageReadUrl: "example=web-photo-original",
    listStudioCatalog: "example=web-photo-variants",
    decideCatalogImage: "example=web-photo-decision-conflict",
  });
  await page.getByRole("radio", { name: /Télésahel 43TS/u }).check();
  await page.getByLabel("Motif", { exact: true }).fill("Vue de face conforme.");
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("L’image a changé");
  await expect(page.getByText("Vue de face conforme.")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Refusée" })).toContainText(
    "Motif · Un numéro de téléphone est visible sur le carton.",
  );
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toHaveCount(0);
  const keys = (await sent(`${IMAGE}/decisions`, "POST")).map((r) => r.idempotencyKey);
  expect(keys).toHaveLength(3);
  // Another body, another key.
  expect(new Set(keys).size).toBe(3);
  await accessible(page);
  await shoot(page, "S02-approbation-d-une-photo-conflit");
  // "Actualiser" leaves what was typed, and the page shows the decided image alone.
  await page.getByRole("link", { name: "Actualiser" }).click();
  await expect(page.getByText("Vue de face conforme.")).toHaveCount(0);
  await expect(title(page)).toHaveText("Image img_telesahel_43ts");
});

test("S02 / Photothèque: an image in each other state, and the original that can't be shown", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { getStudioCatalogImage: "example=web-photo-checking" });
  await page.goto("/catalogue/photos/img_web_checking");
  await expect(page.getByRole("heading", { name: "Vérification du fichier en cours" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Actualiser" })).toHaveAttribute(
    "href",
    "/catalogue/photos/img_web_checking",
  );
  await accessible(page);
  await shoot(page, "S02-photo-verification", ["390", "1280"]);

  await mock(context, { getStudioCatalogImage: "example=web-photo-refused" });
  await page.goto("/catalogue/photos/img_web_refused");
  await expect(page.getByRole("heading", { name: "Fichier refusé" })).toBeVisible();
  await expect(page.getByText("Les dimensions de l’image ne conviennent pas au catalogue.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ajouter une photo" })).toHaveAttribute(
    "href",
    "/catalogue/photos/nouvelle",
  );
  await accessible(page);
  await shoot(page, "S02-photo-fichier-refuse", ["390", "1280"]);

  await mock(context, { getStudioCatalogImage: "example=web-photo-revoked" });
  await page.goto("/catalogue/photos/img_ecranor_43ex1");
  await expect(title(page)).toHaveText("Image img_ecranor_43ex1");
  await expect(page.getByText("Retirée · version 4", { exact: true })).toBeVisible();
  await expect(page.getByText("Droits de la photographie à vérifier.").first()).toBeVisible();
  await expect(page.getByText("Aucune entrée ne la montre pour l’instant.")).toBeVisible();
  // Its derivatives withdrawn: the labelled box, never an image.
  await expect(page.locator(".recordgrid img")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-photo-retiree-fiche", ["390", "1280"]);

  // An original the browser couldn't draw (its link lapsed, storage failed): "Original indisponible"
  // in place of the squares, and no decision, since the identity can't be checked.
  await context.unroute(`${STORAGE}/**`);
  await storage(context, [], { originals: 404 });
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=web-photo-original",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(page.getByRole("heading", { name: "Original indisponible" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toHaveCount(0);
  await expect(page.locator(".previewsquare img")).toHaveCount(0);
  // Storage answers again: "Actualiser" asks for a new original and the decision opens (F54).
  await context.unroute(`${STORAGE}/**`);
  await storage(context);
  await page.getByRole("link", { name: "Actualiser" }).click();
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toBeEnabled();
  await expect(page.locator(".previewsquare img")).toHaveCount(3);

  // The read the API refuses (the contract's example points elsewhere than the storage origin): no
  // decision is offered, since the identity can't be checked.
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=url",
  });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(page.getByRole("heading", { name: "Original indisponible" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-photo-original-indisponible", ["390", "1280"]);

  // An id Studio wouldn't send: missing, and the API isn't asked.
  await resetSeen();
  await page.goto("/catalogue/photos/x%20y");
  await expect(page.getByRole("heading", { name: "Image introuvable", level: 1 })).toBeVisible();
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
  await expect(title(page)).toHaveText("Image img_telesahel_43ts");
  await expect.poll(() => outgoing.length).toBeGreaterThan(0);
  for (const request of outgoing) {
    expect(request.method()).toBe("GET");
    expect(new URL(request.url()).pathname.startsWith("/storage/v1/object/public/")).toBe(true);
  }
});

// S02 / Photo retirée (F27; cat §4.3; ADR-046; T54, T72): an approved image withdrawn from its page, with
// the reason, the replacement or the labelled placeholder, and the tick; the revocation made as F27
// draws it; one that got no answer retried under the same key; the API's refusals.
const REVOKE = "/catalogue/photos/img_telesahel_43ts/retirer";
const REVOCATIONS = `${IMAGE}/revocations`;
const REVOKE_ANSWERS = {
  getStudioCatalogImage: "example=web-photo-approved",
  listStudioCatalogImages: "example=web-photos-approved",
} as const;

test("S02 / Photo retirée: an approved image withdrawn, its entry showing the labelled placeholder, as F27 draws it (T54, T72)", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await page.getByRole("link", { name: "Retirer l’image" }).click();
  await expect(title(page)).toHaveText("Retirer l’image");
  await expect(page).toHaveURL(new RegExp(`${REVOKE}$`, "u"));
  // Read afresh, the page carries nothing it doesn't show (the image's record, read on its own page,
  // isn't this page's).
  await page.reload();
  await expect(page.getByRole("button", { name: "Retirer l’image" })).toBeEnabled();
  await nothingUnshown(page);
  nothingOfTheLibrary(await page.content());
  await expect(page.getByText("img_telesahel_43ts · version 3", { exact: true })).toBeVisible();
  // The entries that show it, and the replacements allowed on each: the family's representative look,
  // never the image itself, nor an exact one of another variant.
  await expect(page.getByRole("region", { name: "Entrées qui la montrent" })).toContainText(
    "Télésahel 43TS · 43 pouces",
  );
  const replacement = page.getByRole("group", { name: "Remplacement" });
  await expect(replacement.getByRole("radio")).toHaveCount(2);
  await expect(replacement.getByRole("radio", { name: /^Aucun · Emplacement sans visuel/u })).toBeChecked();
  await expect(replacement.getByRole("radio", { name: /img_smart_tv_43/u })).toBeVisible();
  await expect(replacement.getByRole("radio", { name: /img_ecranor_43ex1_v2/u })).toHaveCount(0);
  // Two choices need no search (F55).
  await expect(page.getByLabel("Rechercher")).toHaveCount(0);
  await expect(page.getByText("Un retrait ne s’annule pas")).toBeVisible();
  const [listed] = await sent(LIBRARY);
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "approved", limit: "100" });
  await confirmedBy(page, page.getByRole("button", { name: "Retirer l’image", exact: true }));
  await accessible(page);
  await shoot(page, "S02-retirer-une-image");

  // Nothing sent without the reason and the tick: each said at its field.
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(page.getByText("Indiquez le motif du retrait, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByText("Cochez la confirmation pour retirer l’image.")).toBeVisible();
  await expect(page.getByLabel("Motif", { exact: true })).toBeFocused();
  expect(await sent(REVOCATIONS, "POST")).toHaveLength(0);
  // Enter in the reason's field sends nothing: only the button revokes.
  await page.getByLabel("Motif", { exact: true }).fill("Droits de la photographie à vérifier.");
  await page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." }).check();
  await page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." }).press("Enter");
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
  await page.getByRole("button", { name: "Retirer l’image" }).click();

  await expect(title(page)).toHaveText("Image retirée");
  expect(answers).toHaveLength(1);
  nothingOfTheLibrary(answers[0] ?? "");
  await expect(title(page)).toBeFocused();
  const [revoked] = await sent(REVOCATIONS, "POST");
  expect(revoked?.ifMatch).toBe('"3"');
  expect(revoked?.idempotencyKey).toMatch(UUID);
  expect(revoked?.body).toEqual({ reason: "Droits de la photographie à vérifier." });
  await expect(page.getByText("img_telesahel_43ts · version 4")).toBeVisible();
  await expect(page.getByRole("heading", { name: "L’image publique est retirée" })).toBeVisible();
  const concerned = page.getByRole("region", { name: "Entrée concernée" });
  await expect(concerned).toContainText("Télésahel 43TS · 43 pouces");
  await expect(concerned).toContainText("Emplacement sans visuel");
  await expect(concerned).toContainText("Aucune autre image approuvée sélectionnée.");
  const recorded = page.getByRole("region", { name: "Action enregistrée" });
  await expect(recorded).toContainText(/Ben · 2\s+décembre à 11\s+h/u);
  await expect(recorded).toContainText("Droits de la photographie à vérifier.");
  await expect(page.getByRole("region", { name: "Offres et plans déjà convenus" })).toContainText(
    "L’identité, la version du produit et les conditions restent celles de leur instantané.",
  );
  await expect(page.getByRole("link", { name: "Choisir une image approuvée" })).toHaveAttribute(
    "href",
    "/catalogue/produits/var_telesahel_43ts#image",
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
  await page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." }).check();
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(result(page)).toHaveText("Retrait sans réponse");
  await expect(result(page)).toBeFocused();
  // What was chosen and typed stays.
  await expect(page.getByRole("radio", { name: /img_smart_tv_43/u })).toBeChecked();
  const reason = page.getByLabel("Motif", { exact: true });
  await expect(reason).toHaveValue("Image inexacte : ce n’est pas ce modèle.");
  // Locked, since the retry is the same send (F56): neither the reason, the image nor the tick moves.
  await expect(reason).toHaveAttribute("readonly", "");
  // `force`: the boxes read as disabled, and a press must still change nothing.
  await page.getByRole("radio", { name: /^Aucun/u }).click({ force: true });
  await expect(page.getByRole("radio", { name: /img_smart_tv_43/u })).toBeChecked();
  const tick = page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." });
  await tick.click({ force: true });
  await expect(tick).toBeChecked();
  await accessible(page);
  await shoot(page, "S02-retrait-sans-reponse", ["390", "1280"]);

  await mock(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke-replaced" });
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(title(page)).toHaveText("Image retirée");
  const tries = await sent(REVOCATIONS, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries[1]?.body).toEqual({
    reason: "Image inexacte : ce n’est pas ce modèle.",
    replacement_image_id: "img_smart_tv_43",
  });
  const concerned = page.getByRole("region", { name: "Entrée concernée" });
  await expect(concerned).toContainText("Image img_smart_tv_43");
  await expect(concerned).not.toContainText("Aucune autre image approuvée sélectionnée.");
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
  await page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." }).check();
  await resetSeen();
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(result(page)).toHaveText("L’image a changé");
  // The page read again, the words kept.
  await expect.poll(async () => (await sent(IMAGE)).length).toBeGreaterThan(0);
  await expect(page.getByLabel("Motif", { exact: true })).toHaveValue("Droits de la photographie à vérifier.");

  await mock(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke-replacement" });
  await page.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  const refused = page.getByText("Ce remplacement ne convient plus à chaque entrée qui montre l’image");
  await expect(refused).toBeVisible();
  // F57: the refused image is taken off, and the tick with it, so the next send is a new choice.
  const none = page.getByRole("radio", { name: /^Aucun/u });
  await expect(none).toBeFocused();
  await expect(page.getByRole("group", { name: "Remplacement" }).getByRole("radio", { checked: true })).toHaveCount(0);
  const again = page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." });
  await expect(again).not.toBeChecked();
  await expect(page.getByLabel("Motif", { exact: true })).toHaveValue("Droits de la photographie à vérifier.");
  await accessible(page);
  await shoot(page, "S02-retrait-remplacement-refuse", ["390", "1280"]);
  // Nothing chosen is never sent as the placeholder.
  const before = (await sent(REVOCATIONS, "POST")).length;
  await again.check();
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(none).toBeFocused();
  expect(await sent(REVOCATIONS, "POST")).toHaveLength(before);

  // Revoked meanwhile: the page, read again, says so, and offers nothing more to send.
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-revoked-telesahel",
    listStudioCatalogImages: "example=web-photos-approved",
    revokeCatalogImage: "example=web-photo-revoke-state",
  });
  await page.getByRole("radio", { name: /^Aucun/u }).check();
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(title(page)).toHaveText("Image déjà retirée");
  await expect(
    page.getByText("Cette image est déjà retirée : sa fiche garde le motif et la date du retrait."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Retirer l’image" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-image-deja-retiree", ["390", "1280"]);

  // A revoked image's page offers no revocation; its revocation page says it's done.
  await mock(context, { getStudioCatalogImage: "example=web-photo-revoked-telesahel" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(title(page)).toHaveText("Image img_telesahel_43ts");
  await expect(page.getByRole("link", { name: "Retirer l’image" })).toHaveCount(0);
  await page.goto(REVOKE);
  await expect(title(page)).toHaveText("Image déjà retirée");
  await expect(page.getByText("Votre tentative restée sans réponse l’a peut-être retirée.")).toHaveCount(0);

  // An administrator the API refuses all the same: the service's refusal with its reference, not a
  // missing role.
  await mock(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke-forbidden" });
  await page.goto(REVOKE);
  await page.getByLabel("Motif", { exact: true }).fill("Droits de la photographie à vérifier.");
  await page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." }).check();
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(page.getByRole("heading", { name: "Le service a refusé cette action." })).toBeVisible();
  await expect(page.getByText(/req_web_revoke_forbidden/u)).toBeVisible();

  // A role that can't revoke: no way to it from the image's page, and the page refused.
  await mock(context, { ...REVOKE_ANSWERS, getStudioOverview: "example=web-support" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await expect(title(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Retirer l’image" })).toHaveCount(0);
  await page.goto(REVOKE);
  await expect(title(page)).toHaveText("Accès refusé");
});

test("S02 / Approbation d'une photo: a refusal after a decision that got no answer says the decision may have been recorded, never that nothing changed", async ({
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
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toBeEnabled();
  await page.getByRole("radio", { name: /^représentative/u }).check();
  await page.getByRole("checkbox", { name: "L’image correspond à l’entrée décrite" }).check();
  await page.getByLabel("Source", { exact: true }).fill("Licence de l’agence Sahel Images, contrat 2026-14");
  await page.getByRole("radio", { name: "Licence" }).check();
  const alt = page.getByLabel("Texte alternatif français");
  await alt.fill("Téléviseur 43 pouces, vu de face");
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  // Edited, it goes under a new key, so the first one stays in doubt whatever this one's answer.
  await mock(context, { ...answers, decideCatalogImage: "code=422, example=INVALID_REQUEST" });
  await alt.fill("Téléviseur 43 pouces noir, vu de face");
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("Décision non enregistrée");
  await refusedInDoubt(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  const tries = await sent(`${IMAGE}/decisions`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
});

test("S02 / Retirer une image / liste longue: past a few replacements, a search by id or product beside a list of its own (R06)", async ({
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
  const replacement = page.getByRole("group", { name: "Remplacement" });
  // The Télésahel's own other photograph and the five looks; never the image itself nor the Écranor's.
  await expect(replacement.getByRole("radio")).toHaveCount(7);
  const search = page.getByLabel("Rechercher");
  await accessible(page);
  await shoot(page, "S02-retirer-une-image-liste-longue");

  // By product, without its accents or its case; "Aucun" always stays.
  await search.fill("SMART TV 32");
  await expect(replacement.getByRole("radio")).toHaveCount(2);
  await replacement.getByRole("radio", { name: /img_tv_32/u }).check();
  // The chosen one stays listed whatever is searched, so what will be sent is always on screen.
  await search.fill("telesahel");
  await expect(replacement.getByRole("radio", { name: /img_tv_32/u })).toBeChecked();
  await expect(replacement.getByRole("radio", { name: /img_telesahel_43ts_v2/u })).toBeVisible();
  await search.fill("zzz");
  await expect(replacement).toContainText("Aucun résultat pour ces filtres");
  await expect(replacement.getByRole("radio")).toHaveCount(2);
  await accessible(page);
  await search.fill("img_smart");
  await replacement.getByRole("radio", { name: /img_smart_tv_43/u }).check();
  // Enter in the search sends nothing.
  await page.getByLabel("Motif", { exact: true }).fill("Droits de la photographie à vérifier.");
  await page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." }).check();
  await search.press("Enter");
  expect(await sent(REVOCATIONS, "POST")).toHaveLength(0);
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(title(page)).toHaveText("Image retirée");
  const [revoked] = await sent(REVOCATIONS, "POST");
  expect(revoked?.body).toEqual({
    reason: "Droits de la photographie à vérifier.",
    replacement_image_id: "img_smart_tv_43",
  });
});

test("S02 / Photo retirée / plusieurs entrées: each entry in a box of its own, with its own way to another image (R08)", async ({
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
  await expect(page.getByRole("group", { name: "Remplacement" }).getByRole("radio")).toHaveCount(1);
  await page.getByLabel("Motif", { exact: true }).fill("Droits de la photographie à vérifier.");
  await page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." }).check();
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(title(page)).toHaveText("Image retirée");
  expect(await sent(`${SHARED}/revocations`, "POST")).toHaveLength(1);
  const concerned = page.getByRole("region", { name: "Entrées concernées" });
  await expect(concerned.getByRole("heading", { level: 3 })).toHaveText([
    "Télésahel 43TS · 43 pouces",
    "Écranor 43EX1 · 43 pouces",
  ]);
  const choose = concerned.getByRole("link", { name: /Choisir une image approuvée/u });
  await expect(choose).toHaveCount(2);
  await expect(choose.nth(0)).toHaveAttribute("href", "/catalogue/produits/var_telesahel_43ts#image");
  await expect(choose.nth(1)).toHaveAttribute("href", "/catalogue/produits/var_ecranor_43ex1#image");
  await expect(page.getByRole("link", { name: "Choisir une image approuvée Écranor 43EX1 · 43 pouces" })).toBeVisible();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S02-photo-retiree-plusieurs-entrees");
});

test("S02 / Retirer une image / sans réponse, modifiée pendant l'envoi: what was sent is what goes again, under the same key (T54)", async ({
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
  await page.getByRole("checkbox", { name: "Je confirme le retrait de cette image." }).check();
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  // On its way: nothing it holds can change any more.
  await expect(reason).toHaveAttribute("readonly", "");
  await page.getByRole("radio", { name: /^Aucun/u }).click({ force: true });
  await expect(family).toBeChecked();
  await expect(result(page)).toHaveText("Retrait sans réponse");
  await mock(context, { ...REVOKE_ANSWERS, revokeCatalogImage: "example=web-photo-revoke-replaced" });
  await page.getByRole("button", { name: "Retirer l’image" }).click();
  await expect(title(page)).toHaveText("Image retirée");
  const tries = await sent(REVOCATIONS, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);
  expect(tries[1]?.body).toEqual(tries[0]?.body);
});

/** The form of an image to review, filled for an approval as representative. */
async function fillRepresentative(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toBeEnabled();
  await page.getByRole("checkbox", { name: "L’image correspond à l’entrée décrite" }).check();
  await page.getByRole("radio", { name: /^représentative/u }).check();
  await page.getByRole("radio", { name: "Licence" }).check();
  await page.getByLabel("Source", { exact: true }).fill("Licence de l’agence Sahel Images, contrat 2026-14");
  await page.getByLabel("Texte alternatif français").fill("Téléviseur 43 pouces, vu de face");
  await page.getByLabel("Motif", { exact: true }).fill("Vue de face conforme.");
}

test("S02 / Approbation d'une photo / sans réponse, puis décidée: read again, the page says the decision may be this one, never that it wasn't recorded nor to send it again", async ({
  page,
  context,
}) => {
  await storage(context);
  const answers = {
    getStudioCatalogImage: "example=web-photo-to-review",
    createCatalogImageReadUrl: "example=web-photo-original",
  } as const;
  const maybe = page.getByText(
    /^Votre tentative précédente, restée sans réponse, est peut-être celle qui a été enregistrée/u,
  );
  await signedIn(context, { ...answers, decideCatalogImage: "code=502" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await fillRepresentative(page);
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  // "Actualiser" reads the image: approved.
  await mock(context, { getStudioCatalogImage: "example=web-photo-approved" });
  await page.getByRole("link", { name: "Actualiser" }).click();
  await expect(title(page)).toHaveText("Image img_telesahel_43ts");
  await expect(result(page)).toHaveCount(1);
  await expect(result(page)).toHaveText("L’image a changé");
  await expect(maybe).toBeVisible();
  await expect(page.getByText(/Envoyez-la à nouveau/u)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Image approuvée" })).toContainText(/Décision de Ben/u);
  await expect(page.getByRole("heading", { name: "Votre motif, non enregistré" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-approbation-d-une-photo-peut-etre", ["390", "1280"]);

  // The same, found out by another send: changed after the first, refused since the image is decided.
  await mock(context, { ...answers, decideCatalogImage: "code=502" });
  await page.getByRole("link", { name: "Actualiser" }).click();
  await fillRepresentative(page);
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("Décision peut-être enregistrée");
  await page.getByLabel("Texte alternatif français").fill("Téléviseur 43 pouces noir, vu de face");
  await mock(context, {
    getStudioCatalogImage: "example=web-photo-approved",
    decideCatalogImage: "example=web-photo-decision-conflict",
  });
  await page.getByRole("button", { name: "Approuver l’image" }).click();
  await expect(result(page)).toHaveText("L’image a changé");
  await expect(maybe).toBeVisible();
  await expect(page.getByRole("heading", { name: "Votre motif, non enregistré" })).toHaveCount(0);
});

test("S02 / Approbation d'une photo / original indisponible en cours de route: read again, the original comes back with everything chosen and typed (F54)", async ({
  page,
  context,
}) => {
  await storage(context);
  const answers = { getStudioCatalogImage: "example=web-photo-to-review" } as const;
  await signedIn(context, { ...answers, createCatalogImageReadUrl: "example=web-photo-original" });
  await page.goto("/catalogue/photos/img_telesahel_43ts");
  await fillRepresentative(page);
  await mock(context, { ...answers, createCatalogImageReadUrl: "example=url" });
  await page.getByRole("link", { name: "Actualiser" }).click();
  await expect(page.getByRole("heading", { name: "Original indisponible" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toHaveCount(0);
  await mock(context, { ...answers, createCatalogImageReadUrl: "example=web-photo-original" });
  await page.getByRole("link", { name: "Actualiser" }).click();
  await expect(page.getByRole("button", { name: "Approuver l’image" })).toBeEnabled();
  await expect(page.getByRole("heading", { name: "Aperçus carrés · fond neutre" })).toBeFocused();
  await expect(page.getByRole("checkbox", { name: "L’image correspond à l’entrée décrite" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Licence" })).toBeChecked();
  await expect(page.getByLabel("Texte alternatif français")).toHaveValue("Téléviseur 43 pouces, vu de face");
  await expect(page.getByLabel("Motif", { exact: true })).toHaveValue("Vue de face conforme.");
});
