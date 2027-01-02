// W04 · a Plan d'achat's public page against a test double of the API (e2e/fake-api.ts; docs/plans/stage-7-web.md; spec
// §9, §21; T7, T9, T12, T13, T16, T28, T29, T44, T73): each state it can be in, in the app's own words. Nothing but its
// model reaches the HTML; nothing of the visitor reaches the API; it reads the same without JavaScript.
import { ApiError, OPERATIONS } from "@monbro/contracts";
import { expect, test, type Page } from "@playwright/test";
import Schema from "typebox/schema";

import { BUYING_PLANS, UNSAID } from "./buying-plan-fixtures.ts";
import { STORAGE } from "./fixtures.ts";
import { accessible, narrowest, serveSquares, served, shoot } from "./helpers.ts";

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

const main = (page: Page) => page.getByRole("main");
const INVITATION =
  "Aucun paiement pour rejoindre ce plan. Ouvre l’application Mon Bro, puis « Bons plans » et « Plans d’achat ». Choisis l’une des zones de ce plan pour le voir.";

/** The page's text as a sighted visitor reads it: what is spoken for a screen reader left out. */
const shown = (page: Page) =>
  main(page).evaluate((node: HTMLElement) => {
    const spoken = [...node.querySelectorAll<HTMLElement>(".visually-hidden")];
    for (const one of spoken) one.style.display = "none";
    const text = node.innerText.replace(/\s+/gu, " ").trim();
    for (const one of spoken) one.style.display = "";
    return text;
  });

async function open(page: Page, id: string): Promise<string> {
  const response = await page.goto(`/plan-achat/${id}`);
  expect(response?.status(), id).toBe(200);
  return shown(page);
}

/** The offers on the page, each by its shop's name, in order. */
const shops = (page: Page) =>
  main(page)
    .locator("h3")
    .evaluateAll((all) => all.map((one) => one.textContent.replace(/ · .*/u, "")));

/** A browser that has a share sheet, which the visitor closes at once. */
const withShareSheet = (page: Page) =>
  page.addInitScript(() => {
    const shared: unknown[] = [];
    Object.assign(window, { shared });
    navigator.share = (data) => {
      shared.push(data);
      return Promise.reject(new DOMException("closed", "AbortError"));
    };
  });

test("every fixture is an answer the contract allows", () => {
  const schemaOf = (id: string) => {
    const operation = OPERATIONS.find((one) => one.id === id);
    if (operation === undefined || !("json" in operation.ok)) throw new Error(`${id} answers no JSON`);
    return Schema.Compile(operation.ok.json);
  };
  const [plan, offers, error] = [
    schemaOf("getBuyingPlan"),
    schemaOf("listBuyingPlanProposals"),
    Schema.Compile(ApiError),
  ];
  for (const [name, fixture] of Object.entries(BUYING_PLANS)) {
    for (const [answer, ok] of [
      [fixture.plan, plan],
      [fixture.offers, offers],
    ] as const) {
      const schema = answer.status === 200 ? ok : error;
      const wrong = JSON.stringify(schema.Errors(answer.body)).slice(0, 400);
      expect(schema.Check(answer.body), `${name}: ${wrong}`).toBe(true);
    }
  }
});

