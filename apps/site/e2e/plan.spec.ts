// W01 · a Plan d'offre's public page against a test double of the API (e2e/fake-api.ts; spec §10 to §13, §21;
// ux §21; handoff 8's B16 and B21; T7, T9, T10, T16, T28, T31, T36, T37, T44, T47): each state it can be in, as
// the contract's own examples give it, with the words the app says of the same plan. Nothing but its model
// reaches the HTML; nothing of the visitor reaches the API; it reads the same without JavaScript.
import { ApiError, OPERATIONS } from "@monbro/contracts";
import { expect, test, type Page } from "@playwright/test";
import Schema from "typebox/schema";

import { SENTINEL, STORAGE } from "./fixtures.ts";
import { accessible, narrowest, serveSquares, served, shoot, standing } from "./helpers.ts";
import { PLANS } from "./plan-fixtures.ts";

const API = "http://127.0.0.1:4120"; // playwright.config.ts API_PORT
const PLANTED = "PLANTED-by-the-visitor";

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly headers: readonly string[];
  readonly values: string;
}
const seenByApi = async () => (await (await fetch(`${API}/__test/seen`)).json()) as Seen[];
const resetSeen = () => fetch(`${API}/__test/reset`, { method: "POST" });

const heading = (page: Page, level: number, name: string | RegExp) => page.getByRole("heading", { level, name });
const main = (page: Page) => page.getByRole("main");
const LADDER = "Plus on en réserve, moins on paie";
/** The plan's prices: the list under their title. */
const ladder = (page: Page) =>
  page.getByRole("heading", { level: 2, name: LADDER }).locator("xpath=..").getByRole("list");
const conditions = (page: Page) => page.getByText("Les conditions du plan", { exact: true });

/** Opens a plan's page and its conditions; gives all its words. */
async function whole(page: Page, id: string): Promise<string> {
  await open(page, id);
  await conditions(page).click();
  return shown(page);
}

/** The page's text as a sighted visitor reads it: the amounts spoken for a screen reader left out. */
const shown = (page: Page) =>
  main(page).evaluate((node: HTMLElement) => {
    const spoken = [...node.querySelectorAll<HTMLElement>(".visually-hidden")];
    for (const one of spoken) one.style.display = "none";
    const text = node.innerText.replace(/\s+/gu, " ").trim();
    for (const one of spoken) one.style.display = "";
    return text;
  });

async function open(page: Page, id: string): Promise<void> {
  const response = await page.goto(`/plan-offre/${id}`);
  expect(response?.status(), id).toBe(200);
}

test("every fixture is an answer the contract allows", () => {
  const operation = OPERATIONS.find((one) => one.id === "getCampaign");
  expect(operation?.path).toBe("/v1/campaigns/{campaign_id}");
  if (operation === undefined || !("json" in operation.ok)) throw new Error("getCampaign answers no JSON");
  const plan = Schema.Compile(operation.ok.json);
  const error = Schema.Compile(ApiError);
  for (const [name, { status, body }] of Object.entries(PLANS)) {
    const schema = status === 200 ? plan : error;
    expect(schema.Check(body), `${name}: ${JSON.stringify(schema.Errors(body)).slice(0, 400)}`).toBe(true);
  }
});

