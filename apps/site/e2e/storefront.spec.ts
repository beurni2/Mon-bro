// W03 · the public storefront against a test double of the API (e2e/fake-api.ts; spec §21; ux §21,
// W03; FQ42, FQ44; T2, T7, T9, T11, T16, T71): the page as the founder's Mes boutiques orders it (ADR-101), in each
// of its states: Fiche, Produits, Bons plans, Photos, Avis
// indisponibles, Restreinte ou fermée and Sections vides; Service indisponible as handoff 4's F49 and
// Introuvable as handoff 3's F14. Only the model's fields reach the HTML; an unknown, an unpublished
// and a malformed id answer the site's one missing page; the page reads the same without JavaScript.
import { ApiError, messageOf, OPERATIONS, standardErrors, statusOf, type ErrorCodeName } from "@monbro/contracts";
import { expect, test, type Page } from "@playwright/test";
import Schema from "typebox/schema";

import { FIXTURES, SENTINEL, SHAPES, STORAGE, UNPUBLISHED, type Answer } from "./fixtures.ts";
import { accessible, served, serveSquares, shoot, standing } from "./helpers.ts";

const API = "http://127.0.0.1:4120"; // playwright.config.ts API_PORT

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly headers: readonly string[];
  readonly values: string;
}

async function seenByApi(): Promise<Seen[]> {
  return (await (await fetch(`${API}/__test/seen`)).json()) as Seen[];
}

async function resetSeen(): Promise<void> {
  await fetch(`${API}/__test/reset`, { method: "POST" });
}

const heading = (page: Page, level: number, name: string | RegExp) => page.getByRole("heading", { level, name });

test("every fixture is an answer its operation's contract allows", () => {
  const check = (operationId: string, answer: Answer, name: string) => {
    const operation = OPERATIONS.find((op) => op.id === operationId);
    expect(operation, operationId).toBeDefined();
    if (operation === undefined || !("json" in operation.ok)) throw new Error(`${operationId} answers no JSON`);
    if (answer.status === operation.ok.status) {
      const schema = Schema.Compile(operation.ok.json);
      expect(schema.Check(answer.body), `${name}: ${JSON.stringify(schema.Errors(answer.body))}`).toBe(true);
      return;
    }
    const error = Schema.Compile(ApiError);
    expect(error.Check(answer.body), `${name}: ${JSON.stringify(error.Errors(answer.body))}`).toBe(true);
    const code = (answer.body as { code: ErrorCodeName }).code;
    expect([...standardErrors(operation), ...(operation.errors ?? [])], name).toContain(code);
    expect(answer.status, name).toBe(statusOf(code));
    expect((answer.body as { message: string }).message, name).toBe(messageOf(code));
  };
  for (const [id, fixture] of Object.entries(FIXTURES)) {
    // These break the contract on purpose: the page must refuse what they break.
    if (["sf_cassee", "sf_prix_casses", "sf_plans_illisibles"].includes(id)) continue;
    check("getPublicStorefront", fixture.storefront, `${id} storefront`);
    if (fixture.reviews !== undefined) check("listStorefrontReviews", fixture.reviews, `${id} reviews`);
  }
  expect(OPERATIONS.find((op) => op.id === "getPublicStorefront")?.path).toBe("/v1/storefronts/{public_id}");
  expect(OPERATIONS.find((op) => op.id === "listStorefrontReviews")?.path).toBe("/v1/storefronts/{public_id}/reviews");
});

/** What a visitor sends that the API must never hear (T16). */
const PLANTED = "PLANTED-by-the-visitor";

