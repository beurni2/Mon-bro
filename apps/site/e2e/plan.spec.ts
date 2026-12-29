// W01 · a Plan d'offre's public page against a test double of the API (e2e/fake-api.ts; spec §10 to §13, §21;
// ux §21; handoff 8's B16 and B21; T7, T9, T10, T16, T28, T31, T36, T37, T44, T47): each state it can be in, as
// the contract's own examples give it, with the words the app says of the same plan. Nothing but its model
// reaches the HTML; nothing of the visitor reaches the API; it reads the same without JavaScript.
import { ApiError, OPERATIONS } from "@monbro/contracts";
import { expect, test, type Page } from "@playwright/test";
import Schema from "typebox/schema";

import { SENTINEL, STORAGE } from "./fixtures.ts";
import { accessible, served, shoot } from "./helpers.ts";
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
const ladder = (page: Page) => page.getByRole("list", { name: "Prix selon le nombre d’acheteurs" });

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

test("W01 / Campagne: what's sold, by whom, the price now and at most, until when; nothing else reaches the page, and nothing of the visitor the API", async ({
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
    /^Simulation — aucun argent réel\. Plan d’offre\s: plus il y a d’acheteurs, moins chacun paie\.$/u,
  );
  await expect(heading(page, 1, "Ventilateur sur pied 16 pouces")).toBeVisible();
  expect(await shown(page)).toBe(
    [
      "Simulation — aucun argent réel",
      "Pas de photo Ventilateur sur pied 16 pouces Neuf · garantie 6 mois Boutique A · Gounghin",
      "Prix collectif provisoire 13 500 F CFA 17/30 paiements confirmés Encore 3 pour atteindre 12 000 F CFA",
      "1 à 9 acheteurs 15 000 F CFA Maximum 10 à 19 13 500 F CFA Actuel 20 à 29 12 000 F CFA 30 10 000 F CFA Objectif",
      "Acompte 3 000 F CFA À payer au retrait, au maximum 12 000 F CFA",
      "Jusqu’au vendredi 4 décembre à 18 h Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés.",
      "Moins de 10 acheteurs à la fin : le plan s’arrête et l’argent revient à chacun.",
      "Tu peux annuler jusqu’à la fin du plan : ton argent te revient.",
      "Retrait du 5 décembre au 11 décembre à 18 h Rue du marché En face de la pharmacie",
      "Pour participer, ouvre l’application Mon Bro, puis « Bons plans ». Ce plan est dans la zone Gounghin.",
      "Actualisé le 3 décembre à 10 h",
    ].join(" "),
  );
  await expect(main(page).getByRole("link")).toHaveCount(1);
  expect((await main(page).getByRole("link").boundingBox())?.height).toBeGreaterThanOrEqual(48);
  // Heard in full (T4, ux §22): the amounts, the counts, the days with their year.
  for (const heard of [
    "Encore 3 pour atteindre 12000 francs CFA",
    "17 sur 30 paiements confirmés",
    /^Jusqu’au vendredi 4\sdécembre\s2026 à 18\sh$/u,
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
  await page.route(`${STORAGE}**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"/>',
    }),
  );
  await open(page, "full_payment");
  await expect(main(page)).toContainText(/Paiement intégral/u);
  expect(await shown(page)).toMatch(
    /Paiement intégral 14 000 F CFA Tu paies le maximum ; la différence avec le prix final te revient\./u,
  );
  await expect(main(page)).not.toContainText(/frais/iu);
  await expect(main(page)).not.toContainText("À payer au retrait");
  await accessible(page);
  await shoot(page, "W01-paiement-integral");

  await open(page, "fees");
  expect(await shown(page)).toMatch(
    /Paiement intégral 14 000 F CFA Frais 150 F CFA Total à payer en ligne 14 150 F CFA/u,
  );
  // What comes back never includes them once a place is confirmed (spec §13), said before anyone pays.
  await expect(page.getByText("Une fois ta place confirmée, les frais ne reviennent pas.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Sac de riz parfumé de 25 kg, vu de face" })).toHaveAttribute(
    "src",
    `${STORAGE}public/catalog/riz/160.webp`,
  );
  await expect(page.getByText(/^sac de 25\skg$/u)).toBeVisible();
  await expect(page.getByText("Photo exacte")).toBeVisible();
  await accessible(page);
  await shoot(page, "W01-frais");
  await open(page, "representative");
  await expect(page.getByText("Photo représentative")).toBeVisible();
});

test("W01 / Aucun acheteur: prices that start at the minimum (T31)", async ({ page }) => {
  await open(page, "from_minimum");
  expect(await shown(page)).toMatch(
    /Prix collectif provisoire 13 500 F CFA 0\/30 paiements confirmés Encore 20 pour atteindre 12 000 F CFA 10 à 19 acheteurs 13 500 F CFA Maximum 20 à 29 12 000 F CFA 30 10 000 F CFA Objectif /u,
  );
  await accessible(page);
});

test("W01 / Aucun acheteur, Dernier palier atteint, Pas encore ouvert: what the price is before, at its lowest, and before the opening", async ({
  page,
}) => {
  await open(page, "nobody");
  expect(await shown(page)).toMatch(
    /Prix collectif provisoire 15 000 F CFA 0\/30 paiements confirmés Encore 10 pour atteindre 13 500 F CFA 1 à 9 acheteurs 15 000 F CFA Maximum · Actuel /u,
  );
  await shoot(page, "W01-aucun-acheteur");

  await open(page, "lowest");
  expect(await shown(page)).toMatch(/Prix collectif provisoire 10 000 F CFA 30\/30 paiements confirmés/u);
  await expect(main(page)).not.toContainText("Encore");
  await expect(ladder(page).getByRole("listitem").last()).toContainText("Actuel");
  await expect(ladder(page)).not.toContainText("Objectif");
  await shoot(page, "W01-dernier-palier");

  await open(page, "scheduled");
  const text = await shown(page);
  expect(text).toMatch(/Ce plan ouvre le mercredi 2 décembre à 10 h\./u);
  expect(text).not.toMatch(/Prix collectif provisoire|paiements confirmés|Actuel|Pour participer/u);
  await accessible(page);
  await shoot(page, "W01-pas-encore-ouvert");
  // Stopped before it opens: said there too.
  await open(page, "scheduled_stopped");
  expect(await shown(page)).toMatch(
    /Ce plan ouvre le mercredi 2 décembre à 10 h\. Ce plan ne prend pas de nouveaux participants pour le moment\./u,
  );
  await expect(page.getByText("Une fois ton paiement fait, tu ne peux plus annuler.")).toBeVisible();
});

test("W01 / Complet pour le moment, Sans nouvelles places: nobody is invited, and why is never said (T10, T37, A14)", async ({
  page,
}) => {
  for (const [id, words, state] of [
    ["full_for_now", "Toutes les places sont prises pour le moment.", "W01-complet"],
    ["suspended", "Ce plan ne prend pas de nouveaux participants pour le moment.", "W01-sans-nouvelles-places"],
  ] as const) {
    await open(page, id);
    await expect(page.getByText(words)).toBeVisible();
    await expect(main(page)).not.toContainText("Pour participer");
    await expect(main(page)).not.toContainText("Encore");
    await accessible(page);
    await shoot(page, state);
  }
});

test("W01: until when a buyer can leave, one buyer from the next price, a used product, real money, a check after midnight", async ({
  page,
}) => {
  await open(page, "leave_earlier");
  expect(await shown(page)).toMatch(/Tu peux annuler jusqu’au lundi 7 décembre à 18 h : ton argent te revient\./u);
  await open(page, "real");
  // Nothing under the link speaks of a simulation when the money is real.
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", /^Plan d’offre\s: /u);
  const text = await shown(page);
  expect(text).toMatch(/D’occasion Boutique A/u);
  expect(text).toMatch(/Encore 1 pour atteindre 12 000 F CFA/u);
  expect(text).toMatch(/Il est trop tard pour annuler\. Si tu participes maintenant, tu ne pourras plus annuler\./u);
  expect(text).not.toMatch(/Simulation|garantie|Tu peux annuler/u);
  await open(page, "midnight");
  expect(await shown(page)).toMatch(/Le prix est fixé le 9 décembre vers 00:05, une fois/u);
  // Nobody can take part: too late to leave, and no invitation.
  await open(page, "stopped_late");
  await expect(page.getByText("Il est trop tard pour annuler.", { exact: true })).toBeVisible();
  await expect(main(page)).not.toContainText("Si tu participes");
});

test("W01 / Vérification des derniers paiements: the price stays provisional, nothing invites, and a check that lasts says so (T35, T37)", async ({
  page,
}) => {
  await open(page, "verifying");
  expect(await shown(page)).toMatch(
    /Vérification des derniers paiements Prix collectif provisoire 12 000 F CFA 28\/30 paiements confirmés Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés\. Moins de 10 acheteurs à la fin : le plan s’arrête et l’argent revient à chacun\./u,
  );
  await expect(main(page)).not.toContainText(/Prix final|Pour participer|Jusqu’au|annuler/u);
  await accessible(page);
  await shoot(page, "W01-verification");
  await open(page, "verifying_late");
  await expect(
    page.getByText("La vérification dure plus longtemps que prévu. Le prix n’est pas encore fixé."),
  ).toBeVisible();
  await shoot(page, "W01-verification-longue");
  // Below its minimum, the page still says what happens then.
  await open(page, "verifying_short");
  expect(await shown(page)).toMatch(/15 000 F CFA 7\/30 paiements confirmés .*Moins de 10 acheteurs à la fin/u);
});

test("W01 / Clôturée, Minimum non atteint, Annulée: the result, and nothing to pay (T16, T36)", async ({ page }) => {
  await open(page, "successful");
  expect(await shown(page)).toMatch(
    /Prix final 10 000 F CFA 30 acheteurs Prix fixé le 4 décembre à 18:06\. Retrait du 5 décembre au 11 décembre à 18 h Rue du marché/u,
  );
  await expect(ladder(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "W01-cloturee");

  await open(page, "unsuccessful");
  const missed = await shown(page);
  expect(missed).toMatch(/Minimum non atteint 7 acheteurs sur les 10 nécessaires L’argent versé revient à chacun\./u);
  expect(missed).not.toMatch(/F CFA|Retrait/u);
  await accessible(page);
  await shoot(page, "W01-minimum-non-atteint");

  await open(page, "cancelled");
  expect(await shown(page)).toMatch(/Ce plan a été annulé\. L’argent versé revient à chacun\./u);
  await shoot(page, "W01-annulee");
  await open(page, "cancelled_empty");
  const empty = await shown(page);
  expect(empty).toMatch(/Ce plan a été annulé\./u);
  expect(empty).not.toMatch(/argent versé|F CFA/u);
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
    await expect(ladder(page).getByRole("listitem")).toHaveCount(4);
    await expect(page.getByText(/^Pour participer, ouvre l’application Mon Bro/u)).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
  });
});