test("W01 / Campagne: what's sold, by whom, its price and how low it can go, until when; nothing else reaches the page, and nothing of the visitor the API", async ({
  page,
}) => {
  const origins = new Set<string>();
  page.on("request", (request) => origins.add(new URL(request.url()).origin));
  await page.context().addCookies([{ name: "session", value: PLANTED, url: "http://localhost:3100" }]);
  await page.setExtraHTTPHeaders({
    authorization: `Bearer ${PLANTED}`,
    "x-forwarded-for": "203.0.113.7",
    // Only the site's proxy says whether its read went unanswered: a visitor's word is dropped.
    "x-monbro-probe": "unavailable",
  });
  await resetSeen();
  const response = await page.goto("/plan-offre/deposit", { referer: `https://wa.me/${PLANTED}` });
  expect(response?.status()).toBe(200);
  expect(response?.headers()["cache-control"]).toContain("no-store");

  await expect(page).toHaveTitle("Ventilateur sur pied 16 pouces · Boutique A, Gounghin · Mon Bro");
  const description = page.locator('meta[property="og:description"]');
  await expect(description).toHaveAttribute(
    "content",
    /^Simulation — aucun argent réel\. Plan d’offre\s: plus on en réserve, moins chacun paie\.$/u,
  );
  await expect(heading(page, 1, "Ventilateur sur pied 16 pouces")).toBeVisible();
  expect(await shown(page)).toBe(
    [
      "Simulation — aucun argent réel",
      "Pas de photo Ventilateur sur pied 16 pouces Boutique A · Gounghin Neuf · garantie 6 mois",
      "13 500 F prix de départ Peut encore baisser à 10 000 F",
      "17 sur 30 pièces réservées Encore 3 pièces pour passer à 12 000 F. Minimum atteint",
      "Plus on en réserve, moins on paie 10 à 19 pièces Prix actuel 13 500 F 20 à 29 pièces 12 000 F",
      "30 pièces Meilleur prix 10 000 F Fin le 4 déc. à 18 h Retrait du 5 au 11 déc. Acompte : 3 000 F CFA",
      "Pour participer, ouvre l’application Mon Bro, puis « Bons plans ». Ce plan est dans la zone Gounghin.",
      "Les conditions du plan Actualisé le 3 décembre à 10 h",
    ].join(" "),
  );
  // The rest is one press away, in the browser's own disclosure.
  await conditions(page).click();
  expect(await shown(page)).toContain(
    [
      "Les conditions du plan",
      "Le prix de départ 13 500 F CFA pour ce produit. Le prix ne peut pas monter plus haut.",
      "Pour participer, tu paies 3 000 F CFA. Au retrait, tu paies le reste.",
      "Le prix Il baisse quand d’autres paient.",
      "La fin du plan Le vendredi 4 décembre 2026 à 18 h.",
      "Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés. Il est le même pour tous.",
      "Au retrait Du 5 décembre au 11 décembre à 18 h. Rue du marché En face de la pharmacie",
      "Il te reste 10 500 F CFA à payer, ou moins si le prix est plus bas à la fin.",
      "Annuler Tu peux annuler jusqu’à la fin du plan. Ce que tu as payé te revient en entier.",
      "Si le plan s’arrête Il s’arrête s’il y a moins de 10 pièces réservées à la fin, ou si la boutique ou Mon Bro l’annule.",
      "Ce que tu as payé te revient en entier. Actualisé le",
    ].join(" "),
  );
  await accessible(page);
  await shoot(page, "W01-conditions");
  await conditions(page).click();
  await expect(main(page).getByRole("link")).toHaveCount(1);
  expect((await main(page).getByRole("link").boundingBox())?.height).toBeGreaterThanOrEqual(48);
  // Heard in full (T4, ux §22): the amounts, the counts, the days with their year.
  for (const heard of [
    "Encore 3 pièces pour passer à 12000 francs CFA.",
    "17 pièces réservées sur 30",
    /^Fin le vendredi 4\sdécembre\s2026 à 18\sh$/u,
    "Acompte : 3000 francs CFA",
  ]) {
    await expect(main(page).getByText(heard, typeof heard === "string" ? { exact: true } : {})).toHaveCount(1);
  }
  await expect(page.getByRole("link", { name: "Boutique A · Gounghin" })).toHaveAttribute(
    "href",
    "/boutique/bq_3Hd8Kw6Pz1",
  );

  // Only the model's fields reach the page, its data included (T9), and it calls nobody else (T16).
  const html = await (await page.request.get("/plan-offre/deposit")).text();
  expect(html).not.toContain(SENTINEL);
  expect(await page.content()).not.toContain(SENTINEL);
  expect([...origins]).toEqual(["http://localhost:3100"]);
  // The API hears the plan's id and nothing of the visitor.
  for (const { method, path, headers, values } of await seenByApi()) {
    expect(method).toBe("GET");
    expect(path).toBe("/v1/campaigns/deposit");
    expect(values).not.toContain(PLANTED);
    expect(values).not.toContain("203.0.113.7");
    for (const name of ["cookie", "authorization", "referer", "x-forwarded-for", "x-monbro-probe"]) {
      expect(headers).not.toContain(name);
    }
  }
  await accessible(page);
  await shoot(page, "W01-campagne");
});

