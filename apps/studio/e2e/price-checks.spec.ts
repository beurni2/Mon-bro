// S05's checks of the day's prices against the contract's mock (spec §19, §35; studio §8.5; FQ118 to FQ121;
// T1, T2, T6, T7, T9, T54, T72): the prices drawn for the day and the checks done, under the 30 days'
// figure; one price, where to go and until when; its result, one of three, checked before it's sent with
// what taking the price down does and what the shop will read, recorded once; the price changed or ended
// meanwhile, whose result is still kept; no answer, and the same words sent again
// under one key; and support, who reads.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  mock,
  plant,
  resetSeen,
  seenByApi,
  sentHtml,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TOKEN = "mock-access-token-studio";
const LIST = "/assistance/marche/prix-du-jour";
const PRICE = `${LIST}/chk_wend_riz_25kg`;
const CHECKS = "/v1/studio/price-checks";
const RIZ = `${CHECKS}/chk_wend_riz_25kg`;
const NOTE = "14 800 F demandés à la caisse.";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method = "GET") =>
  (await seenByApi()).filter((r) => r.method === method && r.path.split("?")[0] === path);
const queryOf = (path: string) => Object.fromEntries(new URLSearchParams(path.split("?")[1] ?? ""));
const rows = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const filters = (page: Page) => page.getByRole("form", { name: "Filtrer la liste" });
const panel = (page: Page) => page.locator("#result-title");
const result = (page: Page) => page.getByRole("region", { name: "Résultat du contrôle", exact: true });
const outcome = (page: Page, name: string) => page.getByRole("radio", { name: new RegExp(`^${name}`, "u") });

async function pressAndWait(page: Page, name: string): Promise<void> {
  const answered = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith(LIST),
  );
  await page.getByRole("button", { name, exact: true }).click();
  await answered;
}

