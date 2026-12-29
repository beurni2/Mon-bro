// Studio's searches answer while their words are typed, with no button to press (the founder's request of
// 28 December 2026; ADR-081; studio §14.3): a list is asked for once the words rest, never for each
// letter, and a choice at once; the words and the focus stay whatever is answered meanwhile; a link and
// Back draw the fields again; without a connection nothing is lost; before the page's scripts run the
// form still sends. A search the API counts waits for the number to be whole, keeps it out of the
// address (T13), and never shows another number's accounts.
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
  studioSession,
} from "./helpers.ts";

const LIST = "/catalogue/produits";
const ENTRIES = "/v1/studio/catalog-entries";
const ACCOUNTS = "/v1/studio/account-searches";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const search = (page: Page) => page.getByRole("search", { name: "Chercher dans la liste" });
const words = (page: Page) => search(page).getByRole("searchbox");
const says = (page: Page) => search(page).getByRole("status");
const asked = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>> = {},
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await page.goto(path);
  await expect(title(page)).toBeVisible();
  await resetSeen();
}

test("a list answers once the words rest: no button, one request, the words and the focus kept", async ({
  page,
  context,
}) => {
  await open(page, context, LIST);
  await expect(search(page).getByRole("button")).toHaveCount(0);
  await mock(context, { listStudioCatalog: "example=nothing" });
  await words(page).pressSequentially("télé 43", { delay: 40 });
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9l%C3%A9+43`);
  await expect(page.getByRole("region", { name: "Aucun produit ne correspond" })).toBeVisible();
  expect((await asked(ENTRIES)).map((r) => r.path)).toEqual([`${ENTRIES}?q=t%C3%A9l%C3%A9+43`]);
  await expect(words(page)).toBeFocused();
  await expect(words(page)).toHaveValue("télé 43");
  // Said to a screen reader, whose focus hasn't moved.
  await expect(says(page)).toHaveText("Aucun résultat");
  await accessible(page);

  // Emptied, the whole list is back.
  await mock(context, {});
  await words(page).fill("");
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(page.getByRole("table", { name: "Produits du catalogue" })).toBeVisible();
  await expect(words(page)).toBeFocused();
  await expect(says(page)).toHaveText("Page à jour");
});

test("what's typed while an answer is on its way stays, and is asked for in its turn", async ({ page, context }) => {
  await open(page, context, LIST);
  await mock(context, { listStudioCatalog: "wait=1" });
  await words(page).pressSequentially("tél");
  await expect(says(page)).toHaveText("Recherche…");
  await words(page).pressSequentially("ésahel");
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9l%C3%A9sahel`);
  await expect(says(page)).toHaveText("Page à jour");
  await expect(words(page)).toHaveValue("télésahel");
  await expect(words(page)).toBeFocused();
  expect((await asked(ENTRIES)).at(-1)?.path).toBe(`${ENTRIES}?q=t%C3%A9l%C3%A9sahel`);
  // On its way, it stands in the form's corner, and nothing moves.
  await mock(context, { listStudioCatalog: "wait=5" });
  await words(page).fill("télésahel 43");
  await expect(says(page)).toHaveText("Recherche…");
  await page.waitForTimeout(500);
  await shoot(page, "S02-catalogue-recherche-en-cours", ["1280"]);
});

test("a choice is asked for at once and is a step Back undoes; a link clears the words with it", async ({
  page,
  context,
}) => {
  await open(page, context, LIST);
  const state = search(page).getByRole("combobox", { name: "État" });
  await state.selectOption({ label: "Publié" });
  await expect(page).toHaveURL(`${BASE}${LIST}?statut=published`);
  await words(page).fill("télé");
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9l%C3%A9&statut=published`);
  await page.goBack();
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(words(page)).toHaveValue("");
  await expect(state).toHaveValue("");

  await words(page).fill("télé");
  await search(page).getByRole("link", { name: "Effacer les filtres" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(words(page)).toHaveValue("");
});

test("without a connection the page and the words stay, and the search goes once it's back", async ({
  page,
  context,
}) => {
  await open(page, context, LIST);
  await context.setOffline(true);
  await words(page).fill("télé");
  await expect(
    search(page).getByText("Pas de connexion. La recherche partira dès son retour.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("table", { name: "Produits du catalogue" })).toBeVisible();
  expect(page.url()).toBe(`${BASE}${LIST}`);
  await context.setOffline(false);
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9l%C3%A9`);
  await expect(words(page)).toHaveValue("télé");
  await expect(search(page).getByRole("alert")).toHaveCount(0);
});