test("W01 / Paiement intégral, avec des frais: what's paid now, the fees apart, the pack and the photograph's kind (T4, T38, T71)", async ({
  page,
}) => {
  await serveSquares(page);
  const full = await whole(page, "full_payment");
  expect(full).toMatch(/ À payer : 12 500 F CFA /u);
  expect(full).toMatch(
    /Pour participer, tu paies le prix de départ, 12 500 F CFA\. Si le prix est plus bas à la fin, la différence te revient\./u,
  );
  expect(full).not.toMatch(/frais|Il te reste|Acompte/iu);
  expect(full.match(/la différence te revient/gu)).toHaveLength(1);
  await accessible(page);
  await open(page, "full_payment");
  await shoot(page, "W01-paiement-integral");

  // One published before keeps its terms, and shows only the prices it can end at (ADR-085).
  const kept = await whole(page, "kept_terms");
  expect(kept).toMatch(
    /Prix de départ : 14 000 F 12 500 F prix provisoire Peut encore baisser à 12 000 F .* 30 à 74 pièces Prix actuel 12 500 F 75/u,
  );
  expect(kept).toMatch(/Pour participer, tu paies le prix de départ, 14 000 F CFA\./u);
  expect(kept).not.toMatch(/1 à 29/u);
  // Its first price, struck out above, is what is asked now: the difference is said right there, terms closed.
  expect(kept).toMatch(/ À payer : 14 000 F CFA Si le prix est plus bas à la fin, la différence te revient\. Pour /u);
  await open(page, "kept_terms");
  await shoot(page, "W01-paiement-integral-prix-baisse");
  await open(page, "kept_terms_few");
  expect(await shown(page)).toMatch(
    / Prix de départ : 14 000 F 12 500 F dès 30 pièces réservées Peut encore baisser à 12 000 F 12 sur 75 pièces réservées/u,
  );
  // One price left to end at, lower than what is paid now: it says what happens to the difference.
  expect(await whole(page, "kept_terms_last")).toMatch(
    / Prix de départ : 14 000 F 12 000 F dès 75 pièces réservées 40 sur 75 pièces .*Pour participer, tu paies le prix de départ, 14 000 F CFA\. Si le prix est plus bas/u,
  );

  const fees = await whole(page, "fees");
  expect(fees).toMatch(/ À payer : 12 500 F CFA \+ 150 F CFA de frais /u);
  // What is paid now says the fees, and the conditions that the price is said without them.
  expect(fees).toMatch(/ 12 500 F prix de départ Peut encore baisser à 12 000 F \d+ sur /u);
  expect(fees).toMatch(
    / Le prix de départ 12 500 F CFA pour ce produit, frais à part\. Le prix ne peut pas monter plus haut\. /u,
  );
  await expect(main(page).getByText("Peut encore baisser à 12000 francs CFA", { exact: true })).toHaveCount(1);
  expect(await whole(page, "fees_lowest")).toMatch(/ Prix de départ : 12 500 F 12 000 F prix provisoire \d+ sur /u);
  // What comes back never includes them once a place is confirmed (spec §13), said before anyone pays.
  expect(fees).toMatch(/Une fois ta place confirmée, les frais ne reviennent pas\./u);
  expect(fees).toMatch(/Avec les frais, tu paies 12 650 F CFA en ligne\./u);
  // Whether the buyer leaves or the plan stops.
  expect(fees.match(/Ce que tu as payé pour le produit te revient en entier\./gu)).toHaveLength(2);
  expect(fees).not.toContain("Ce que tu as payé te revient");
  await open(page, "fees");
  await expect(page.getByRole("img", { name: "Sac de riz parfumé de 25 kg, vu de face" })).toHaveAttribute(
    "src",
    `${STORAGE}public/catalog/riz/160.webp`,
  );
  await expect(page.getByText(/^sac de 25\skg$/u)).toBeVisible();
  // The product itself bears no word; one like it says so (the founder, 29 December 2026; T71).
  await expect(main(page)).not.toContainText(/exacte|représentative/u);
  await accessible(page);
  await shoot(page, "W01-frais");
  await open(page, "representative");
  await expect(page.getByText("Photo représentative")).toBeVisible();
});

test("W01: a photograph stands whole in its card with air around it, whatever its shape, at the app's own sizes (T71)", async ({
  page,
}) => {
  await serveSquares(page);
  // The product's share of the card, wide and high: 68 % or 56 %, whichever it reaches first. Measured on the page as
  // drawn, so a product cut or stretched would show.
  const cases = [
    ["photo_wide", 0.68, 0.425],
    ["photo_upright", 0.42, 0.56],
    ["photo_square", 0.56, 0.56],
    // Its shape unsaid, the whole square shows.
    ["photo_unsaid", 0.56, 0.56],
  ] as const;
  for (const [width, height] of [
    [390, 844],
    [320, 720],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const [id, wide, high] of cases) {
      await open(page, id);
      const at = await standing(main(page).getByRole("img"));
      const where = `${id} at ${String(width)}: ${JSON.stringify(at)}`;
      expect(Math.abs(at.wide - wide), where).toBeLessThan(0.012);
      expect(Math.abs(at.high - high), where).toBeLessThan(0.012);
      expect(Math.abs(at.left - at.right), where).toBeLessThan(0.012);
      expect(Math.abs(at.above - at.below), where).toBeLessThan(0.012);
      expect(at.above, where).toBeGreaterThan(0.035);
      expect(at.above, where).toBeLessThan(0.06);
    }
  }
  await open(page, "photo_wide");
  await expect(main(page)).not.toContainText(/exacte|représentative/u);
  await accessible(page);
  await shoot(page, "W01-photo");
});