/** Chooses what was found and asks to check it: nothing is sent yet. */
async function check(page: Page, found: string, note?: string): Promise<void> {
  await outcome(page, found).check();
  if (note !== undefined) await page.getByRole("textbox", { name: "Note (facultative)" }).fill(note);
  await page.getByRole("button", { name: "Vérifier avant d’enregistrer" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
}

/** The ids the pages don't need never reach their HTML or their payload (T9). */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await sentHtml(page);
  for (const id of ["br_alimentation", "br_maison", "zone_pissy", "zone_gounghin", "var_riz", "var_huile", "usr_"]) {
    expect(html).not.toContain(id);
  }
}

test("S05 / Prix du jour: the prices drawn for the day, then the checks done under the 30 days' figure", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPriceChecks: "example=web-checks-day" });
  await page.goto(LIST);
  await expect(title(page)).toHaveText("Contrôle des prix");
  await standsIn(page, "Assistance", { tab: "Activité du marché" });
  await expect(page.getByText(/^Dernière actualisation · 3\s+décembre à 12\s+h$/u)).toBeVisible();
  const [listed] = await sent(CHECKS);
  expect(listed).toMatchObject({ bearer: TOKEN });
  expect(queryOf(listed?.path ?? "")).toEqual({ state: "to_check" });
  await expect(rows(page, "Prix à contrôler")).toHaveText([
    /^Maison Awa\s*Gounghin\s*Huile végétale · 5 L\s*bidon de 5\s+L\s*5\s+700\s+F\s+CFA\s*avant le 4\s+décembre à 09:20\s*Contrôler/u,
    /^Alimentation Wend\s*Pissy\s*Riz parfumé Marque du Marché · sac de 25 kg\s*14\s+300\s+F\s+CFA\s*avant le 4\s+décembre à 11\s+h\s*Contrôler/u,
  ]);
  await expect(
    page.getByRole("link", {
      name: "Contrôler le prix de Riz parfumé Marque du Marché · sac de 25 kg chez Alimentation Wend, Pissy",
    }),
  ).toHaveAttribute("href", PRICE);
  // The figure is the checks done's, not the day's.
  await expect(page.getByText(/Prix respectés/u)).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Pages de la liste" }).getByRole("link", { name: "Page suivante" }),
  ).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S05-prix-du-jour");

  // The next morning, a price confirmed again at the same amount stays to check, its hour past.
  await mock(context, { listStudioPriceChecks: "example=web-checks-again" });
  await page.goto(LIST);
  await expect(rows(page, "Prix à contrôler")).toHaveText([
    /^Maison Awa.*\s*dès que possible\s*Contrôler/su,
    /^Alimentation Wend.*\s*avant le 4\s+décembre à 11\s+h\s*Contrôler/su,
  ]);

  await mock(context, { listStudioPriceChecks: "example=web-checks-done" });
  await filters(page).getByRole("combobox", { name: "Contrôles" }).selectOption({ label: "Faits" });
  await filters(page).getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=faits`);
  expect(queryOf((await sent(CHECKS)).at(-1)?.path ?? "")).toEqual({ state: "checked" });
  await expect(page.getByText("Prix respectés · 17 sur 20 contrôles sur 30 jours", { exact: true })).toBeVisible();
  await expect(page.getByText("Produits indisponibles · 2, comptés à part", { exact: true })).toBeVisible();
  await expect(rows(page, "Contrôles faits")).toHaveText([
    /^Alimentation Wend.*14\s+300\s+F\s+CFA\s*Prix différent\s*3\s+décembre à 15:10\s*Voir/su,
    /^Maison Awa.*5\s+700\s+F\s+CFA\s*Prix respecté\s*3\s+décembre à 14:20\s*Voir/su,
    /^Alimentation Wend.*Produit indisponible\s*2\s+décembre à 16\s+h\s*Voir/su,
  ]);
  await expect(rows(page, "Contrôles faits").first().getByRole("link")).toHaveAttribute("href", `${PRICE}?etat=faits`);
  await page.reload();
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S05-controles-faits");
});

test("S05 / Prix du jour / rien à contrôler, aucun contrôle fait and an old page: each says its own thing", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioPriceChecks: "example=none" });
  await page.goto(LIST);
  await expect(page.getByRole("heading", { name: "Aucun prix à contrôler aujourd’hui" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S05-prix-du-jour-aucun", ["390", "1280"]);

  // No check in 30 days: no "0 sur 0".
  await page.goto(`${LIST}?etat=faits`);
  await expect(page.getByRole("heading", { name: "Aucun contrôle fait" })).toBeVisible();
  await expect(page.getByText(/Prix respectés|comptés à part/u)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", LIST);

  await mock(context, { listStudioPriceChecks: "example=web-checks-page-emptied" });
  await resetSeen();
  await page.goto(`${LIST}?curseur=page-2`);
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(rows(page, "Prix à contrôler")).toHaveCount(2);

  // A cursor the API no longer takes reads the first page; refused without one, the list is unavailable.
  await mock(context, { listStudioPriceChecks: "example=web-checks-bad-cursor" });
  await page.goto(`${LIST}?etat=faits&curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=faits`);
  await expect(page.getByRole("heading", { name: "Contrôles indisponibles" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${LIST}?etat=faits`);
});