test("W04 / Plan: what people want, who started it, the price they hope for, where and until when, then what shops answered; nothing else reaches the page, and nothing of the visitor the API", async ({
  page,
}) => {
  const origins = new Set<string>();
  page.on("request", (request) => origins.add(new URL(request.url()).origin));
  await page.context().addCookies([{ name: "session", value: PLANTED, url: "http://localhost:3100" }]);
  await page.setExtraHTTPHeaders({
    authorization: `Bearer ${PLANTED}`,
    "x-forwarded-for": "203.0.113.7",
    "x-monbro-probe": "unavailable",
  });
  await resetSeen();
  const response = await page.goto("/plan-achat/open", { referer: `https://wa.me/${PLANTED}` });
  expect(response?.status()).toBe(200);
  expect(response?.headers()["cache-control"]).toContain("no-store");

  await expect(page).toHaveTitle("Smart TV 43 pouces · Plan d’achat lancé par Ben · Mon Bro");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  expect(await shown(page)).toBe(
    [
      "Pas de photo Smart TV 43 pouces Neuf · Wi-Fi Plan lancé par Ben",
      "Prix souhaité 110 000 F CFA 46 acheteurs intéressés Gounghin, Pissy, Patte d’Oie et Ouaga 2000",
      `Jusqu’au 31 décembre ${INVITATION}`,
      "3 propositions de boutiques Simulation — aucun argent réel",
      "Maison Awa · Gounghin Écranor 43EX1 · 43 pouces · Neuf Prix de départ : 120 000 F 110 000 F prix provisoire",
      "Peut encore baisser à 105 000 F 8 sur 15 pièces réservées Fin le 5 déc. à 18 h Voir l’offre",
      "Wend Électronique · Pissy Télésahel 43TS · 43 pouces · Neuf 118 000 F prix de départ",
      "Peut encore baisser à 112 000 F 5 sur 12 pièces réservées Fin le 6 déc. à 18 h Voir l’offre",
      "Boutique Issa · Ouaga 2000 Écranor 43EX1 · 43 pouces · Neuf Prix de départ : 115 000 F 105 000 F prix provisoire",
      "Peut encore baisser à 95 000 F 6 sur 20 pièces réservées Fin le 5 déc. à 18 h Voir l’offre",
      "Actualisé le 3 décembre à 10 h",
    ].join(" "),
  );
  // Heard in full (T4, ux §22), and what the pin says by eye.
  await expect(main(page).getByText(/^Zones de retrait\s:$/u)).toHaveCount(1);
  for (const heard of ["110000 francs CFA", /^Jusqu’au jeudi 31\sdécembre\s2026 à 09:20$/u]) {
    await expect(main(page).getByText(heard, typeof heard === "string" ? { exact: true } : {})).not.toHaveCount(0);
  }
  // Each offer opens its own page, where its price is whole.
  await expect(page.getByRole("link", { name: "Maison Awa · Gounghin" })).toHaveAttribute(
    "href",
    "/plan-offre/pl_televiseur_maison_awa",
  );
  await expect(main(page).getByRole("link")).toHaveCount(3);

  // Only the model's fields reach the page, its data included (T9, T12, T13), and it calls nobody else (T16).
  const html = await (await page.request.get("/plan-achat/open")).text();
  for (const unsaid of UNSAID) {
    expect(html).not.toContain(unsaid);
    expect(await page.content()).not.toContain(unsaid);
  }
  expect([...origins]).toEqual(["http://localhost:3100"]);
  // The API hears the plan's id and nothing of the visitor; opening the page writes nothing (T16).
  const seen = await seenByApi();
  expect(new Set(seen.map(({ path }) => path))).toEqual(
    new Set(["/v1/buying-plans/open", "/v1/buying-plans/open/proposals?limit=100"]),
  );
  for (const { method, headers, values } of seen) {
    expect(method).toBe("GET");
    expect(values).not.toContain(PLANTED);
    expect(values).not.toContain("203.0.113.7");
    for (const name of ["cookie", "authorization", "referer", "x-forwarded-for", "x-monbro-probe"]) {
      expect(headers).not.toContain(name);
    }
  }
  await accessible(page);
  await shoot(page, "W04-plan");
  expect(await narrowest(page)).toBe(320);
});