test("W03 / Fiche: the verified branch, its address and hours, and the reviews from completed purchases, nothing empty", async ({
  page,
}) => {
  const origins = new Set<string>();
  page.on("request", (request) => origins.add(new URL(request.url()).origin));
  await page.context().addCookies([{ name: "session", value: PLANTED, url: "http://localhost:3100" }]);
  await page.setExtraHTTPHeaders({
    authorization: `Bearer ${PLANTED}`,
    "x-forwarded-for": "203.0.113.7",
    "x-real-ip": "203.0.113.7",
    forwarded: "for=203.0.113.7",
    // Only the site's proxy says whether its read went unanswered: a visitor's word is dropped.
    "x-monbro-probe": "unavailable",
  });
  await resetSeen();
  const response = await page.goto("/boutique/sf_boutique_a", { referer: `https://wa.me/${PLANTED}` });
  expect(response?.status()).toBe(200);
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain(`img-src 'self' ${STORAGE};`);
  expect(headers["cache-control"]).toContain("no-store");
  await expect(page).toHaveTitle("Boutique A · Gounghin · Mon Bro");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Boutique A · Gounghin");
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    "content",
    "Boutique vérifiée · Gounghin · Ouagadougou",
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    "http://localhost:3100/boutique/sf_boutique_a/image",
  );

  await expect(page.getByText("La boutique", { exact: true })).toBeVisible();
  await expect(heading(page, 1, "Boutique A")).toBeVisible();
  await expect(page.getByText("Alimentation · Gounghin", { exact: true })).toBeVisible();
  await expect(page.getByText("Boutique vérifiée", { exact: true })).toBeVisible();
  // Without a photo, its name's first letter, which says nothing more to a screen reader.
  await expect(page.locator(".letter")).toHaveText("B");
  await expect(page.locator(".letter")).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByRole("main").getByRole("img")).toHaveCount(0);
  const practical = page.getByRole("region", { name: "Adresse et horaires" });
  await expect(practical.getByText("Avenue de la Liberté, secteur 4", { exact: true })).toBeVisible();
  await expect(practical.getByText("Face à la station-service")).toBeVisible();
  await expect(practical.getByText(/^Ouverte jusqu’à 18\sh$/u)).toBeVisible();
  await expect(practical.getByText(/^Lundi–samedi · 8\sh–18\sh$/u)).toBeVisible();
  await expect(practical.getByText("Dimanche · fermé")).toBeVisible();
  // No plan, no product: no section, and no word about it.
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Avis issus d’achats terminés"]);

  // Each rating's average over all 24, without a decimal that is zero (F44); the reviews themselves at a press.
  await expect(heading(page, 3, "24 avis · moyenne de chaque note")).toBeVisible();
  await expect(page.locator(".averages").getByRole("definition")).toHaveText([
    /^4,6\s\/\s5$/u,
    /^5\s\/\s5$/u,
    /^4\s\/\s5$/u,
    /^4,5\s\/\s5$/u,
    /^4\s\/\s5$/u,
  ]);
  await expect(page.getByText("Produit conforme, retrait bien organisé.")).toBeHidden();
  await accessible(page);
  await shoot(page, "W03-fiche");
  await page.getByText("Lire les avis", { exact: true }).click();
  const reviews = page.getByRole("list").filter({ hasText: "Achat vérifié" });
  await expect(reviews.getByRole("listitem")).toHaveCount(2);
  const first = reviews.getByRole("listitem").first();
  await expect(first.getByRole("heading", { level: 3, name: "Achat vérifié · Novembre 2026" })).toBeVisible();
  await expect(first.getByRole("definition")).toHaveText([
    /^5\s\/\s5$/u,
    /^5\s\/\s5$/u,
    /^4\s\/\s5$/u,
    /^5\s\/\s5$/u,
    /^4\s\/\s5$/u,
  ]);
  await expect(first.getByRole("term")).toHaveText([
    "Respect du prix",
    "Conformité du produit",
    "Disponibilité",
    "Service",
    "Retrait",
  ]);
  await expect(first.getByText("Produit conforme, retrait bien organisé.")).toBeVisible();
  await expect(first.getByRole("heading", { level: 4, name: "Réponse de la boutique" })).toBeVisible();
  await expect(first.getByText("Merci pour votre retour.")).toBeVisible();
  const second = reviews.getByRole("listitem").nth(1);
  await expect(second.getByRole("heading", { level: 3, name: "Achat vérifié · Octobre 2026" })).toBeVisible();
  await expect(second.getByText("Réponse de la boutique")).toHaveCount(0);
  await expect(page.getByText("Les 2 avis les plus récents sont affichés.")).toBeVisible();
  await expect(page.getByText(/^Informations actualisées le 2\sdécembre à 10\sh$/u)).toBeVisible();

  // Only the model's fields: no planted sentinel, no other branch, no id, no response time (T9; FQ44).
  const html = (await response?.text()) ?? "";
  for (const absent of [
    SENTINEL,
    "sf_boutique_a_pissy",
    "zone_gounghin",
    "loc_ouagadougou",
    "req_w03",
    "2026-11-20",
    "cursor_page_2",
  ]) {
    expect(html, absent).not.toContain(absent);
  }
  // The API heard nothing of the visitor's cookie, token, referrer or address.
  const sent = await seenByApi();
  expect(sent.map((r) => `${r.method} ${r.path}`)).toEqual([
    "GET /v1/storefronts/sf_boutique_a",
    "GET /v1/storefronts/sf_boutique_a",
    "GET /v1/storefronts/sf_boutique_a/reviews",
  ]);
  for (const request of sent) {
    for (const name of [
      "cookie",
      "authorization",
      "referer",
      "x-forwarded-for",
      "x-real-ip",
      "forwarded",
      "x-monbro-probe",
    ]) {
      expect(request.headers, name).not.toContain(name);
    }
    expect(request.values).not.toContain(PLANTED);
    expect(request.values).not.toContain("203.0.113.7");
  }
  await page.waitForLoadState("networkidle");
  expect([...origins]).toEqual(["http://localhost:3100"]);
  await accessible(page);
  await shoot(page, "W03-avis");
});