test("S05 / Contrôle de prix: where to go and until when, then another price asked, checked and sent once: the price is taken down", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioPriceCheck: "example=web-check-then-withdrawn",
    recordStudioPriceCheck: "example=web-check-recorded",
  });
  await page.goto(PRICE);
  await expect(title(page)).toHaveText("Riz parfumé Marque du Marché · sac de 25 kg");
  await expect(page).toHaveTitle(/Contrôle de prix/u);
  await standsIn(page, "Assistance", { back: "Contrôle des prix" });
  await expect(wayBack(page)).toHaveAttribute("href", LIST);
  await expect(page.getByText("Alimentation Wend · Pissy", { exact: true })).toBeVisible();
  await expect(page.locator(".page-head .badge")).toHaveText("À contrôler");
  const price = page.getByRole("region", { name: "Le prix", exact: true });
  await expect(price.locator("dt")).toHaveText(["Prix confirmé", "Confirmé par la boutique", "À contrôler avant"]);
  await expect(price.locator("dd")).toHaveText([
    /^14\s+300\s+F\s+CFA$/u,
    /^3\s+décembre à 11\s+h$/u,
    /^4\s+décembre à 11\s+h$/u,
  ]);
  const place = page.getByRole("region", { name: "Où aller", exact: true });
  await expect(place.locator("dd")).toHaveText([
    "Avenue Kadiogo, porte 212",
    "En face de la pharmacie du marché",
    /^Lundi au samedi\s·\s8\s+h\s–\s18:30\s*Dimanche\s·\sFermé$/u,
  ]);
  // Each choice says what it does (FQ120).
  await expect(result(page).locator(".choice")).toHaveText([
    /^Prix respecté\s*Le prix ne change pas\.$/u,
    /^Prix différent\s*Le prix est retiré aussitôt du Prix du Jour\.$/u,
    /^Produit indisponible\s*Le prix est retiré aussitôt du Prix du Jour\.$/u,
  ]);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S05-controle-de-prix");

  // Nothing chosen: said, and nothing to check.
  await page.getByRole("button", { name: "Vérifier avant d’enregistrer" }).click();
  await expect(page.getByText("Choisissez ce que vous avez constaté.")).toBeVisible();
  await expect(outcome(page, "Prix respecté")).toBeFocused();

  // What the withdrawal does, before it's sent, and the words back with "Modifier".
  await check(page, "Prix différent", NOTE);
  const facts = result(page).locator(".facts");
  await expect(facts.locator("dt")).toHaveText([
    "Résultat",
    "Réservations déjà faites",
    "La boutique lira",
    "Note interne",
  ]);
  await expect(facts.locator("dd")).toHaveText([
    /^Prix différent\s*Le prix est retiré aussitôt du Prix du Jour\.$/u,
    "Elles gardent leur prix.",
    /^«\s+Retiré par Mon Bro\s+: en boutique, le prix n’était pas celui-ci\.\s+»\s*Elle pourra confirmer un nouveau prix aussitôt\.$/u,
    NOTE,
  ]);
  await expect(page.locator("main .primary:visible")).toHaveText(["Confirmer et retirer le prix"]);
  await accessible(page);
  await shoot(page, "S05-controle-de-prix-retrait");
  await page.getByRole("button", { name: "Modifier" }).click();
  await expect(outcome(page, "Prix différent")).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Note (facultative)" })).toHaveValue(NOTE);
  await page.getByRole("button", { name: "Vérifier avant d’enregistrer" }).click();
  expect(await sent(`${RIZ}/result`, "POST")).toHaveLength(0);

  await pressAndWait(page, "Confirmer et retirer le prix");
  await expect(panel(page)).toHaveText("Résultat enregistré");
  await expect(panel(page)).toBeFocused();
  const [post, ...others] = await sent(`${RIZ}/result`, "POST");
  expect(others).toEqual([]);
  expect(post).toMatchObject({ bearer: TOKEN, body: { outcome: "different_amount", note: NOTE } });
  expect(post?.idempotencyKey).toMatch(UUID);
  // Read again: the result in place of the form.
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.locator(".page-head .badge")).toHaveText("Prix différent");
  await expect(result(page)).toContainText(
    /Prix différent\s*Ben · 3\s+décembre à 15:10\s*Le prix a été retiré du Prix du Jour\.\s*Note interne\s*14 800 F demandés à la caisse\./u,
  );
  await expect(price.locator("dt")).toHaveText(["Prix confirmé", "Confirmé par la boutique"]);
  // A full load, so the check reads the recorded result's whole payload.
  await page.reload();
  await expect(result(page)).toContainText(/Le prix a été retiré du Prix du Jour\./u);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S05-controle-de-prix-enregistre");
});

test("S05 / Contrôle de prix: a price honoured changes nothing, and a product not there says its own words to the shop", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioPriceCheck: "example=web-check-then-honoured",
    recordStudioPriceCheck: "example=honoured",
  });
  await page.goto(`${PRICE}?curseur=page-2`);
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  await check(page, "Produit indisponible");
  await expect(result(page).locator(".facts dd").nth(2)).toHaveText(
    /^«\s+Retiré par Mon Bro\s+: ce produit n’était pas disponible en boutique\.\s+»/u,
  );
  await page.getByRole("button", { name: "Modifier" }).click();
  await check(page, "Prix respecté");
  await expect(result(page).locator(".facts dt")).toHaveText(["Résultat"]);
  await pressAndWait(page, "Confirmer et enregistrer");
  await expect(panel(page)).toHaveText("Résultat enregistré");
  expect((await sent(`${RIZ}/result`, "POST")).map((r) => r.body)).toEqual([{ outcome: "honoured" }]);
  await expect(result(page)).toContainText(/Prix respecté\s*Ben · 3\s+décembre à 15:10$/u);
});