test("W04: the price people hope for is never a shop's price, nor people pieces (T28, T29)", async ({ page }) => {
  for (const id of ["open", "no_offer_yet", "closed", "mixed_offers"]) {
    await open(page, id);
    const panel = main(page).locator("section").filter({ hasText: "Prix souhaité" });
    await expect(panel, id).toHaveCount(1);
    await expect(panel, id).toHaveText(/^Prix souhaité[\d\s]+F\sCFA/u);
    await expect(page.locator(".price-panel"), id).toHaveCount(0);
    // No sentence, and no line, holds both counts.
    const both = await main(page)
      .locator("p, li, h2, h3")
      .evaluateAll((all) =>
        all.map((one) => one.textContent).filter((text) => /intéressé/u.test(text) && /pièces?/u.test(text)),
      );
    expect(both, id).toEqual([]);
  }
});

test("W04 / Une personne, Aucune proposition, Neuf ou d'occasion: what there is on the first day", async ({ page }) => {
  expect(await open(page, "one_person")).toBe(
    `Pas de photo Smart TV 43 pouces Neuf · Wi-Fi Plan lancé par Ben Prix souhaité 110 000 F CFA 1 acheteur intéressé Gounghin Jusqu’au 31 décembre ${INVITATION} Aucune proposition de boutique pour le moment Actualisé le 3 décembre à 10 h`,
  );
  await accessible(page);
  await shoot(page, "W04-une-personne");
  const either = await open(page, "no_offer_yet");
  expect(either).toMatch(/ Neuf ou d’occasion .*Plan lancé par Debby /u);
  expect(either).toContain("Aucune proposition de boutique pour le moment");
  expect(either).not.toContain("Simulation");
  await shoot(page, "W04-neuf-ou-occasion");
  expect(await open(page, "one_offer")).toContain("1 proposition de boutique Simulation");
});

test("W04: a pack its title doesn't state, and each kind of detail in words (T4, T64)", async ({ page }) => {
  expect(await open(page, "pack")).toMatch(
    /Riz parfumé Marque du Marché sac de 25 kg D’occasion · long · Brisé : Non · Brisures au plus 5 % Plan lancé par Ben/u,
  );
});

test("W04 / Beaucoup de propositions: in the order shops answered, three at once, the others in place (T73)", async ({
  page,
}) => {
  await open(page, "many_offers");
  const all = ["Maison Awa", "Wend Électronique", "Boutique Issa", "Faso Électro", "Chez Salif"];
  expect(await shops(page)).toEqual(all);
  await expect(page.getByRole("link", { name: /^Faso Électro/u })).toBeHidden();
  await shoot(page, "W04-beaucoup-de-propositions");
  await page.getByText("Voir les autres propositions").click();
  await expect(page.getByRole("link", { name: /^Faso Électro/u })).toBeVisible();
  await expect(main(page)).not.toContainText("Seules");
  await accessible(page);
  await shoot(page, "W04-toutes-les-propositions");

  const more = await open(page, "more_offers");
  expect(more).toContain("104 propositions de boutiques");
  await page.getByText("Voir les autres propositions").click();
  await expect(page.getByText("Seules les premières propositions sont ici.")).toBeVisible();
});

test("W04: fewer offers than there are say so, even where they all show at once", async ({ page }) => {
  const few = await open(page, "more_few");
  expect(few).toMatch(
    /5 propositions de boutiques .*Wend Électronique .*Seules les premières propositions sont ici\./u,
  );
});

test("W04: the highest price the contract takes stays whole in its panel, on the smallest phone at 200 % (T48, T51)", async ({
  page,
}) => {
  expect(await open(page, "highest_price")).toContain("Prix souhaité 1 000 000 000 F CFA");
  expect(await narrowest(page)).toBe(320);
  for (const scale of ["100%", "200%"]) {
    const [words, panel] = await page.evaluate((size) => {
      document.documentElement.style.fontSize = size;
      const box = document.querySelector(".wanted-panel");
      const text = document.createRange();
      text.selectNodeContents(box?.querySelector(".price-now > span") ?? document.body);
      return [text.getBoundingClientRect().right, (box?.getBoundingClientRect().right ?? 0) - 16];
    }, scale);
    expect(words, scale).toBeLessThanOrEqual(panel);
  }
});