test("W03 / Sections vides: a shop with no address, plan, product or review shows no empty section", async ({
  page,
}) => {
  await page.goto("/boutique/sf_vide");
  await expect(heading(page, 1, "Boutique A")).toBeVisible();
  // Without an address, its city.
  await expect(page.getByText("Gounghin", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Adresse et horaires" })).toHaveText(
    /^OuagadougouOuverte jusqu’à 18\shLundi–samedi · 8\sh–18\shDimanche · fermé$/u,
  );
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText(/aucun|apparaîtront|non renseigné|indisponible/iu);
  await expect(page.getByText(/^Informations actualisées le 2\sdécembre à 10\sh$/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "W03-sections-vides");
});

test("W03 / Restreinte ou fermée: a restricted branch stays verified, with FQ42's line", async ({ page }) => {
  await page.goto("/boutique/sf_restreinte");
  await expect(page.getByText("Boutique vérifiée", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Certaines activités de la boutique sont restreintes par l’équipe Mon Bro."),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "W03-restreinte");
});

test("W03 / Restreinte ou fermée: a closed branch explains itself and offers nothing", async ({ page }) => {
  await resetSeen();
  const response = await page.goto("/boutique/sf_fermee");
  expect(response?.status()).toBe(200);
  await expect(heading(page, 2, "Boutique indisponible")).toBeVisible();
  await expect(page.getByText("La boutique n’accueille pas d’acheteurs sur Mon Bro pour le moment.")).toBeVisible();
  await expect(page.getByText("Avenue de la Liberté, secteur 4")).toBeVisible();
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(0);
  await expect(page.getByText(/^Informations actualisées le 2\sdécembre à 10\sh$/u)).toBeVisible();
  for (const absent of [
    "14500",
    "Boutique vérifiée",
    /^Ouverte|^Fermée/u,
    "Les bons plans",
    "Produits",
    "Avis issus d’achats terminés",
  ]) {
    await expect(page.getByText(absent), String(absent)).toHaveCount(0);
  }
  // Its reviews aren't even read.
  expect((await seenByApi()).map((r) => r.path)).toEqual(["/v1/storefronts/sf_fermee", "/v1/storefronts/sf_fermee"]);
  await accessible(page);
  await shoot(page, "W03-fermee");
});

/** Each price's row, in the page's order. */
const priceRows = (page: Page) => page.locator(".price");

test("W03 / Produits: what the shop has, each with its pack, its amount and when it was confirmed, or without a price that no longer counts", async ({
  page,
}) => {
  const response = await page.goto("/boutique/sf_prix");
  await expect(heading(page, 2, "Produits")).toBeVisible();
  // Two of the three kinds its merchant sells: one line of a phone.
  await expect(page.getByText("Alimentation, Vêtements · Gounghin", { exact: true })).toBeVisible();
  const rows = priceRows(page);
  await expect(rows).toHaveCount(3);
  await expect(
    rows.nth(0).getByRole("heading", { level: 3, name: /^Riz parfumé Marque du Marché · sac de 25\skg$/u }),
  ).toBeVisible();
  await expect(rows.nth(0).getByText(/^14\s500\sF$/u)).toBeVisible();
  // Read as one number (ux §22).
  await expect(rows.nth(0).getByText("14500 francs CFA", { exact: true })).toHaveCount(1);
  // By its day and hour: "aujourd'hui" would be false on a page left open overnight (T48).
  await expect(rows.nth(0).getByText(/^En stock · confirmé le 2\sdécembre à 08:40$/u)).toBeVisible();
  // In full for a screen reader (T4).
  await expect(rows.nth(0).getByText(/^En stock · confirmé le mercredi 2\sdécembre\s2026 à 08:40$/u)).toHaveCount(1);
  await expect(rows.nth(0).getByText("Pas de photo", { exact: true })).toBeVisible();
  await expect(
    rows.nth(1).getByRole("heading", { level: 3, name: /^Huile végétale Marque du Marché · bidon de 5\sL$/u }),
  ).toBeVisible();
  await expect(rows.nth(1).getByText(/^5\s700\sF$/u)).toBeVisible();
  await expect(page.getByText("Prix en boutique, valables 24 heures après leur confirmation.")).toBeVisible();
  // The third's price reached its 24th hour at the time of the read: gone at the hour, its product still there (T2).
  await expect(rows.nth(2).getByRole("heading", { level: 3, name: /^Farine de blé · sac de 25\skg$/u })).toBeVisible();
  await expect(rows.nth(2).getByText("Prix à voir en boutique", { exact: true })).toBeVisible();
  expect(await response?.text()).not.toMatch(/11.?000/u);
  // Three products: nothing more to open, no comparison, and nothing to press but the page's own links.
  await expect(page.getByText("Voir tous les produits")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  // It has no plan: its products, then its reviews, without an empty section.
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Produits", "Avis issus d’achats terminés"]);
  // No id, no field the page doesn't read, and no price in what a messenger keeps of the page (T9, T11).
  const html = (await response?.text()) ?? "";
  expect(html).not.toContain(SENTINEL);
  const told = html.match(/<title>[^<]*<\/title>|<meta (?:name|property)="[^>]*>/gu)?.join("\n") ?? "";
  expect(told).toContain("og:description");
  for (const absent of ["Riz", "500", "CFA", "Produits"]) expect(told, absent).not.toContain(absent);
  await accessible(page);
  await shoot(page, "W03-produits");
});

/** Each plan's line, in the page's order. */
const planRows = (page: Page) =>
  page.getByRole("heading", { level: 2, name: "Les bons plans" }).locator("xpath=..").getByRole("listitem");

test("W03 / Plans d'offre: each open plan's photograph, its price and how low it can go, its buyers, until when, and its page", async ({
  page,
}) => {
  const asked = await serveSquares(page);
  const response = await page.goto("/boutique/sf_plans");
  const rows = planRows(page);
  await expect(page.getByText("Simulation — aucun argent réel")).toHaveCount(1);
  const fan = rows.nth(0);
  await expect(fan.getByRole("link", { name: "Ventilateur sur pied 16 pouces" })).toHaveAttribute(
    "href",
    "/plan-offre/pl_ventilateur",
  );
  // While the price is still the plan's first, that's what it says, nothing struck out (T28; ADR-106); how it's paid
  // is on the plan's own page.
  await expect(fan).toContainText(/13\s500\sF.*prix de départ/u);
  await expect(fan).not.toContainText(/provisoire|dès/u);
  await expect(fan.locator("s")).toHaveCount(0);
  await expect(fan).toContainText(/Peut encore baisser à 10\s000\sF/u);
  await expect(fan).toContainText("17 sur 30 pièces réservées");
  // The bar says nothing the words don't.
  await expect(fan.locator("progress")).toHaveAttribute("aria-hidden", "true");
  expect(await fan.locator("progress").evaluate((bar: HTMLProgressElement) => bar.position)).toBeCloseTo(17 / 30, 3);
  await expect(fan.getByText("Voir le plan")).toBeVisible();
  // Its photograph whole at the top of its card, without a word (T71), in one copy a phone needs (T52).
  const fanPhoto = fan.getByRole("img", { name: "Ventilateur sur pied, vu de face" });
  const stands = await standing(fanPhoto);
  expect(Math.abs(stands.wide - 0.68), JSON.stringify(stands)).toBeLessThan(0.012);
  expect(Math.abs(stands.high - 0.425), JSON.stringify(stands)).toBeLessThan(0.012);
  await expect(fan).not.toContainText("exacte");
  expect([...new Set(asked)]).toEqual([`${STORAGE}public/catalog/ventilateur/640.webp`]);
  await expect(fan).not.toContainText("Acompte");
  await expect(fan.getByText(/^Fin le 4\sdéc\. à 18\sh$/u)).toBeVisible();
  // Not open yet: when it opens, and no price of the moment.
  const rice = rows.nth(1);
  await expect(rice.getByText(/^Ouvre le 3\sdéc\. à 8\sh$/u)).toBeVisible();
  await expect(rice).toContainText(/14\s500\sF.*dès 10 pièces réservées.*Peut encore baisser à 12\s000\sF/u);
  await expect(rice).not.toContainText(/provisoire|sur\s\d+\spièces/u);
  await expect(rice.locator("progress")).toHaveCount(0);
  const oil = rows.nth(2);
  // Once it's the lowest, nothing lower is promised; the first price is struck out over it.
  await expect(oil).toContainText(/5\s200\sF.*prix provisoire/u);
  await expect(oil.locator("s")).toHaveText(/^5\s700\sF$/u);
  await expect(oil).toContainText("Prix de départ, 5700 francs CFA");
  await expect(oil).not.toContainText("baisser");
  await expect(oil.getByText("Toutes les places sont prises pour le moment")).toBeVisible();
  // The fourth opens in place, without a script.
  await expect(page.getByRole("link", { name: "Marmite en aluminium 10 L" })).toBeHidden();
  await accessible(page);
  // The plans, then the reviews: this shop has no product.
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Les bons plans"]);
  await shoot(page, "W03-plans-offre");
  await page.getByText("Voir tous les bons plans").click();
  await expect(page.getByRole("link", { name: "Marmite en aluminium 10 L" })).toBeVisible();
  await expect(rows.nth(3).getByText("Ce plan ne prend pas de nouveaux acheteurs pour le moment")).toBeVisible();
  expect((await response?.text()) ?? "").not.toContain(SENTINEL);
  await expect(rows.nth(3)).toContainText(/13\s500\sF.*prix de départ/u);
  await expect(rows.nth(3)).not.toContainText(/dès|provisoire|baisser/u);
  // Come down and still falling: the three prices, and that fees come on top.
  const kettle = rows.nth(4);
  await expect(kettle).toContainText(/6\s000\sF.*prix provisoire.*Peut encore baisser à 5\s000\sF/u);
  await expect(kettle.locator("s")).toHaveText(/^7\s000\sF$/u);
  await expect(planRows(page).filter({ hasText: /maximum|99\s000/iu })).toHaveCount(0);
  await expect(planRows(page).getByText("Frais à part", { exact: true })).toHaveCount(1);
  await expect(kettle.getByText("Frais à part", { exact: true })).toBeVisible();
  await shoot(page, "W03-plans-offre-tous");
  // The whole line opens the plan, its price too: the link lies over it, which a plain click would refuse.
  await fan.locator(".amount").click({ force: true });
  await expect(page).toHaveURL(/\/plan-offre\/pl_ventilateur$/u);
});

test("W03 / Plans d'offre: plans that can't be read are never « aucun »", async ({ page }) => {
  await page.goto("/boutique/sf_plans_illisibles");
  await expect(heading(page, 3, "Plans indisponibles")).toBeVisible();
  await expect(page.getByText(/aucun/iu)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "W03-plans-indisponibles");
});

test("W03 / Produits: cards two to a row with the product whole at their top, more than four open in place, and a similar product's photograph says so", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const asked = await serveSquares(page);
  const response = await page.goto("/boutique/sf_prix_nombreux");
  const rows = priceRows(page);
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(3)).toBeVisible();
  await expect(rows.nth(4)).toBeHidden();
  const [first, second, third] = await Promise.all([0, 1, 2].map(async (index) => rows.nth(index).boundingBox()));
  expect([first?.y, first?.width]).toEqual([second?.y, second?.width]);
  expect(third?.y).toBeGreaterThan((first?.y ?? 0) + (first?.height ?? 0));
  const rice = await standing(rows.nth(0).getByRole("img"));
  expect(Math.abs(rice.high - 0.68), JSON.stringify(rice)).toBeLessThan(0.02);
  expect(Math.abs(rice.wide / rice.high - 0.75), JSON.stringify(rice)).toBeLessThan(0.02);
  expect((await standing(rows.nth(1).getByRole("img"))).placeHeight).toBe(rice.placeHeight);
  // On a narrower phone too, still two to a row; on the narrowest, one.
  const together = async () => (await rows.nth(0).boundingBox())?.y === (await rows.nth(1).boundingBox())?.y;
  await page.setViewportSize({ width: 344, height: 800 });
  expect(await together()).toBe(true);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await together()).toBe(false);
  await page.setViewportSize({ width: 390, height: 844 });
  // An approved photograph of the product, or of one like it, which says so; never one from elsewhere (T71).
  await expect(rows.nth(0).getByRole("img", { name: "Sac de riz parfumé de 25 kg, vu de face" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("exacte");
  await expect(rows.nth(1).getByText("Photo représentative", { exact: true })).toBeVisible();
  await expect(rows.nth(2).getByText("Pas de photo", { exact: true })).toBeVisible();
  await accessible(page);
  await shoot(page, "W03-produits-nombreux");

  const all = page.locator("summary");
  await expect(all).toHaveText("Voir tous les produits");
  expect((await all.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await all.focus();
  await page.keyboard.press("Enter");
  await expect(rows.nth(4)).toBeVisible();
  // Those opened keep the size of the four above them.
  expect((await rows.nth(4).boundingBox())?.width).toBe((await rows.nth(0).boundingBox())?.width);
  await expect(rows.nth(3).getByText("Pas de photo", { exact: true })).toBeVisible();
  // The exact pack, which this title doesn't state (T4); the others' is said once, in theirs.
  await expect(rows.nth(3).getByText(/^carton de 12\s×\s400\sg$/u)).toBeVisible();
  await expect(rows.nth(4).getByText(/sac de 25\skg/u)).toHaveCount(1);
  // In its 24th hour, a price still counts (T2).
  await expect(rows.nth(4).getByText(/^En stock · confirmé le 1er\sdécembre à 10\sh$/u)).toBeVisible();
  await expect(rows.nth(5).getByText("Prix à voir en boutique", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Seuls/u)).toHaveCount(0);
  expect([...new Set(asked)].sort()).toEqual([
    `${STORAGE}public/catalog/farine/160.webp`,
    `${STORAGE}public/catalog/riz/320.webp`,
  ]);
  expect(await response?.text()).not.toContain(SENTINEL);
  await accessible(page);
  await shoot(page, "W03-produits-tous");
});

test.describe("on a phone of three pixels a point", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });

  test("W03 / Produits: a product's photograph loads its sharper copy (T52)", async ({ page }) => {
    const asked = await serveSquares(page);
    await page.goto("/boutique/sf_prix_nombreux");
    await expect
      .poll(() => [...new Set(asked)].sort())
      .toEqual([
        // It has only that one.
        `${STORAGE}public/catalog/farine/160.webp`,
        `${STORAGE}public/catalog/riz/640.webp`,
      ]);
  });
});

test("W03 / Produits: a shop with more than a hundred says that the first hundred show", async ({ page }) => {
  await page.goto("/boutique/sf_prix_cent");
  await expect(priceRows(page)).toHaveCount(100);
  // Said after the last of them, not under the first four.
  const some = page.getByText("Seuls 100 produits sont affichés ici.");
  await expect(some).toBeHidden();
  await page.getByText("Voir tous les produits").click();
  await expect(some).toBeVisible();
});

test("W03 / Produits: a photograph that doesn't load leaves its words in its place", async ({ page }) => {
  await page.route(/\/storage\/v1\/object\//u, (route) => route.abort());
  await page.goto("/boutique/sf_prix_nombreux");
  const photo = priceRows(page).nth(0).getByRole("img", { name: "Sac de riz parfumé de 25 kg, vu de face" });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img) => (img as HTMLImageElement).complete)).toBe(true);
  // As large as the photograph would be.
  const { width, height } = (await photo.boundingBox()) ?? { width: 0, height: 0 };
  expect(width).toBeGreaterThan(90);
  expect(Math.abs(width / height - SHAPES.riz.width / SHAPES.riz.height)).toBeLessThan(0.01);
  await expect(photo).not.toHaveCSS("color", "rgba(0, 0, 0, 0)");
  await shoot(page, "W03-produits-photo-non-chargee");
});

test("W03 / Produits: products that can't be read say so, never that there are none", async ({ page }) => {
  await page.goto("/boutique/sf_prix_casses");
  await expect(heading(page, 3, "Produits indisponibles")).toBeVisible();
  await expect(page.getByText("Réessaie plus tard.")).toBeVisible();
  await expect(page.getByText(/aucun/iu)).toHaveCount(0);
  await expect(page.getByText("Huile végétale")).toHaveCount(0);
  await expect(page.getByText("Avenue de la Liberté, secteur 4")).toBeVisible();
  await accessible(page);
  await shoot(page, "W03-produits-indisponibles");
});

test("W03 / Introuvable: an unknown, an unpublished and a malformed id answer the site's one missing page", async ({
  page,
  request,
}) => {
  await resetSeen();
  const addresses = [
    "/boutique/inconnu",
    `/boutique/${UNPUBLISHED}`,
    "/boutique/a.b",
    "/boutique/a%2Fb",
    "/boutique/%E9",
  ];
  const answers = await Promise.all(addresses.map(async (path) => served(await request.get(path))));
  const reference = await served(await request.get("/plan-d-offre/inconnu"));
  expect(reference.status).toBe(404);
  for (const [index, answer] of answers.entries()) {
    // The same status, headers and body as any missing address, the address itself set aside (T7).
    expect(answer, addresses[index]).toEqual(reference);
  }
  // Only well-formed ids reach the API, in any order: the five requests went together.
  expect((await seenByApi()).map((r) => r.path).sort()).toEqual(
    [`/v1/storefronts/inconnu`, `/v1/storefronts/${UNPUBLISHED}`].sort(),
  );

  const response = await page.goto(`/boutique/${UNPUBLISHED}`);
  expect(response?.status()).toBe(404);
  await expect(heading(page, 1, "Page introuvable")).toBeVisible();
  await expect(page.getByText("Cette page n’existe pas ou n’est plus disponible.")).toBeVisible();
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/u);
  await expect(page.getByRole("link", { name: "Mon Bro" })).toHaveAttribute("href", "/");
  await accessible(page);
  await shoot(page, "W03-introuvable");
});

test("W03 / Introuvable: NOT_FOUND from a slow API still answers the missing page rendered on the server", async ({
  request,
}) => {
  // The proxy waits as long as the page would, so the page never meets NOT_FOUND itself, whose
  // notFound() Next 16 renders without a body (docs/LIMITATIONS.md).
  const answer = await served(await request.get("/boutique/sf_lente"));
  expect(answer).toEqual(await served(await request.get("/plan-d-offre/inconnu")));
  expect(answer.body).toContain("Page introuvable");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the storefront and the missing page read the same", async ({ page }) => {
    await page.goto("/boutique/sf_boutique_a");
    await expect(heading(page, 1, "Boutique A")).toBeVisible();
    await expect(page.getByText("Boutique vérifiée", { exact: true })).toBeVisible();
    await expect(page.getByText(/^Lundi–samedi · 8\sh–18\sh$/u)).toBeVisible();
    await page.getByText("Lire les avis", { exact: true }).click();
    await expect(page.getByText("Merci pour votre retour.")).toBeVisible();
    await page.goto("/boutique/sf_prix_nombreux");
    await expect(priceRows(page).nth(4)).toBeHidden();
    await page.getByText("Voir tous les produits").click();
    await expect(priceRows(page).nth(4)).toBeVisible();
    await servePhotos(page);
    await page.goto("/boutique/sf_photos");
    const photos = page.getByRole("img", { name: /^Photo \d sur 3 de Maison Awa$/u });
    await expect(photos).toHaveCount(3);
    for (const index of [0, 1, 2]) {
      await photos.nth(index).scrollIntoViewIfNeeded();
      await expect.poll(() => photos.nth(index).evaluate((img) => (img as HTMLImageElement).naturalWidth)).not.toBe(0);
    }
    await page.goto("/boutique/inconnu");
    await expect(heading(page, 1, "Page introuvable")).toBeVisible();
    await expect(page.getByText("Cette page n’existe pas ou n’est plus disponible.")).toBeVisible();
  });
});