test("S05 / Contrôle de prix / changé: a price that isn't the shop's any more still takes its result, and the page says why", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioPriceCheck: "example=web-check-expired" });
  await page.goto(PRICE);
  await expect(result(page)).toContainText(
    /Les 24\s+heures de ce prix sont passées\. Le résultat d’une visite déjà faite peut encore être enregistré\./u,
  );
  await expect(page.locator(".page-head .badge")).toHaveText("Plus en cours");
  await mock(context, { getStudioPriceCheck: "example=web-check-moved" });
  await page.goto(PRICE);
  await expect(result(page)).toContainText(/Ce prix a été changé ou retiré depuis\./u);
  await expect(result(page).locator(".choice")).toHaveText(["Prix respecté", "Prix différent", "Produit indisponible"]);
  await expect(page.getByText("À contrôler avant")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S05-controle-de-prix-change");
  await check(page, "Prix différent");
  await expect(result(page).locator(".facts dt")).toHaveText(["Résultat"]);
  await expect(result(page).locator(".facts dd")).toHaveText(
    /^Prix différent\s*Si la boutique l’a confirmé de nouveau entre-temps, le prix est retiré aussitôt du Prix du Jour\.$/u,
  );
  await expect(page.locator("main .primary:visible")).toHaveText(["Confirmer et enregistrer"]);
  await expect(result(page)).not.toContainText(/visite déjà faite/u);
  await page.getByRole("button", { name: "Modifier" }).click();
  await check(page, "Prix respecté");
  await expect(result(page).locator(".facts dd")).toHaveText("Prix respecté");

  // Its 24 hours ended and the shop confirmed the same amount again: still the shop's price, still to
  // check, and nothing asks to check it before a time already past.
  await mock(context, { getStudioPriceCheck: "example=web-check-again" });
  await page.goto(PRICE);
  await expect(page.locator(".page-head .badge")).toHaveText("À contrôler");
  await expect(page.getByText("À contrôler avant")).toHaveCount(0);
  await expect(result(page)).toContainText(
    /^Résultat du contrôle\s*La boutique a confirmé de nouveau ce prix depuis\.\s*Résultat du contrôle\s*Prix respecté/u,
  );
  await shoot(page, "S05-controle-de-prix-confirme-de-nouveau", ["390", "1280"]);
  await check(page, "Prix différent");
  await expect(page.locator("main .primary:visible")).toHaveText(["Confirmer et retirer le prix"]);

  // Changed while the page was open: the API kept the result and took nothing down, and the page says so.
  await mock(context, {
    getStudioPriceCheck: "example=web-check-then-held",
    recordStudioPriceCheck: "example=held",
  });
  await page.goto(PRICE);
  await check(page, "Prix différent", NOTE);
  await pressAndWait(page, "Confirmer et retirer le prix");
  await expect(panel(page)).toHaveText("Résultat enregistré");
  await expect(result(page)).toContainText(/Ce prix n’était déjà plus en cours\s+: rien n’a été retiré\./u);
  await expect(page.getByText("Le prix a été retiré du Prix du Jour.")).toHaveCount(0);
});

test("S05 / Contrôle de prix / réponse non reçue: the same words keep their key, edited ones meet the result recorded", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioPriceCheck: "example=web-check-then-withdrawn",
    recordStudioPriceCheck: "code=502",
  });
  await page.goto(PRICE);
  await check(page, "Prix différent", NOTE);
  await pressAndWait(page, "Confirmer et retirer le prix");
  await expect(panel(page)).toHaveText("Résultat peut-être enregistré");
  await expect(panel(page)).toBeFocused();
  await accessible(page);
  await shoot(page, "S05-controle-de-prix-sans-reponse", ["390", "1280"]);
  await pressAndWait(page, "Confirmer et retirer le prix");
  const tries = await sent(`${RIZ}/result`, "POST");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.idempotencyKey).toBe(tries[0]?.idempotencyKey);

  // Other words, refused while the first send is in doubt: only this one is known not to have gone.
  await mock(context, {
    getStudioPriceCheck: "example=web-check",
    recordStudioPriceCheck: "code=422, example=INVALID_REQUEST",
  });
  await page.getByRole("button", { name: "Modifier" }).click();
  await check(page, "Produit indisponible");
  await pressAndWait(page, "Confirmer et retirer le prix");
  await expect(panel(page)).toHaveText("Cet envoi n’a pas abouti");
  const refused = page.getByRole("alert").filter({ has: panel(page) });
  await expect(refused).toContainText("il a peut-être été enregistré");
  await expect(refused).not.toContainText("Rien n’a été modifié");

  await mock(context, {
    getStudioPriceCheck: "example=web-check-then-withdrawn",
    recordStudioPriceCheck: "example=web-check-already-recorded",
  });
  await page.getByRole("button", { name: "Modifier" }).click();
  await check(page, "Produit indisponible", "Rayon vide.");
  await pressAndWait(page, "Confirmer et retirer le prix");
  await expect(panel(page)).toHaveText("Résultat déjà enregistré");
  await expect(page.getByText(/Votre tentative précédente, restée sans réponse, est peut-être celle/u)).toBeVisible();
  await expect(page.getByRole("alert").filter({ has: panel(page) })).toContainText(
    /Votre note, non enregistrée\s*Rayon vide\./u,
  );
  expect((await sent(`${RIZ}/result`, "POST")).at(-1)?.idempotencyKey).not.toBe(tries[0]?.idempotencyKey);
  await expect(result(page)).toContainText(/Prix différent\s*Ben · 3\s+décembre à 15:10/u);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await accessible(page);
});