test("on a phone, the words and the choices answer the same way, and the choices stay open", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, context, LIST);
  await search(page).getByText("Filtrer").click();
  const state = search(page).getByRole("combobox", { name: "État" });
  await state.selectOption({ label: "Publié" });
  await expect(page).toHaveURL(`${BASE}${LIST}?statut=published`);
  await expect(state).toBeVisible();
  await words(page).fill("télé");
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9l%C3%A9&statut=published`);
  await expect(words(page)).toBeFocused();
});

test("a search that failed goes again with Enter, the same words in the field", async ({ page, context }) => {
  await open(page, context, "/catalogue/fusion");
  const form = page.getByRole("search");
  const field = form.getByRole("searchbox");
  await mock(context, { listStudioCatalog: "code=502" });
  await field.fill("tv");
  const failed = page.getByText("La recherche ne répond pas pour le moment. Réessayez.");
  await expect(failed.first()).toBeVisible();
  await expect(form.getByRole("status")).toHaveText("La recherche ne répond pas pour le moment. Réessayez.");
  await mock(context, { listStudioCatalog: "example=web-tv-search" });
  await field.press("Enter");
  await expect(page.getByRole("region", { name: "Résultats pour « tv »" })).toBeVisible();
  await expect(failed).toHaveCount(0);
  await expect(field).toBeFocused();
});

test("a list that can't be read keeps the words, the focus and what's typed since", async ({ page, context }) => {
  await open(page, context, LIST);
  await mock(context, { listStudioCatalog: "code=502" });
  await words(page).pressSequentially("tél");
  await expect(page.getByRole("alert", { name: "Catalogue indisponible" })).toBeVisible();
  await expect(words(page)).toBeFocused();
  // Its alert says it: nothing else does.
  await expect(says(page)).toBeEmpty();
  await mock(context, {});
  await words(page).pressSequentially("ésahel");
  await expect(page.getByRole("table", { name: "Produits du catalogue" })).toBeVisible();
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9l%C3%A9sahel`);
  await expect(words(page)).toHaveValue("télésahel");
});

test("Enter sends the words before the page's scripts run", async ({ page, context }) => {
  await page.route(/\/_next\/static\/.*\.js$/u, (route) => route.abort());
  await open(page, context, LIST);
  await words(page).fill("télé");
  await words(page).press("Enter");
  await expect(page).toHaveURL(/\/catalogue\/produits\?q=t%C3%A9l%C3%A9&/u);
  await expect(words(page)).toHaveValue("télé");
  expect((await asked(ENTRIES)).map((r) => r.path)).toEqual([`${ENTRIES}?q=t%C3%A9l%C3%A9`]);
});

/** Holds the page's scripts until it's called. */
async function held(page: Page): Promise<() => void> {
  let run: () => void = () => undefined;
  const scripts = new Promise<void>((resolve) => (run = resolve));
  await page.route(/\/_next\/static\/.*\.js$/u, async (route) => {
    await scripts;
    await route.continue();
  });
  return run;
}