/** A blank of a photo's own size, a test's answer for its address: no imagery (T50). */
const blank = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}"/>`;

/** The photos sf_photos serves, by file, with their sizes (e2e/fixtures.ts). */
const SIZES = {
  "front.webp": [1200, 800],
  "front-small.webp": [640, 427],
  "inside.webp": [900, 1200],
  "inside-small.webp": [480, 640],
  "shelves.webp": [1200, 900],
} as const;

/** Answers the Storage prefix's photos with blanks of their sizes; gives the addresses asked for. */
async function servePhotos(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route(`${STORAGE}**`, async (route) => {
    const url = route.request().url();
    asked.push(url);
    const [width, height] = SIZES[new URL(url).pathname.split("/").at(-1) as keyof typeof SIZES];
    await route.fulfill({ status: 200, contentType: "image/svg+xml", body: blank(width, height) });
  });
  return asked;
}

test("W03 / Photos: a phone of two pixels a point or fewer loads each small copy, a sharper one or a wide screen the large (T52)", async ({
  browser,
}) => {
  const large = ["front.webp", "inside.webp", "shelves.webp"];
  // The third photo has no small copy yet.
  const small = ["front-small.webp", "inside-small.webp", "shelves.webp"];
  for (const [width, deviceScaleFactor, expected] of [
    [240, 1, small],
    [320, 1.5, small],
    [360, 2, small],
    [390, 3, large],
    [480, 2, large],
    [1280, 1, large],
  ] as const) {
    const context = await browser.newContext({ viewport: { width, height: 740 }, deviceScaleFactor });
    const page = await context.newPage();
    const asked = await servePhotos(page);
    await page.goto("/boutique/sf_photos");
    const photos = page.getByRole("img", { name: /^Photo \d sur 3 de Maison Awa$/u });
    for (const index of [0, 1, 2]) {
      await photos.nth(index).scrollIntoViewIfNeeded();
      await expect.poll(() => photos.nth(index).evaluate((img) => (img as HTMLImageElement).naturalWidth)).not.toBe(0);
    }
    // One copy of each, never both.
    expect(asked.map((url) => new URL(url).pathname.split("/").at(-1)).sort()).toEqual([...expected].sort());
    await context.close();
  }
});