test("W01: a shop's name in one long word breaks, rather than widen the page (T51)", async ({ page }) => {
  await open(page, "long_word");
  const shop = main(page).getByRole("link", { name: /^ÉtablissementsOuédraogoEtFrères/u });
  expect((await shop.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await shoot(page, "W01-nom-long");
  expect(await narrowest(page)).toBe(320);
});

test("W01 and W03: a browser that can't measure a card still draws its photograph within the page", async ({
  page,
}) => {
  await serveSquares(page);
  // As such a browser reads the site's style: no container unit, no container rule, and what's kept for it.
  await page.route(/\.css(?:\?|$)/u, async (route) => {
    const response = await route.fetch();
    const css = await response.text();
    const old = css
      .replaceAll(/@supports not \(width:\s*1cqi\)/gu, "@media all")
      .replaceAll(/@container[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/gu, "")
      .replaceAll(/[\w-]+:[^;{}]*cqi[^;{}]*;?/gu, "");
    expect(css).toContain("cqi");
    expect(old).not.toContain("cqi");
    await route.fulfill({ response, body: old });
  });
  for (const address of [
    "/plan-offre/photo_wide",
    "/plan-offre/photo_upright",
    "/boutique/sf_prix_nombreux",
    "/boutique/sf_plans",
  ])
    for (const width of [390, 320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(address);
      const photo = main(page).locator(".product-shape img").first();
      const box = await photo.boundingBox();
      const card = await photo.locator("xpath=ancestor::*[contains(@class, 'product-picture')]").boundingBox();
      const where = `${address} at ${String(width)}: ${JSON.stringify(box)}`;
      expect(box?.width, where).toBeGreaterThan(60);
      expect(box?.width, where).toBeLessThan((card?.width ?? 0) * 0.9);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(width);
    }
});

test("W01: several photographs slide beside each other, by finger or by keyboard, each as tall, and one of a similar product says so (ADR-084; T71)", async ({
  page,
}) => {
  const asked = await serveSquares(page);
  await open(page, "five_photos");
  const photos = page.getByRole("list", { name: "Photos du produit" });
  await expect(photos.getByRole("img")).toHaveCount(5);
  await expect(main(page)).not.toContainText(/exacte|représentative/u);
  const heights = () =>
    page
      .locator(".product-picture")
      .evaluateAll((all) => new Set(all.map((one) => one.getBoundingClientRect().height)).size);
  expect(await heights()).toBe(1);
  // The first one's product, wide: 77 % of its slide, and whole.
  const { wide, high } = await standing(photos.getByRole("img").first());
  expect(Math.abs(wide - 0.77), `${String(wide)} by ${String(high)}`).toBeLessThan(0.015);
  expect(Math.abs(wide / high - 1.6), `${String(wide)} by ${String(high)}`).toBeLessThan(0.05);
  await expect(photos.getByRole("img").first()).toHaveAttribute("src", `${STORAGE}public/catalog/face/640.webp`);
  // Wide enough for a phone, never the largest copy (spec §33).
  expect(asked.filter((url) => !url.endsWith("/640.webp"))).toEqual([]);
  await accessible(page);
  await shoot(page, "W01-cinq-photos");
  await photos.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => photos.evaluate((list) => list.scrollLeft)).toBeGreaterThan(0);

  await open(page, "photos");
  await expect(main(page).getByText("Photo représentative")).toHaveCount(1);
  expect(await heights()).toBe(1);
  await expect(photos.getByRole("listitem").last()).toContainText("Photo représentative");
});

test("W01 / Prix de départ: the first price struck out over the one it has fallen to, heard in words, and three prices at most (T28; ADR-106)", async ({
  page,
}) => {
  await open(page, "dropped");
  expect(await shown(page)).toMatch(
    / Prix de départ : 13 500 F 12 000 F prix provisoire Peut encore baisser à 10 000 F 22 sur 30 /u,
  );
  await expect(page.locator("s")).toHaveText(/^13\s500\sF$/u);
  await expect(main(page).getByText("Prix de départ, 13500 francs CFA", { exact: true })).toHaveCount(1);
  await accessible(page);
  await shoot(page, "W01-prix-de-depart");
  // Nowhere the shop's price without the plan, which the answers still carry; and « maximum » nowhere at all.
  for (const id of ["dropped", "deposit", "nobody", "one_price", "full_payment", "verifying"]) {
    const text = await whole(page, id);
    expect(text, id).not.toMatch(/maximum|99 000/iu);
    expect(await page.content(), id).not.toContain("99000");
  }
  // Nothing is struck out while the price is still the first, nor beside a final price.
  for (const id of ["deposit", "nobody", "scheduled", "suspended", "successful"]) {
    await open(page, id);
    await expect(page.locator("s"), id).toHaveCount(0);
  }
  expect(await shown(page)).toMatch(/Prix final 10 000 F 30 pièces réservées/u);
  await expect(main(page)).not.toContainText("départ");
});

test("W01 / Aucun acheteur, Minimum bientôt atteint, Prix unique, Dernier palier atteint, Pas encore ouvert: the highest price until the plan can succeed, then the price of the moment (T28, T31)", async ({
  page,
}) => {
  // Below the minimum there's one price to promise: the highest a successful plan can end at.
  await open(page, "nobody");
  expect(await shown(page)).toMatch(
    / 13 500 F dès 10 pièces réservées Peut encore baisser à 10 000 F 0 sur 30 pièces réservées Encore 10 pièces pour débloquer le plan\. Plus on en réserve, moins on paie 10 à 19 pièces 13 500 F 20 à 29 pièces 12 000 F 30 pièces Meilleur prix 10 000 F /u,
  );
  expect(await shown(page)).not.toMatch(/provisoire|Minimum atteint|Prix actuel/u);
  await accessible(page);
  await shoot(page, "W01-aucun-acheteur");

  // Its conditions say which price they speak of, and from how many pieces.
  expect(await whole(page, "nobody")).toMatch(
    /Le prix 13 500 F CFA, dès 10 pièces réservées\. Il baisse quand d’autres paient\. La fin/u,
  );

  await open(page, "one_piece");
  // Without a minimum, the first piece unlocks nothing: the next price is what's still to reach (ADR-095).
  expect(await shown(page)).toMatch(
    / 13 500 F prix de départ Peut encore baisser à 10 000 F 0 sur 30 pièces réservées Encore 20 pièces pour passer à 12 000 F\. Plus on en réserve/u,
  );
  await expect(main(page)).not.toContainText(/débloquer|minimum/iu);

  await open(page, "one_missing");
  expect(await shown(page)).toMatch(/9 sur 30 pièces réservées Encore 1 pièce pour débloquer le plan\./u);

  await open(page, "one_price");
  expect(await shown(page)).toMatch(
    / 13 500 F le même prix pour tous 17 sur 30 pièces réservées Minimum atteint Fin le 4 déc\./u,
  );
  await expect(main(page)).not.toContainText(/moins on paie|baisse|meilleur|départ/iu);
  await shoot(page, "W01-prix-unique");

  await open(page, "lowest");
  expect(await shown(page)).toMatch(
    / Prix de départ : 13 500 F 10 000 F prix provisoire 30 sur 30 pièces réservées Le meilleur prix est atteint\. Minimum atteint/u,
  );
  await expect(main(page)).not.toContainText(/Encore|baisse/u);
  await expect(ladder(page).getByRole("listitem").last()).toContainText("Prix actuel · Meilleur prix");
  await shoot(page, "W01-dernier-palier");

  await open(page, "scheduled");
  const text = await shown(page);
  expect(text).toMatch(/Ouvre le 2 déc\. à 10 h 75 000 F dès 15 pièces réservées Peut encore baisser à 70 000 F Plus/u);
  expect(text).not.toMatch(/prix provisoire|sur \d+ pièces|Prix actuel|Pour participer/u);
  await accessible(page);
  await shoot(page, "W01-pas-encore-ouvert");
  // Stopped before it opens: said there too.
  // At the best price, it can only rise again.
  const best = await whole(page, "lowest");
  expect(best).toMatch(/Le prix provisoire Il peut remonter si quelqu’un annule\. La fin/u);
  const stopped = await whole(page, "scheduled_stopped");
  expect(stopped).toMatch(
    /Ouvre le 2 déc\. à 10 h Ce plan ne prend pas de nouveaux acheteurs pour le moment 75 000 F dès/u,
  );
  expect(stopped).toMatch(/Une fois ton paiement fait, tu ne peux plus annuler\./u);
});

test("W01 / Complet pour le moment, Sans nouvelles places: nobody is invited, and why is never said (T10, T37, A14)", async ({
  page,
}) => {
  for (const [id, words, state] of [
    ["full_for_now", "Toutes les places sont prises pour le moment", "W01-complet"],
    ["suspended", "Ce plan ne prend pas de nouveaux acheteurs pour le moment", "W01-sans-nouvelles-places"],
  ] as const) {
    await open(page, id);
    await expect(page.getByText(words)).toBeVisible();
    await expect(main(page)).not.toContainText("ouvre l’application");
    await expect(main(page)).not.toContainText("Encore");
    await accessible(page);
    await shoot(page, state);
  }
  await open(page, "suspended");
  await expect(main(page)).not.toContainText(/baisse/u);
  await open(page, "full_for_now");
  expect(await shown(page)).toMatch(
    /Une place peut se libérer avant la fin\. Prix de départ : 13 500 F 12 000 F prix provisoire Peut encore baisser à 10 000 F /u,
  );
});

test("W01: until when a buyer can leave, one buyer from the next price, a used product, real money, a check after midnight", async ({
  page,
}) => {
  expect(await whole(page, "leave_earlier")).toMatch(
    /Tu peux annuler jusqu’au 7 décembre à 18 h\. Ce que tu as payé te revient en entier\./u,
  );
  const text = await whole(page, "real");
  // Nothing under the link speaks of a simulation when the money is real.
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", /^Plan d’offre\s: /u);
  expect(text).toMatch(/Boutique A · Gounghin D’occasion 13 500 F/u);
  expect(text).toMatch(/Encore 1 pièce pour passer à 12 000 F\./u);
  expect(text).toMatch(/Il est trop tard pour annuler\. Si tu participes maintenant, tu ne pourras plus annuler\./u);
  expect(text).not.toMatch(/Simulation|garantie|Tu peux annuler/u);
  expect(await whole(page, "midnight")).toMatch(/Le prix est fixé le 9 décembre vers 00:05, une fois/u);
  expect(await whole(page, "one_day")).toMatch(/Retrait le 5 déc\. .* Au retrait Le 5 décembre, jusqu’à 18 h\. Rue/u);
  // Its shop has moved since: the address now first, then the one the plan was published with (FQ176).
  expect(await whole(page, "new_address")).toMatch(
    /Nouvelle adresse\s: Avenue de la Liberté À côté de la station-service Ancienne adresse\s: Rue du marché Il te reste/u,
  );
  await shoot(page, "W01-nouvelle-adresse");
  // A shop that closes at midnight: without its hour, the last day is the one before.
  expect(await whole(page, "until_midnight")).toMatch(
    /Retrait du 5 au 11 déc\. .* Du 5 décembre au 12 décembre à 0 h\./u,
  );
  // Nobody can take part: too late to leave, and no invitation.
  expect(await whole(page, "stopped_late")).toMatch(/Annuler Il est trop tard pour annuler\. Si le plan/u);
  // Nor does a price reached say that it can go back up, once nobody can leave.
  const held = await whole(page, "price_held");
  expect(held).toMatch(/ Prix de départ : 13 500 F 12 000 F prix provisoire Peut encore baisser à 10 000 F /u);
  expect(held).toMatch(/Le prix provisoire Il baisse quand d’autres paient\. La fin/u);
  // Its two lines are each heard whole, and its fees said beside what is paid now alone.
  await open(page, "price_fees");
  expect(await shown(page)).toMatch(/ Peut encore baisser à 10 000 F 22 sur 30 /u);
  for (const heard of ["Peut encore baisser à 10000 francs CFA", "Prix de départ, 13500 francs CFA"]) {
    await expect(main(page).getByText(heard, { exact: true })).toHaveCount(1);
  }
  await open(page, "one_price_fees");
  expect(await shown(page)).toMatch(/ 13 500 F le même prix pour tous 17 sur 30 /u);
  await open(page, "one_price_few");
  expect(await shown(page)).toMatch(/ 13 500 F dès 10 pièces réservées 4 sur 30 /u);
  // Its conditions say that one price once, and what the plan still needs.
  const few = await whole(page, "one_price_few");
  expect(few).toMatch(/ Les conditions du plan Le prix 13 500 F CFA pour ce produit, frais à part\. Pour participer/u);
  expect(few.match(/ Le prix 13 500/gu)).toHaveLength(1);
  expect(few).toMatch(/Il s’arrête s’il y a moins de 10 pièces réservées à la fin/u);
  await open(page, "price_stopped");
  expect(await shown(page)).toMatch(/ Prix de départ : 13 500 F 12 000 F prix provisoire 22 sur 30 /u);
});

test("W01 / Vérification des derniers paiements: the price stays provisional, nothing invites, and a check that lasts says so (T35, T37)", async ({
  page,
}) => {
  const text = await whole(page, "verifying");
  expect(text).toMatch(
    /Vérification des derniers paiements Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés\. Prix de départ : 13 500 F 12 000 F prix provisoire 28 sur 30 pièces réservées Minimum atteint /u,
  );
  // Nobody can join, pay or leave any more, and whether the price falls again isn't known.
  expect(text).not.toMatch(/Prix final|participer|Encore|Fin le|annuler|Acompte|baisse|remonter/u);
  expect(text.match(/Le prix est fixé/gu)).toHaveLength(1);
  await open(page, "verifying");
  await accessible(page);
  await shoot(page, "W01-verification");
  await open(page, "verifying_late");
  await expect(
    page.getByText("La vérification dure plus longtemps que prévu. Le prix n’est pas encore fixé."),
  ).toBeVisible();
  expect(await whole(page, "verifying_late")).not.toContain("Le prix est fixé");
  await open(page, "verifying_late");
  await shoot(page, "W01-verification-longue");
  // Below its minimum, no price is anybody's, and the conditions say what happens then.
  const short = await whole(page, "verifying_short");
  expect(short).toMatch(/ 13 500 F dès 10 pièces réservées 7 sur 30 pièces réservées Plus/u);
  expect(short).toMatch(/Il s’arrête s’il y a moins de 10 pièces réservées à la fin/u);
});

test("W01 / Clôturée, Minimum non atteint, Annulée: the result, and nothing to pay (T16, T36)", async ({ page }) => {
  await open(page, "successful");
  expect(await shown(page)).toMatch(
    /Ce plan est terminé Prix final 10 000 F 30 pièces réservées Prix fixé le 4 décembre à 18:06\. Retrait du 5 décembre au 11 décembre à 18 h Rue du marché En face/u,
  );
  await expect(ladder(page)).toHaveCount(0);
  await expect(conditions(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "W01-cloturee");
  await open(page, "moved_ended");
  expect(await shown(page)).toMatch(
    /Retrait du 5 décembre au 11 décembre à 18 h Nouvelle adresse\s: Avenue de la Liberté À côté de la station-service Ancienne adresse\s: Rue du marché/u,
  );

  await open(page, "unsuccessful");
  const missed = await shown(page);
  expect(missed).toMatch(
    /Minimum non atteint 7 pièces réservées sur les 10 nécessaires L’argent versé revient à chacun\./u,
  );
  expect(missed).not.toMatch(/\d F|Retrait/u);
  await accessible(page);
  await shoot(page, "W01-minimum-non-atteint");

  await open(page, "cancelled");
  expect(await shown(page)).toMatch(/Ce plan a été annulé\. L’argent versé revient à chacun\./u);
  await shoot(page, "W01-annulee");
  await open(page, "cancelled_empty");
  const empty = await shown(page);
  expect(empty).toMatch(/Ce plan a été annulé\./u);
  expect(empty).not.toMatch(/argent versé|\d F/u);
  await shoot(page, "W01-annulee-sans-acheteur");
  await open(page, "unsuccessful_fees");
  expect(await shown(page)).toMatch(
    /L’argent versé revient à chacun\. Les frais d’une place confirmée ne reviennent pas\./u,
  );
  await open(page, "unsuccessful_empty");
  const nobody = await shown(page);
  expect(nobody).toMatch(/Minimum non atteint Aucun paiement confirmé à la fin\./u);
  expect(nobody).not.toContain("argent versé");
});

test("W01 / Plusieurs pièces par personne: how many each may take, the price of one, and no word of a minimum (ADR-095)", async ({
  page,
}) => {
  await open(page, "several_each");
  expect(await shown(page)).toContain(
    [
      "Neuf · garantie 6 mois · jusqu’à 3 par personne",
      "13 500 F prix de départ Peut encore baisser à 10 000 F",
      "5 sur 30 pièces réservées Encore 15 pièces pour passer à 12 000 F.",
      "Plus on en réserve, moins on paie 1 à 19 pièces Prix actuel 13 500 F 20 à 29 pièces 12 000 F",
      "30 pièces Meilleur prix 10 000 F Fin le 4 déc. à 18 h Retrait du 5 au 11 déc. Acompte : 3 000 F CFA par pièce",
    ].join(" "),
  );
  await expect(main(page)).not.toContainText(/minimum/iu);
  await accessible(page);
  await shoot(page, "W01-plusieurs-pieces");
  const terms = await whole(page, "several_each");
  expect(terms).toContain(
    "Le prix de départ 13 500 F CFA par pièce. Le prix ne peut pas monter plus haut. Pour participer, tu paies 3 000 F CFA par pièce. Au retrait, tu paies le reste.",
  );
  expect(terms).toContain("Il te reste 10 500 F CFA par pièce à payer, ou moins si le prix est plus bas à la fin.");
  expect(terms).toContain("Si le plan s’arrête Il s’arrête si la boutique ou Mon Bro l’annule.");
  expect(terms).not.toMatch(/minimum/iu);
  await shoot(page, "W01-plusieurs-pieces-conditions");
  // The fees are paid once, whatever the pieces: they never read as one piece's.
  const fees = await whole(page, "several_fees");
  expect(fees).toContain("Acompte : 3 000 F CFA par pièce + 150 F CFA de frais");
  expect(fees).toContain("Le prix de départ 13 500 F CFA par pièce, frais à part.");
  expect(fees).toContain("Les frais, 150 F CFA, se paient une seule fois.");
  expect(fees).not.toContain("3 150");
  const full = await whole(page, "several_full");
  expect(full).toContain("À payer : 13 500 F CFA par pièce");
  expect(full).toContain(
    "Pour participer, tu paies le prix de départ, 13 500 F CFA par pièce. Si le prix est plus bas",
  );
  // Over, it says neither what nobody can take any more, nor a minimum it never had.
  await open(page, "several_nobody");
  const over = await shown(page);
  expect(over).toMatch(/garantie 3 mois Ce plan est terminé Aucun paiement confirmé à la fin\./u);
  expect(over).not.toMatch(/par personne|minimum/iu);
  await shoot(page, "W01-terminee-sans-acheteur");
});

test("« Partager » opens the phone's own sheet with the page's address, and isn't there without one", async ({
  page,
}) => {
  await open(page, "deposit");
  await expect(page.getByRole("button")).toHaveCount(0);
  await page.addInitScript(() => {
    const shared: unknown[] = [];
    Object.assign(window, { shared });
    navigator.share = (data) => {
      shared.push(data);
      return Promise.reject(new DOMException("closed", "AbortError"));
    };
  });
  for (const [id, name] of [
    ["deposit", "Partager pour payer moins"],
    ["lowest", "Partager"],
    ["suspended", "Partager"],
  ] as const) {
    await open(page, `${id}?utm_source=${PLANTED}`);
    await page.getByRole("button", { name, exact: true }).click();
    const shared = await page.evaluate(
      () => (window as unknown as { shared: { title: string; url: string }[] }).shared,
    );
    expect(shared).toEqual([
      { title: "Ventilateur sur pied 16 pouces", url: `http://localhost:3100/plan-offre/${id}` },
    ]);
  }
  await shoot(page, "W01-partager");
  await open(page, "successful");
  await expect(page.getByRole("button")).toHaveCount(0);
});

test("W01 / Introuvable and Indisponible: a draft, an unknown and a malformed address read alike; an answer that contradicts itself shows no price (T7, T28)", async ({
  page,
}) => {
  // The site's one missing page, byte for byte but for its nonce (T7).
  const missing = await served(await page.request.get("/plan-d-offre/inconnu"));
  expect(missing.status).toBe(404);
  expect(missing.body).toContain("Page introuvable");
  for (const id of ["inconnu", "a%2Fb", "%E9", "x".repeat(65), "slow_missing"]) {
    expect(await served(await page.request.get(`/plan-offre/${id}`)), id).toEqual(missing);
  }
  for (const id of ["refused", "no_maximum", "wrong_price"]) {
    expect((await page.goto(`/plan-offre/${id}`))?.status(), id).toBe(503);
    await expect(heading(page, 1, "Service indisponible"), id).toBeVisible();
    await expect(main(page)).not.toContainText("F CFA");
    await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `/plan-offre/${id}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  }
  await accessible(page);
  await shoot(page, "W01-indisponible");
  // The 503 is the page the site rendered, with the headers of any other: its own nonce, never kept (T16).
  const answers = await Promise.all(
    [1, 2].map(async () => {
      const response = await page.request.get("/plan-offre/refused");
      const nonce = /'nonce-([^']+)'/u.exec(response.headers()["content-security-policy"] ?? "")?.[1] ?? "(none)";
      expect(await response.text()).toContain(`nonce="${nonce}"`);
      return { ...(await served(response)), nonce };
    }),
  );
  const [first, second] = answers;
  expect(first?.nonce).not.toBe(second?.nonce);
  expect(first?.headers).toMatchObject({
    "cache-control": expect.stringContaining("no-store"),
    "referrer-policy": "no-referrer",
    "retry-after": "60",
    "x-content-type-options": "nosniff",
  });
  expect(first?.body).toContain("Service indisponible");
  expect((await page.request.head("/plan-offre/refused")).status()).toBe(503);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the page says all it said, without « Partager »", async ({ page }) => {
    await open(page, "deposit");
    await expect(heading(page, 1, "Ventilateur sur pied 16 pouces")).toBeVisible();
    await expect(ladder(page).getByRole("listitem")).toHaveCount(3);
    await conditions(page).click();
    await expect(page.getByText(/^Tu peux annuler jusqu’à la fin du plan/u)).toBeVisible();
    await expect(page.getByText(/^Pour participer, ouvre l’application Mon\sBro/u)).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
  });
});