test("W04: on its last day, the page says the hour the plan ends (T4)", async ({ page }) => {
  expect(await open(page, "last_day")).toContain("Jusqu’au 31 décembre à 09:20 Aucun paiement");
});

test("W04: an offer's own state is said on it, and a simulation beside it alone once another takes real money (T37, T44)", async ({
  page,
}) => {
  const mixed = await open(page, "mixed_offers");
  expect(mixed).toMatch(/15 sur 15 pièces réservées Toutes les places sont prises pour le moment/u);
  expect(mixed).toMatch(/Cette offre ne prend pas de nouveaux acheteurs pour le moment/u);
  expect(mixed).toMatch(/Ouvre le 4 déc\. à 8 h Voir l’offre/u);
  const money = await open(page, "mixed_money");
  expect(money.match(/Simulation — aucun argent réel/gu)).toHaveLength(2);
  expect(money).toMatch(/3 propositions de boutiques Maison Awa/u);
});

test("W04 / Beaucoup de zones: three by name and how many others, which open without leaving the page (ADR-113)", async ({
  page,
}) => {
  await open(page, "many_zones");
  const zones = page.getByText("Gounghin, Pissy, Patte d’Oie et 12 autres zones");
  await expect(zones).toBeVisible();
  await expect(page.getByText(/Ouaga 2000, Tampouy, .*, Kamsonghin$/u)).toBeHidden();
  expect((await zones.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await shoot(page, "W04-beaucoup-de-zones");
  await zones.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Ouaga 2000, Tampouy, .*, Kamsonghin$/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "W04-toutes-les-zones");
});

test("W04: the product's photographs, as on a Plan d'offre's page (ADR-084; T71)", async ({ page }) => {
  await serveSquares(page);
  await open(page, "photo");
  await expect(main(page).getByRole("img")).toHaveAttribute("src", `${STORAGE}public/catalog/face/640.webp`);
  await expect(main(page)).not.toContainText("Pas de photo");
  await accessible(page);
  await shoot(page, "W04-photo");
  await open(page, "photos");
  const photos = page.getByRole("list", { name: "Photos du produit" });
  await expect(photos.getByRole("img")).toHaveCount(3);
  await expect(photos.getByRole("listitem").last()).toContainText("Photo représentative");
});

test("W04 / Impossible à rejoindre pour le moment: nobody is invited, and why is never said (T10)", async ({
  page,
}) => {
  const text = await open(page, "takes_nobody");
  expect(text).toMatch(/Jusqu’au [^.]+ On ne peut pas rejoindre ce plan pour le moment\. Aucune proposition/u);
  expect(text).not.toMatch(/[Oo]uvre l’application|Aucun paiement|zone/u);
  await accessible(page);
  await shoot(page, "W04-impossible-a-rejoindre");
});

test("W04 / Clôturé: said first, nobody invited, no date, and what shops still sell counted true (T16)", async ({
  page,
}) => {
  for (const [id, still, state] of [
    ["closed", "Les offres des boutiques restent ouvertes.", "W04-cloture"],
    ["closed_some", "Une offre de boutique reste ouverte.", "W04-cloture-une-offre"],
    ["closed_full", null, "W04-cloture-offres-completes"],
    ["closed_none", null, "W04-cloture-sans-offre"],
  ] as const) {
    const text = await open(page, id);
    expect(text, id).toMatch(/^Plan fermé On ne peut plus le rejoindre\. Pas de photo Smart TV 43 pouces /u);
    expect(text, id).not.toMatch(/[Oo]uvre l’application|Aucun paiement|Jusqu’au|pour le rejoindre/u);
    if (still === null) expect(text, id).not.toMatch(/reste(?:nt)? ouverte/u);
    else expect(text, id).toContain(`boutiques ${still} Simulation`);
    await expect(page.getByRole("heading", { level: 2, name: "Plan fermé" }), id).toBeVisible();
    await accessible(page);
    await shoot(page, state);
  }
  // No shop can answer it any more: nothing speaks of an answer to come.
  expect(await open(page, "closed_none")).not.toContain("proposition");
});

test("W04 / Sans nom: once the server no longer gives a first name, nobody is named (T12)", async ({ page }) => {
  const text = await open(page, "ended_long_ago");
  expect(text).toContain("Plan lancé par un acheteur");
  await expect(page).toHaveTitle(/ · Plan d’achat lancé par un acheteur · Mon Bro$/u);
  expect(await page.content()).not.toMatch(/\bBen\b/u);
  await shoot(page, "W04-sans-nom");
});

test("W04 / Partager: the phone's own sheet with the page's address, while there's something to share (T16)", async ({
  page,
}) => {
  await open(page, "open");
  await expect(page.getByRole("button")).toHaveCount(0);
  await withShareSheet(page);
  await resetSeen();
  for (const id of ["open", "one_person", "closed", "closed_some"]) {
    await page.goto(`/plan-achat/${id}?utm_source=${PLANTED}`);
    const share = page.getByRole("button", { name: "Partager", exact: true });
    expect((await share.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    await share.click();
    expect(await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared), id).toEqual([
      {
        title: "Smart TV 43 pouces · Plan d’achat lancé par Ben",
        url: `http://localhost:3100/plan-achat/${id}`,
      },
    ]);
  }
  expect((await seenByApi()).filter(({ method }) => method !== "GET")).toEqual([]);
  await open(page, "open");
  await accessible(page);
  await shoot(page, "W04-partager");
  for (const id of ["takes_nobody", "closed_full", "closed_none"]) {
    await open(page, id);
    await expect(page.getByRole("button"), id).toHaveCount(0);
  }
});

test("W04 / Propositions indisponibles: the plan is still there, and nobody says there's no offer", async ({
  page,
}) => {
  for (const id of ["offers_refused", "offers_missing", "offers_wrong"]) {
    const text = await open(page, id);
    expect(text, id).toContain("46 acheteurs intéressés");
    expect(text, id).toContain("3 propositions de boutiques Propositions indisponibles Réessaie plus tard.");
    await expect(main(page).getByRole("link"), id).toHaveCount(0);
  }
  await accessible(page);
  await shoot(page, "W04-propositions-indisponibles");
});

test("W04 / Introuvable and Indisponible: an unknown, a removed and a malformed address read alike; an answer that contradicts itself is not half shown (T7)", async ({
  page,
}) => {
  const missing = await served(await page.request.get("/plan-d-achat/inconnu"));
  expect(missing.status).toBe(404);
  expect(missing.body).toContain("Page introuvable");
  for (const id of ["inconnu", "removed", "a%2Fb", "%E9", "x".repeat(65), "slow_missing"]) {
    expect(await served(await page.request.get(`/plan-achat/${id}`)), id).toEqual(missing);
  }
  for (const id of ["refused", "closed_open", "said_removed"]) {
    expect((await page.goto(`/plan-achat/${id}`))?.status(), id).toBe(503);
    await expect(page.getByRole("heading", { level: 1, name: "Service indisponible" }), id).toBeVisible();
    await expect(main(page)).not.toContainText("Smart TV");
    await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `/plan-achat/${id}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  }
  await accessible(page);
  await shoot(page, "W04-indisponible");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("W04: the page says all it said, without « Partager », and its lists open", async ({ page }) => {
    const text = await open(page, "many_zones");
    expect(text).toContain(INVITATION);
    expect(text).toContain("3 propositions de boutiques");
    await page.getByText("et 12 autres zones").click();
    await expect(page.getByText(/^Ouaga 2000, Tampouy/u)).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
  });
});