test("W03 / Photos: beside each other over the name, each whole and as tall as the others, from the Storage prefix alone", async ({
  page,
}) => {
  const refused: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/u.test(message.text())) refused.push(message.text());
  });
  const asked = await servePhotos(page);
  await page.route("https://elsewhere.example/**", async (route) => {
    asked.push(route.request().url());
    await route.abort();
  });
  await page.goto("/boutique/sf_photos");
  await expect(heading(page, 1, "Maison Awa")).toBeVisible();
  // The merchant's own name isn't its shop's (ADR-101).
  await expect(page.getByText("Awa Commerce")).toHaveCount(0);
  await expect(page.locator(".letter")).toHaveCount(0);
  await expect(page.getByText(/^Lundi–vendredi · 08:30–12\sh, 15\sh–19\sh$/u)).toBeVisible();
  await expect(page.getByText("Samedi–dimanche · fermé")).toBeVisible();
  const photos = page.getByRole("img", { name: /^Photo \d sur 3 de Maison Awa$/u });
  await expect(photos).toHaveCount(3);
  await expect(photos.first()).toHaveAttribute("src", `${STORAGE}public/branch-photos/front.webp`);
  await expect(photos.first()).toHaveAttribute("loading", "eager");
  await expect(photos.nth(1)).toHaveAttribute("loading", "lazy");
  for (const index of [1, 2]) await photos.nth(index).scrollIntoViewIfNeeded();
  await expect
    .poll(() => photos.evaluateAll((all) => all.map((img) => (img as HTMLImageElement).naturalWidth)))
    .toEqual([1200, 900, 1200]);
  // At every width: in one row, the next one's edge in sight, each whole in a place as tall as the others'; and the
  // name under them, still on the first screen.
  const start = page.viewportSize() ?? { width: 1280, height: 720 };
  const list = page.getByRole("list", { name: "Photos de la boutique" });
  for (const size of [
    { width: 390, height: 844 },
    { width: 320, height: 640 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(size);
    await list.evaluate((one) => {
      one.scrollLeft = 0;
    });
    const row = await list.boundingBox();
    const boxes = await photos.evaluateAll((all) =>
      all.map((img) => {
        const { left, top, width, height } = img.getBoundingClientRect();
        return { left, top, size: `${width.toFixed(1)}x${height.toFixed(1)}`, fit: getComputedStyle(img).objectFit };
      }),
    );
    expect(new Set(boxes.map(({ top }) => top)).size).toBe(1);
    expect(new Set(boxes.map((box) => box.size)).size).toBe(1);
    expect(boxes.every(({ fit }) => fit === "contain")).toBe(true);
    expect(boxes[1]?.left).toBeLessThan((row?.x ?? 0) + (row?.width ?? 0));
    const name = await heading(page, 1, "Maison Awa").boundingBox();
    expect(name?.y).toBeGreaterThan((row?.y ?? 0) + (row?.height ?? 0));
    expect((name?.y ?? 0) + (name?.height ?? 0)).toBeLessThan(size.height);
  }
  await page.setViewportSize(start);
  // The keyboard slides them too.
  await list.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => list.evaluate((one) => one.scrollLeft)).toBeGreaterThan(0);
  await list.evaluate((one: HTMLElement) => {
    one.blur();
    one.scrollLeft = 0;
  });
  expect(asked.every((url) => url.startsWith(STORAGE))).toBe(true);
  expect(refused).toEqual([]);
  await accessible(page);
  await shoot(page, "W03-photos");
});