test("S05 / Contrôle de prix / réponse non reçue: a note the recorded result holds is never said to be lost", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioPriceCheck: "example=web-check-then-withdrawn",
    recordStudioPriceCheck: "code=502",
  });
  await page.goto(PRICE);
  await check(page, "Prix différent", NOTE);
  await pressAndWait(page, "Confirmer et retirer le prix");
  await expect(panel(page)).toHaveText("Résultat peut-être enregistré");
  // The lost attempt was recorded with its note; the next one keeps the note and changes the result.
  await mock(context, {
    getStudioPriceCheck: "example=web-check-then-withdrawn",
    recordStudioPriceCheck: "example=web-check-already-recorded",
  });
  await page.getByRole("button", { name: "Modifier" }).click();
  await check(page, "Produit indisponible");
  await pressAndWait(page, "Confirmer et retirer le prix");
  await expect(panel(page)).toHaveText("Résultat déjà enregistré");
  await expect(page.getByText("Votre note, non enregistrée")).toHaveCount(0);
  await expect(page.getByText(NOTE)).toHaveCount(1);
});

test("S05 / Contrôle de prix / support: reads where the check stands, and a refused role ends the step", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioOverview: "example=web-support",
    getStudioPriceCheck: "example=web-check",
  });
  await page.goto(PRICE);
  await expect(result(page)).toHaveText(
    /^Résultat du contrôle\s*Seul un administrateur enregistre le résultat d’un contrôle\.$/u,
  );
  await expect(page.getByRole("radio")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S05-controle-de-prix-support", ["390", "1280"]);
  // Why it isn't the shop's any more is everyone's to read; how a visit is still recorded, the administrator's.
  await mock(context, { getStudioOverview: "example=web-support", getStudioPriceCheck: "example=web-check-moved" });
  await page.goto(PRICE);
  await expect(result(page)).toHaveText(
    /^Résultat du contrôle\s*Ce prix a été changé ou retiré depuis\.\s*Seul un administrateur enregistre le résultat d’un contrôle\.$/u,
  );

  await signedIn(context, {
    getStudioPriceCheck: "example=web-check",
    recordStudioPriceCheck: "example=web-check-forbidden",
  });
  await page.goto(PRICE);
  await check(page, "Prix respecté");
  await pressAndWait(page, "Confirmer et enregistrer");
  await expect(panel(page)).toHaveText("Le service a refusé cette action.");
  await expect(panel(page)).toBeFocused();
  await expect(page.getByText("Référence req_web_check_forbidden")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
});

test("S05 / Contrôle de prix: a check that isn't there, or an id Studio wouldn't send, is missing", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioPriceCheck: "example=web-check",
    recordStudioPriceCheck: "example=web-check-gone",
  });
  await page.goto(PRICE);
  await check(page, "Prix respecté");
  await pressAndWait(page, "Confirmer et enregistrer");
  // Gone while the page was open: nothing of the price stays (T7).
  await expect(panel(page)).toHaveText("Contrôle introuvable");
  await expect(panel(page)).toBeFocused();
  await expect(title(page)).toHaveText("Contrôle de prix");
  await expect(page.locator("main")).not.toContainText(/Alimentation Wend|14\s+300|Kadiogo/u);

  await mock(context, { getStudioPriceCheck: "example=web-check-missing" });
  await page.goto(`${LIST}/chk_gone`);
  await expect(title(page)).toHaveText("Contrôle introuvable");
  await resetSeen();
  await page.goto(`${LIST}/..%2Fx`);
  await expect(title(page)).toHaveText("Contrôle introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith(CHECKS))).toHaveLength(0);
});
