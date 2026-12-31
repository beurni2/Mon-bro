// S04 / Détails de boutiques signalés against the contract's mock (ADR-092; spec §19; studio §8.4; T6, T7, T9, T13,
// T14, T15, T54): the list of what shops say of a product or of themselves, written, photographed or recorded, that buyers
// reported; one report, with the recording heard only at the press, from an address asked for then and kept by the
// page alone; and an admin's decision, kept or hidden with a reason, checked before it's sent. Never who reported.
// The sound is a silent file written here: the browser of the tests plays no AAC, which the shops' recordings are.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { OWN_PHOTOS, RECORDING } from "./details-fixtures.ts";
import {
  accessible,
  BASE,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";
import { STORAGE } from "./photo-fixtures.ts";
import { pictures, storage } from "./storage.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TOKEN = "mock-access-token-studio";
const HERE = "/assistance/signalements/details";
const RICE = `${HERE}/rpt_details_wend_riz`;
const REPORTS = "/v1/studio/details-reports";
const HIDDEN_REASON = "Numéro de téléphone donné dans l’enregistrement.";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

/** Silence as a WAV file: 8,000 samples a second, a byte each. */
function silence(seconds: number): Buffer {
  const samples = Buffer.alloc(8000 * seconds, 0x80);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0, "ascii");
  head.writeUInt32LE(36 + samples.length, 4);
  head.write("WAVEfmt ", 8, "ascii");
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(8000, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write("data", 36, "ascii");
  head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}

/** Answers the storage host with the sound, or with a refusal, once `until` is over, and says what was asked of it. */
async function sound(context: BrowserContext, status = 200, until?: Promise<void>): Promise<string[]> {
  const asked: string[] = [];
  await context.route(`${STORAGE}/**`, async (route) => {
    asked.push(route.request().url());
    await until;
    await route.fulfill(
      status === 200
        ? { status, headers: { "content-type": "audio/wav" }, body: silence(14) }
        : { status, headers: { "content-type": "application/json" }, body: "{}" },
    );
  });
  return asked;
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const queryOf = (path: string) => Object.fromEntries(new URLSearchParams(path.split("?")[1] ?? ""));
const rows = (page: Page, name = "Détails de boutiques signalés") =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const filters = (page: Page) => page.getByRole("form", { name: "Filtrer la liste" });
const decision = (page: Page) => page.getByRole("region", { name: "Décision", exact: true });
const said = (page: Page) => page.getByRole("region", { name: "Ce que dit la boutique", exact: true });
const listen = (page: Page) => page.getByRole("button", { name: /^Écouter l’enregistrement/u });
const player = (page: Page) => page.locator("audio");
const result = (page: Page) => page.locator("#result-title");

/** Nothing of the answers the page doesn't show reaches its HTML or its server components' payload (T9), nor the
 * recording's address before anyone asks for it (T14). */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await page.content();
  for (const hidden of [
    "sdt_",
    "var_riz_parfume_25kg",
    "var_huile_5l",
    "var_sucre_1kg",
    "mer_alimentation_wend",
    "mer_maison_awa",
    "zone_pissy",
    "zone_gounghin",
    "usr_founder",
    "/object/sign/monbro-private",
    "web-voice",
  ]) {
    expect(html).not.toContain(hidden);
  }
}

test("S04 / Détails de boutiques signalés: what shops said, reported, the oldest first, then every one", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioDetailsReports: "example=web-details-queue" });
  await page.goto(HERE);
  await expect(title(page)).toHaveText("Détails de boutiques signalés");
  await standsIn(page, "Assistance", { tab: "Signalements" });
  await expect(page.getByText(/^Dernière actualisation · 2\s+décembre à 10\s+h$/u)).toBeVisible();
  const [listed] = await sent(REPORTS);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "open" });
  await expect(rows(page)).toHaveText([
    /^Riz de cette année, sac bien fermé\. On peut le mettre sur ta moto\.\s*Enregistrement de 14\s+s\s*Riz parfumé Marque du Marché · 25 kg · Alimentation Wend · Pissy\s*Coordonnées personnelles\s*2\s+décembre à 09:40\s*À examiner\s*Examiner/u,
    /^Enregistrement de 28\s+s\s*Huile végétale Marque du Marché · 5 L · Maison Awa · Gounghin\s*Propos abusifs\s*2\s+décembre à 09:45\s*À examiner\s*Examiner/u,
  ]);
  await expect(
    page.getByRole("link", {
      name: "Examiner les détails de Riz parfumé Marque du Marché · 25 kg, Alimentation Wend · Pissy, signalés le 2 décembre à 09:40",
    }),
  ).toHaveAttribute("href", RICE);
  await expect(
    page.getByRole("navigation", { name: "Pages de la liste" }).getByRole("link", { name: "Page suivante" }),
  ).toHaveAttribute("href", `${HERE}?curseur=page-2`);
  await nothingUnshown(page);
  await accessible(page);

  // Every report: no state in the API's query; each row says where its report stands, and its link brings the choice.
  await mock(context, { listStudioDetailsReports: "example=web-details-all" });
  await filters(page).getByRole("combobox", { name: "État" }).selectOption({ label: "Tous" });
  await expect(page).toHaveURL(`${BASE}${HERE}?etat=tous`);
  expect(queryOf((await sent(REPORTS)).at(-1)?.path ?? "")).toEqual({});
  const every = rows(page, "Détails de boutiques signalés filtrés");
  await expect(every.locator('[data-label="État"]')).toHaveText(["Détails masqués", "À examiner", "Détails conservés"]);
  await expect(page.getByRole("link", { name: /^Voir les détails de Riz/u })).toHaveAttribute(
    "href",
    `${RICE}?etat=tous`,
  );
  await page.reload();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S04-details-signales");
});