test("words typed before the page's scripts run are asked for once they do", async ({ page, context }) => {
  const run = await held(page);
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, {});
  await page.goto(LIST, { waitUntil: "commit" });
  await words(page).fill("télé");
  run();
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9l%C3%A9`);
  await expect(words(page)).toHaveValue("télé");
});

test("a choice made before the page's scripts run is a step Back undoes too", async ({ page, context }) => {
  const run = await held(page);
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, {});
  await page.goto(LIST, { waitUntil: "commit" });
  const state = search(page).getByRole("combobox", { name: "État" });
  await state.selectOption({ label: "Publié" });
  run();
  await expect(page).toHaveURL(`${BASE}${LIST}?statut=published`);
  await page.goBack();
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(state).toHaveValue("");
});

test("a choice stays a step Back undoes when words follow it before the page shows it", async ({ page, context }) => {
  const state = search(page).getByRole("combobox", { name: "État" });
  const undone = async () => {
    await page.goBack();
    await expect(page).toHaveURL(`${BASE}${LIST}`);
    await expect(state).toHaveValue("");
    await expect(words(page)).toHaveValue("");
  };
  // Made before the scripts run, then words as they start (Enter would send the form itself, had they not started yet).
  const run = await held(page);
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, {});
  await page.goto(LIST, { waitUntil: "commit" });
  await state.selectOption({ label: "Publié" });
  await words(page).focus();
  run();
  await scripted(page, "form.filters");
  await page.keyboard.type("té");
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9&statut=published`);
  await expect(words(page)).toHaveValue("té");
  await expect(words(page)).toBeFocused();
  await undone();

  // On a slow connection: the words are asked for while the choice's own answer is on its way.
  await mock(context, { listStudioCatalog: "wait=2" });
  await state.selectOption({ label: "Publié" });
  await expect(says(page)).toHaveText("Recherche…");
  await words(page).fill("télé");
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9l%C3%A9&statut=published`);
  await mock(context, {});
  await undone();

  // Words after it's shown aren't a step of their own.
  await state.selectOption({ label: "Publié" });
  await expect(page).toHaveURL(`${BASE}${LIST}?statut=published`);
  await expect(says(page)).toHaveText("Page à jour");
  await words(page).fill("télé");
  await expect(page).toHaveURL(`${BASE}${LIST}?q=t%C3%A9l%C3%A9&statut=published`);
  await undone();

  // Without a connection it goes once that's back, and is a step then.
  await context.setOffline(true);
  await state.selectOption({ label: "Publié" });
  await expect(search(page).getByText("Pas de connexion. La recherche partira dès son retour.")).toBeVisible();
  await context.setOffline(false);
  await expect(page).toHaveURL(`${BASE}${LIST}?statut=published`);
  await undone();
});

test("an account's number is searched once it's whole, and its accounts go as soon as another is typed (T13)", async ({
  page,
  context,
}) => {
  await open(page, context, "/assistance/comptes", { searchStudioAccounts: "example=web-accounts-two" });
  const number = page.getByRole("searchbox");
  const found = page.getByRole("heading", { name: "2 comptes trouvés" });
  // Too short to be searched: nothing is sent, and nothing is said against it while it's typed.
  await number.pressSequentially("70 ");
  await page.waitForTimeout(1500);
  expect(await asked(ACCOUNTS)).toEqual([]);
  await expect(page.locator("#query-error")).toBeEmpty();
  // Typed without a stop, the whole number is one search, though its ends could be searched too.
  await number.pressSequentially("00 00 01", { delay: 60 });
  await expect(found).toBeVisible();
  expect((await asked(ACCOUNTS)).map((r) => r.body)).toEqual([{ by: "phone_digits", digits: "70000001" }]);
  await expect(number).toBeFocused();
  await expect(page.getByRole("search").getByRole("status")).toHaveText("2 comptes trouvés");
  expect(page.url()).toBe(`${BASE}/assistance/comptes`);
  // One digit away: those accounts aren't this number's.
  await number.press("Backspace");
  await expect(found).toHaveCount(0);
  await number.pressSequentially("2");
  await expect(found).toBeVisible();
  expect((await asked(ACCOUNTS)).at(-1)?.body).toEqual({ by: "phone_digits", digits: "70000002" });
});

test("a search that failed keeps the number and shows its button, to send it again", async ({ page, context }) => {
  await open(page, context, "/assistance/comptes", { searchStudioAccounts: "code=502" });
  await page.getByRole("searchbox").fill("4527");
  const again = page.getByRole("search").getByRole("button", { name: "Rechercher" });
  await expect(again).toBeVisible();
  // It doesn't try again by itself.
  await page.waitForTimeout(1500);
  expect(await asked(ACCOUNTS)).toHaveLength(1);
  await mock(context, { searchStudioAccounts: "example=web-accounts-two" });
  await again.click();
  await expect(page.getByRole("heading", { name: "2 comptes trouvés" })).toBeVisible();
  await expect(again).toHaveCount(0);
});

test("a payment's reference is searched once it's typed; emptied, the payments to check are back", async ({
  page,
  context,
}) => {
  await open(page, context, "/finances/paiements", { searchStudioPayments: "example=web-payment-search-more" });
  const reference = page.getByRole("searchbox");
  const start = await page.locator("main h2").first().textContent();
  await reference.fill("QKZ5-C4GT");
  await expect(page.locator("#results-title")).toBeVisible();
  await expect(reference).toBeFocused();
  expect((await asked("/v1/studio/payment-searches")).map((r) => r.body)).toEqual([{ reference: "QKZ5-C4GT" }]);
  await reference.fill("");
  await expect(page.locator("#results-title")).toHaveCount(0);
  await expect(page.locator("main h2").first()).toHaveText(start ?? "");
});

test("what a search finds never takes the focus from another field, nor another number's accounts its own", async ({
  page,
  context,
}) => {
  await open(page, context, "/assistance/comptes", { searchStudioAccounts: "example=web-accounts-two, wait=2" });
  const number = page.getByRole("searchbox");
  await number.fill("70 00 00 01");
  await expect(page.getByRole("search").getByRole("status")).toHaveText("Recherche…");
  // Whoever goes elsewhere meanwhile stays there.
  const elsewhere = page.getByRole("link", { name: "Comptes" }).first();
  await elsewhere.focus();
  await expect(page.getByRole("heading", { name: "2 comptes trouvés" })).toBeVisible();
  await expect(elsewhere).toBeFocused();

  // Without a connection it waits, says so, and leaves once it's back.
  await mock(context, { searchStudioAccounts: "example=web-accounts-two" });
  await resetSeen();
  await context.setOffline(true);
  await number.fill("70 00 00 02");
  await expect(page.getByText("Pas de connexion. La recherche partira dès son retour.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "2 comptes trouvés" })).toHaveCount(0);
  await number.fill("70 00 00 03");
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "2 comptes trouvés" })).toBeVisible();
  await expect(page.getByText("Pas de connexion. La recherche partira dès son retour.")).toHaveCount(0);
  expect((await asked(ACCOUNTS)).map((r) => r.body)).toEqual([{ by: "phone_digits", digits: "70000003" }]);
});

test("a payment is searched again after the way back, and with what was typed before the scripts ran", async ({
  page,
  context,
}) => {
  const run = await held(page);
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listStudioPaymentsToCheck: "example=some", searchStudioPayments: "example=one" });
  await page.goto("/finances/paiements", { waitUntil: "commit" });
  const reference = page.getByRole("searchbox", { name: "Référence" });
  await reference.fill("P7QM-4TXD");
  run();
  const found = page.getByRole("heading", { name: "1 paiement trouvé" });
  await expect(found).toBeVisible();
  await expect(reference).toHaveValue("P7QM-4TXD");
  await page.getByRole("button", { name: "Revenir aux paiements à vérifier" }).click();
  await expect(found).toHaveCount(0);
  await expect(reference).toHaveValue("");
  await reference.fill("P7QM-4TXD");
  await expect(found).toBeVisible();
});

test("beside a form, Studio is reached first: a dead connection the browser doesn't know of loses nothing typed", async ({
  page,
  context,
}) => {
  await open(page, context, "/catalogue/types/sht_electronique_tv/modifier");
  const name = page.getByRole("textbox", { name: "Nom du type", exact: true });
  await name.fill("Télévision et son");
  await page.route(`${BASE}/**`, (route) => route.abort("connectionreset"));
  const families = page.getByRole("searchbox");
  await families.fill("smart tv");
  const waits = page.getByText("Pas de connexion. La recherche partira dès son retour.");
  await expect(waits).toBeVisible();
  await expect(name).toHaveValue("Télévision et son");
  // It leaves by itself once Studio answers again.
  await page.unroute(`${BASE}/**`);
  await expect(page).toHaveURL(/\?famille=smart\+tv$/u, { timeout: 10_000 });
  await expect(waits).toHaveCount(0);
  await expect(name).toHaveValue("Télévision et son");
  await expect(families).toHaveValue("smart tv");
});

test("words typed while the page's own form is on its way are searched once it ends", async ({ page, context }) => {
  await open(page, context, "/catalogue/types/sht_electronique_tv/modifier", { updateShopType: "wait=2, code=502" });
  await page.getByRole("textbox", { name: "Nom du type", exact: true }).fill("Télévision et son");
  await page.getByRole("textbox", { name: "Motif", exact: true }).fill("Renommer le type.");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  const families = page.getByRole("searchbox");
  await families.fill("smart tv");
  await families.press("Enter");
  await page.waitForTimeout(1000);
  expect(page.url()).toBe(`${BASE}/catalogue/types/sht_electronique_tv/modifier`);
  await expect(page).toHaveURL(/\?famille=smart\+tv$/u);
  await expect(families).toHaveValue("smart tv");
  await expect(page.getByRole("textbox", { name: "Motif", exact: true })).toHaveValue("Renommer le type.");
});

test("an account's search the connection lost leaves the focus where it's typed, and other words take its place", async ({
  page,
  context,
}) => {
  await open(page, context, "/assistance/comptes", { searchStudioAccounts: "example=web-accounts-two" });
  await dropAnswers(page, { arrived: false });
  const number = page.getByRole("searchbox");
  await number.fill("70 00 00 01");
  const cut = page.getByRole("alert", { name: "Connexion interrompue" });
  await expect(cut).toBeVisible();
  await expect(number).toBeFocused();
  await number.fill("70 00 00 02");
  await expect(cut).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "2 comptes trouvés" })).toBeVisible();
  await expect(number).toBeFocused();
  expect((await asked(ACCOUNTS)).map((r) => r.body)).toEqual([{ by: "phone_digits", digits: "70000002" }]);
});

test("a number typed before another page is opened isn't searched on the way there", async ({ page, context }) => {
  await open(page, context, "/assistance/comptes", { listStudioCases: "wait=3" });
  await page.getByRole("searchbox").fill("70 00 00 01");
  await page.getByRole("link", { name: "Dossiers" }).first().click();
  await expect(page).toHaveURL(`${BASE}/assistance/dossiers`);
  await expect(page.getByRole("table").first()).toBeVisible();
  expect(await asked(ACCOUNTS)).toEqual([]);
});