test("W03 / Complète: one photo whole over the name, then the shop, its plans, its products and its reviews, in that order", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await servePhotos(page);
  await page.goto("/boutique/sf_complete");
  const photo = page.getByRole("img", { name: "Photo de Boutique A", exact: true });
  await expect(photo).toHaveCSS("object-fit", "contain");
  const [picture, name] = [await photo.boundingBox(), await heading(page, 1, "Boutique A").boundingBox()];
  // An upright photo leaves the name on the first screen.
  expect(name?.y).toBeGreaterThan((picture?.y ?? 0) + (picture?.height ?? 0));
  expect((name?.y ?? 0) + (name?.height ?? 0)).toBeLessThan(500);
  await expect(page.getByRole("list", { name: "Photos de la boutique" })).toHaveCount(0);
  await expect(page.locator(".letter")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Les bons plans",
    "Produits",
    "Avis issus d’achats terminés",
  ]);
  await accessible(page);
  await shoot(page, "W03-complete");
});

test("W03 / Avis indisponibles: reviews that don't load say so, and the rest of the page stands", async ({ page }) => {
  await page.goto("/boutique/sf_avis_indisponibles");
  await expect(page.getByText("Boutique vérifiée", { exact: true })).toBeVisible();
  await expect(heading(page, 2, "Avis issus d’achats terminés")).toBeVisible();
  await expect(heading(page, 3, "Avis indisponibles")).toBeVisible();
  await expect(page.getByText("Réessaie plus tard.")).toBeVisible();
  await accessible(page);
  await shoot(page, "W03-avis-indisponibles");
});

test("W03 / Service indisponible: an API that refuses or breaks the contract, a way to try again, not indexed", async ({
  page,
}) => {
  // One read, by the proxy: the page doesn't ask again. The answer is 503, never kept as the shop's page.
  for (const id of ["sf_indisponible", "sf_cassee"]) {
    await resetSeen();
    const response = await page.goto(`/boutique/${id}`);
    expect(
      (await seenByApi()).map((r) => r.path),
      id,
    ).toEqual([`/v1/storefronts/${id}`]);
    expect(response?.status(), id).toBe(503);
    expect(response?.headers(), id).toMatchObject({ "retry-after": "60", "referrer-policy": "no-referrer" });
    await expect(heading(page, 1, "Service indisponible")).toBeVisible();
    await expect(page.getByText("Réessaie plus tard.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `/boutique/${id}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    await expect(page.getByText("La boutique", { exact: true })).toBeVisible();
  }
  await accessible(page);
  await shoot(page, "W03-indisponible");
});