test("S04 / Détails de boutiques signalés / vide and an old page: nothing to examine, nothing for this filter, the first page", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioDetailsReports: "example=empty" });
  await page.goto(HERE);
  await expect(page.getByRole("heading", { name: "Aucun détail à examiner" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S04-details-signales-vide", ["390", "1280"]);
  await page.goto(`${HERE}?etat=decided`);
  await expect(page.getByRole("heading", { name: "Aucun résultat pour ces filtres" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", HERE);

  await mock(context, { listStudioDetailsReports: "example=web-details-page-emptied" });
  await resetSeen();
  await page.goto(`${HERE}?curseur=page-2`);
  await expect(page).toHaveURL(`${BASE}${HERE}`);
  await expect(rows(page)).toHaveCount(2);

  await mock(context, { listStudioDetailsReports: "example=web-details-bad-cursor" });
  await resetSeen();
  await page.goto(`${HERE}?etat=decided&curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${HERE}?etat=decided`);
  const asked = (await sent(REPORTS)).map((r) => queryOf(r.path));
  expect(asked[0]).toEqual({ state: "decided", cursor: "old-page" });
  expect(asked.at(-1)).toEqual({ state: "decided" });
  await expect(page.getByRole("heading", { name: "Détails de boutiques signalés indisponibles" })).toBeVisible();
});

test("S04 / Détails signalés: the recording is asked for at the press and played, and an admin hides all of it, once", async ({
  page,
  context,
}) => {
  const asked = await sound(context);
  await signedIn(context, {
    getStudioDetailsReport: "example=web-details-open-then-hidden",
    getStudioDetailsRecording: "example=web-details-recording",
    decideStudioDetailsReport: "example=hidden",
  });
  await page.goto(RICE);
  await expect(title(page)).toHaveText("Examiner des détails signalés");
  await expect(page).toHaveTitle(/Détails signalés/u);
  await standsIn(page, "Assistance", { back: "Détails" });
  await expect(wayBack(page)).toHaveAttribute("href", HERE);
  await expect(
    page.getByText("Riz parfumé Marque du Marché · 25 kg · Alimentation Wend · Pissy", { exact: true }),
  ).toBeVisible();
  await expect(said(page).getByRole("blockquote")).toHaveText(/^Riz de cette année, sac bien fermé\./u);
  await expect(said(page)).toContainText(
    /Ajouté par la boutique le 2\s+décembre à 08:40.*Ces détails sont encore sur le produit de la boutique\./su,
  );
  await expect(page.getByRole("region", { name: "Signalement", exact: true })).toHaveText(
    /Coordonnées personnelles\s*La boutique donne son numéro dans l’enregistrement\.\s*Reçu le 2\s+décembre à 09:40$/u,
  );
  // Nothing asked for, and nothing played, before the press.
  await expect(listen(page)).toHaveText(/^Écouter l’enregistrement · 14\s+s$/u);
  await expect(player(page)).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S04-details-signale");
  expect(await sent(`${REPORTS}/rpt_details_wend_riz/recording`)).toHaveLength(0);
  expect(asked).toEqual([]);

  await listen(page).click();
  await expect(player(page)).toHaveAttribute("src", RECORDING);
  await expect(player(page)).toBeFocused();
  await expect(player(page)).toHaveAccessibleName("Enregistrement de la boutique");
  // Heard here, never kept: the player offers no file to save (T14).
  await expect(player(page)).toHaveAttribute("controlslist", "nodownload");
  // It plays, under Studio's own content security policy (src/headers.ts).
  await expect.poll(() => player(page).evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
  const [heard] = await sent(`${REPORTS}/rpt_details_wend_riz/recording`);
  expect(heard).toMatchObject({ bearer: TOKEN });
  expect(new Set(asked)).toEqual(new Set([RECORDING]));
  await expect(page).toHaveURL(`${BASE}${RICE}`);
  await accessible(page);
  await shoot(page, "S04-details-signale-ecoute", ["390", "1280"]);

  // What it does, to what, and why, and that it settles every open report of all it hides.
  await page.getByRole("radio", { name: /Masquer ces détails/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill(HIDDEN_REASON);
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
  const facts = decision(page).locator(".facts");
  await expect(facts.locator("dt")).toHaveText(["Décision", "Ce que dit la boutique", "Motif"]);
  await expect(facts.locator("dd").nth(0)).toHaveText(
    /^Masquer ces détails\s*Sur ce produit, plus aucun acheteur ne les voit ni ne les entend, même sur une offre déjà envoyée\. Les autres détails de la boutique sur ce produit, avec le même texte, une même photo ou le même enregistrement, sont masqués aussi, en entier\./u,
  );
  // The words and the recording: the decision takes both.
  await expect(facts.locator("dd").nth(1)).toHaveText(
    /^Riz de cette année, sac bien fermé\. On peut le mettre sur ta moto\.\s*Enregistrement de 14\s+s$/u,
  );
  await expect(
    page.getByText(
      "Cette décision vaut pour tous les signalements encore ouverts de ces détails et de ceux masqués avec eux.",
    ),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S04-details-signale-verification", ["390", "1280"]);
  expect(await sent(`${REPORTS}/rpt_details_wend_riz/decision`, "POST")).toHaveLength(0);
  await page.getByRole("button", { name: "Confirmer et masquer ces détails" }).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  const posts = await sent(`${REPORTS}/rpt_details_wend_riz/decision`, "POST");
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ bearer: TOKEN, ifMatch: null, body: { outcome: "hidden", reason: HIDDEN_REASON } });
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  // Read again: the decision in place of the form, and where the details stand now.
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(title(page)).toHaveText("Détails signalés");
  await expect(page.locator(".page-head .badge")).toHaveText("Détails masqués");
  await expect(said(page)).toContainText("Les acheteurs ne voient plus ces détails.");
  await expect(decision(page)).toContainText(/Détails masqués.*Ben · 2\s+décembre à 10:20.*Numéro de téléphone/su);
  await shoot(page, "S04-details-signale-decide", ["390", "1280"]);
  await page.reload();
  await nothingUnshown(page);
  await accessible(page);
});

test("S04 / Détails signalés / photos: the shop's own photos, small, each opened whole, and hidden with the rest", async ({
  page,
  context,
}) => {
  const asked = await pictures(page);
  await signedIn(context, {
    listStudioDetailsReports: "example=web-details-photos-queue",
    getStudioDetailsReport: "example=web-details-photos-then-hidden",
    decideStudioDetailsReport: "example=hidden",
  });
  // The list says how many there are, and holds none of their addresses (T14).
  await page.goto(HERE);
  await expect(rows(page)).toHaveText([
    /^Riz de cette année.*3 photos · Enregistrement de 14\s+s\s*Riz parfumé/su,
    /^1 photo\s*Huile végétale/u,
  ]);
  await nothingUnshown(page);
  expect(asked).toEqual([]);
  await accessible(page);
  await page.goto(RICE);
  const photos = said(page).getByRole("link", { name: /^Photo [123], s’ouvre dans un nouvel onglet$/u });
  await expect(photos).toHaveCount(3);
  for (const [index, photo] of OWN_PHOTOS.entries()) {
    const link = photos.nth(index);
    await expect(link).toHaveAttribute("href", photo.whole);
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link).toHaveAttribute("target", "_blank");
    // Drawn, under Studio's own content security policy (src/headers.ts).
    await expect
      .poll(() => link.locator("img").evaluate((image: HTMLImageElement) => [image.src, image.naturalWidth]))
      .toEqual([photo.small, 320]);
  }
  // The whole ones wait for a press (T52).
  expect(new Set(asked.map((request) => request.url))).toEqual(new Set(OWN_PHOTOS.map((photo) => photo.small)));
  expect(asked.every((request) => request.headers["referer"] === undefined)).toBe(true);
  await expect(said(page)).toContainText(
    /Ouvrez une photo pour la voir en grand, jusqu’au 2\s+décembre à 11\s+h\. Ensuite, rechargez la page\./u,
  );
  // The addresses name their uploads; the answer's own `id`s stay on Studio's server (T9), so none stands by itself in
  // the page or its payload.
  expect(await page.content()).not.toMatch(/upl_wend_riz_1\\?"/u);
  await accessible(page);
  await shoot(page, "S04-details-signale-photos");

  await page.getByRole("radio", { name: /Masquer ces détails/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Les photos montrent un autre produit.");
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(decision(page).locator(".facts dd").nth(1)).toHaveText(
    /^Riz de cette année.*3 photos · Enregistrement de 14\s+s$/su,
  );
  await page.getByRole("button", { name: "Confirmer et masquer ces détails" }).click();
  await expect(result(page)).toHaveText("Décision enregistrée");
  await expect(said(page)).toContainText("Les acheteurs ne voient plus ces détails.");
  await expect(photos).toHaveCount(3);
});

test("S04 / Détails signalés / une photo seule: nothing to read or hear, and a photo that can't be drawn keeps its name", async ({
  page,
  context,
}) => {
  await storage(context);
  await signedIn(context, { getStudioDetailsReport: "example=web-details-photo-alone" });
  await page.goto(`${HERE}/rpt_details_awa_huile`);
  await expect(said(page).getByRole("blockquote")).toHaveCount(0);
  await expect(listen(page)).toHaveCount(0);
  const photo = said(page).getByRole("link", { name: "Photo 1, s’ouvre dans un nouvel onglet" });
  await expect(photo.locator("img")).toHaveAttribute("alt", "Photo 1");
  const box = await photo.locator("img").boundingBox();
  expect(Math.round(box?.width ?? 0)).toBe(Math.round(box?.height ?? 1));
  await expect(said(page)).toContainText(/Ouvrez la photo pour la voir en grand/u);
  await accessible(page);
  await shoot(page, "S04-details-signale-photo-non-lue", ["390", "1280"]);

  // An address the project's storage didn't sign is never opened from here (T15): said, and the rest of the page stands.
  await mock(context, { getStudioDetailsReport: "example=web-details-photos-elsewhere" });
  await page.goto(RICE);
  await expect(said(page)).toContainText("Les photos n’ont pas pu être affichées. Rechargez la page.");
  await expect(said(page).getByRole("link")).toHaveCount(0);
  await expect(said(page).getByRole("blockquote")).toBeVisible();
  await expect(decision(page).getByRole("radio")).toHaveCount(2);
  await accessible(page);
  await shoot(page, "S04-details-signale-photos-indisponibles", ["390", "1280"]);
  await page.reload();
  expect(await page.content()).not.toContain("storage.example.invalid");
});

test("S04 / Détails signalés / la boutique: what a shop says of itself names no product, and hiding it says what it does", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioDetailsReports: "example=web-details-with-shop",
    getStudioDetailsReport: "example=web-details-shop",
  });
  await page.goto(HERE);
  await expect(rows(page).nth(1)).toHaveText(
    /^Ouverts depuis 2015, face à la station-service\.\s*Enregistrement de 20\s+s\s*Présentation de la boutique · Maison Awa · Gounghin/u,
  );
  const link = page.getByRole("link", {
    name: "Examiner les détails de la boutique Maison Awa · Gounghin, signalés le 2 décembre à 09:55",
  });
  await expect(link).toHaveAttribute("href", `${HERE}/rpt_details_awa_boutique`);
  await link.click();
  await expect(page.getByText("Présentation de la boutique · Maison Awa · Gounghin", { exact: true })).toBeVisible();
  await expect(said(page)).toContainText("Ces détails sont encore ceux de la boutique.");
  await expect(listen(page)).toHaveText(/^Écouter l’enregistrement · 20\s+s$/u);
  await expect(decision(page)).toContainText(
    "Sur la page de la boutique, plus aucun acheteur ne les lit ni ne les entend.",
  );
  await expect(page.locator("main")).not.toContainText(/produit de la boutique|Sur ce produit/u);
  await page.reload();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S04-details-signale-boutique");
});

test("S04 / Détails signalés: the player goes before its address stops working, and the button comes back", async ({
  page,
  context,
}) => {
  await sound(context);
  await signedIn(context, {
    getStudioDetailsReport: "example=web-details-recorded",
    getStudioDetailsRecording: "example=web-details-recording-soon",
  });
  await page.clock.install();
  await page.goto(`${HERE}/rpt_details_awa_huile`);
  // A recording alone: no words to quote.
  await expect(said(page).getByRole("blockquote")).toHaveCount(0);
  await listen(page).click();
  await expect(player(page)).toBeFocused();
  await page.clock.runFor(6500);
  await expect(player(page)).toHaveCount(1);
  await page.clock.runFor(1000);
  await expect(player(page)).toHaveCount(0);
  await expect(listen(page)).toBeFocused();
  // Pressed again, a new address.
  await listen(page).click();
  await expect(player(page)).toHaveCount(1);
  expect(await sent(`${REPORTS}/rpt_details_awa_huile/recording`)).toHaveLength(2);
});

test("S04 / Détails signalés: a recording that can't be heard says so, and what can be done", async ({
  page,
  context,
}) => {
  const refused = page.locator("#recording-said");
  await sound(context, 400);
  await signedIn(context, {
    getStudioDetailsReport: "example=web-details-open",
    getStudioDetailsRecording: "example=web-details-recording",
  });
  await page.goto(RICE);
  // The storage refuses the address.
  await listen(page).click();
  await expect(refused).toHaveText("L’enregistrement n’a pas pu être lu. Réessayez.");
  await expect(refused).toBeFocused();
  await expect(player(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S04-details-signale-non-lu", ["390", "1280"]);
  // The API doesn't answer: the same, and the button stays.
  await mock(context, {
    getStudioDetailsReport: "example=web-details-open",
    getStudioDetailsRecording: "code=502",
  });
  await listen(page).click();
  await expect(refused).toHaveText("L’enregistrement n’a pas pu être lu. Réessayez.");
  await expect(listen(page)).toBeEnabled();
  // The recording is no longer there: said, and nothing left to press.
  await mock(context, {
    getStudioDetailsReport: "example=web-details-open",
    getStudioDetailsRecording: "example=web-details-recording-gone",
  });
  await listen(page).click();
  await expect(refused).toHaveText("Cet enregistrement n’est plus disponible.");
  await expect(listen(page)).toHaveCount(0);
  // A role that changed: refused, without signing out.
  await mock(context, {
    getStudioDetailsReport: "example=web-details-open",
    getStudioDetailsRecording: "example=web-details-recording-forbidden",
  });
  await page.reload();
  await listen(page).click();
  await expect(refused).toHaveText("Le service a refusé cette action.");
  await expect(page.getByText("Référence req_web_recording_forbidden")).toBeVisible();
  await expect(decision(page).getByRole("radio")).toHaveCount(2);
});

test("S04 / Détails signalés: a recording that fails late never takes the focus from the decision", async ({
  page,
  context,
}) => {
  let answer = (): void => undefined;
  const until = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await sound(context, 400, until);
  await signedIn(context, {
    getStudioDetailsReport: "example=web-details-open",
    getStudioDetailsRecording: "example=web-details-recording",
  });
  await page.goto(RICE);
  await listen(page).click();
  await expect(player(page)).toBeFocused();
  const reason = page.getByRole("textbox", { name: "Motif" });
  await reason.fill("Numéro donné");
  answer();
  await expect(page.locator("#recording-said")).toHaveText("L’enregistrement n’a pas pu être lu. Réessayez.");
  await expect(reason).toBeFocused();
});

test("S04 / Détails signalés: the wait for a recording holds no other page back, and a session that ended signs out", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioDetailsReport: "example=web-details-open",
    listStudioDetailsReports: "example=web-details-queue",
    getStudioDetailsRecording: "wait=5, example=web-details-recording",
  });
  await page.goto(RICE);
  await listen(page).click();
  await expect(page.getByRole("button", { name: "Préparation de l’enregistrement…" })).toBeDisabled();
  await wayBack(page).click();
  await expect(title(page)).toHaveText("Détails de boutiques signalés", { timeout: 3000 });
  await expect(page).toHaveURL(`${BASE}${HERE}`);

  await mock(context, {
    getStudioDetailsReport: "example=web-details-open",
    getStudioDetailsRecording: "code=401, example=UNAUTHENTICATED",
  });
  await page.goto(RICE);
  await listen(page).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
  expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain("__Host-mb_session");
});

test("S04 / Détails signalés / accès refusé, indisponible: the list and a report say so, without signing out", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    listStudioDetailsReports: "example=web-details-queue-forbidden",
    getStudioDetailsReport: "example=web-details-forbidden",
  });
  await page.goto(HERE);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Référence req_web_queue_forbidden")).toBeVisible();
  await page.goto(RICE);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByText("Référence req_web_details_forbidden")).toBeVisible();
  await mock(context, { getStudioDetailsReport: "code=502" });
  await page.goto(`${RICE}?etat=tous`);
  await expect(title(page)).toHaveText("Détails signalés indisponibles");
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${RICE}?etat=tous`);
  expect((await context.cookies()).map((cookie) => cookie.name)).toContain("__Host-mb_session");
});

test("S04 / Détails signalés / déjà décidé: another report of the details decided first, said, the reason kept", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioDetailsReport: "example=web-details-open-then-hidden",
    decideStudioDetailsReport: "example=web-details-already-decided",
  });
  await page.goto(RICE);
  await page.getByRole("radio", { name: /Conserver ces détails/u }).check();
  await page.getByRole("textbox", { name: "Motif" }).fill("Aucun numéro dans l’enregistrement.");
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  // Kept, it settles the reports of these details alone.
  await expect(
    page.getByText("Cette décision vaut pour tous les signalements encore ouverts de ces détails.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirmer et conserver ces détails" }).click();
  await expect(result(page)).toHaveText("Signalement déjà décidé");
  await expect(page.getByRole("alert").filter({ has: result(page) })).toContainText(
    /Votre motif, non enregistré\s*Aucun numéro dans l’enregistrement\./u,
  );
  await expect(decision(page)).toContainText(/Détails masqués/u);
});

test("S04 / Détails signalés / support: what the shop changed since is said, and the decision is an admin's", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    getStudioDetailsReport: "example=web-details-written-kept",
  });
  await page.goto(`${HERE}/rpt_details_wend_sucre?etat=tous`);
  await expect(page.locator(".page-head .badge")).toHaveText("Détails conservés");
  await expect(said(page)).toContainText(
    /Sucre fin, bien sec\..*Ces détails ne sont plus sur le produit\. De nouveaux détails de la boutique peuvent encore reprendre le même texte, une même photo ou le même enregistrement\. Une offre déjà envoyée peut aussi garder ce texte ou cet enregistrement\./su,
  );
  // Words alone: nothing to hear.
  await expect(listen(page)).toHaveCount(0);
  await expect(wayBack(page)).toHaveAttribute("href", `${HERE}?etat=tous`);
  await mock(context, { getStudioOverview: "example=web-support", getStudioDetailsReport: "example=web-details-open" });
  await page.goto(RICE);
  await expect(decision(page)).toHaveText(/^Décision\s*Seul un administrateur peut décider de ce signalement\.$/u);
  await expect(listen(page)).toBeVisible();
  await nothingUnshown(page);
  await accessible(page);
});

test("S04 / Détails signalés: a report that isn't there, or an id Studio wouldn't send, is missing", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioDetailsReport: "example=web-details-missing" });
  await page.goto(`${HERE}/rpt_details_gone`);
  await expect(title(page)).toHaveText("Détails signalés introuvables");
  await resetSeen();
  await page.goto(`${HERE}/..%2Fx`);
  await expect(title(page)).toHaveText("Détails signalés introuvables");
  expect(await sent(`${REPORTS}/..%2Fx`)).toHaveLength(0);
});
