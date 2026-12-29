// S02 / Prix du Jour against the contract's mock (cat §9.1, §9.3; studio §14.1; T1, T54, T65, T72): the
// fact and the action on a product's page; following it with a reason, on the version read, under a
// key; what its record lacks to be compared; stopping, previewed in counts beside its actions; a reason
// missing; a preview out of date, or whose time ran out in the page; a send that got no answer, sent
// again with the same key; a product changed or decided meanwhile; the list filtered on the followed
// ones; and the refused and missing states. Each test shows what Studio's server sent the API.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  confirmedBy,
  fact,
  mock,
  notTaken,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  studioSession,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const ENTRY = "/catalogue/produits/var_telesahel_43ts";
const DAILY = `${ENTRY}/prix-du-jour`;
const FOLLOWS = "/v1/studio/catalog-entries/var_telesahel_43ts/daily-follows";
const PREVIEWS = "/v1/studio/daily-pack-stop-previews";
const STOPS = "/v1/studio/daily-pack-stops";
const WHY = "Vendu dans plusieurs boutiques de Ouagadougou.";
const WHY_STOP = "Modèle remplacé par le fabricant.";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif" });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const TO_FOLLOW = { getStudioCatalogEntry: "example=web-entry-telesahel-not-followed" } as const;
const FOLLOWED = {
  getStudioCatalogEntry: "example=web-entry-telesahel-followed",
  previewDailyPackStop: "example=web-daily-stop",
} as const;

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

async function open(page: Page, context: BrowserContext, choices: Readonly<Record<string, string>>) {
  await signIn(context, choices);
  await page.goto(DAILY);
}

test("a product is followed from its page, with a reason, on the version read, under a key (cat §9.3, T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { ...TO_FOLLOW, followDailyPack: "example=web-daily-followed" });
  await page.goto(ENTRY);
  const followed = fact(page, "Le Prix du Jour");
  await expect(followed).toHaveText("Non suivi. Il le sera dès qu’une boutique en donnera le prix.");
  await expect(followed).toBeVisible();
  await shoot(page, "S02-prix-du-jour");
  await actions(page).getByRole("link", { name: "Suivre dans Le Prix du Jour" }).click();
  await expect(title(page)).toHaveText("Suivre dans Le Prix du Jour");
  await expect(page).toHaveURL(DAILY);
  await expect(page.locator(".page-head")).toHaveText("Suivre dans Le Prix du JourTélésahel 43TS · 43 pouces");
  // Exactly what is compared, and what starts.
  const compared = region(page, "Le produit comparé");
  await expect(compared.locator("dt")).toHaveText(["Marque", "Référence fabricant", "Écran", "Conditionnement"]);
  await expect(compared.locator("dd")).toHaveText(["Télésahel", "43TS", "43 pouces", "À l’unité"]);
  await expect(region(page, "Ce qui commence").getByRole("listitem")).toHaveText([
    "Les acheteurs peuvent demander son prix aux boutiques qui le vendent neuf, même si aucune ne l’a encore donné.",
    "Les acheteurs comparent les prix confirmés depuis moins de 24 heures dans leurs zones.",
  ]);
  await expect(actions(page).getByRole("link", { name: "Annuler" })).toHaveAttribute("href", ENTRY);
  await reason(page).fill(WHY);
  await confirmedBy(page, button(page, "Suivre ce produit"), "Ben · Administration · prise d’effet à la confirmation");
  await accessible(page);
  await shoot(page, "S02-prix-du-jour-suivre");

  await reason(page).fill(`  ${WHY} `);
  await button(page, "Suivre ce produit").click();
  await expect(title(page)).toHaveText("Produit suivi");
  await expect(title(page)).toBeFocused();
  await expect(
    page.getByText("Les acheteurs peuvent demander son prix, et les boutiques qui le vendent neuf peuvent le donner."),
  ).toBeVisible();
  await expect(fact(page, "Enregistré")).toHaveText(/^2\s+décembre à 08:40$/u);
  await expect(fact(page, "Par")).toHaveText("Ben");
  await expect(fact(page, "Motif")).toHaveText(WHY);
  await expect(page.getByRole("link", { name: "Revenir au produit" })).toHaveAttribute("href", ENTRY);
  await accessible(page);
  await shoot(page, "S02-prix-du-jour-enregistre");
  const [request, ...more] = await sent(FOLLOWS);
  expect(more).toEqual([]);
  expect(request?.body).toEqual({ reason: WHY });
  expect(request?.ifMatch).toBe('"2"');
  expect(request?.idempotencyKey).toMatch(UUID);
  // Nothing is previewed to follow: the product's own page says what it lacks.
  expect(await sent(PREVIEWS)).toEqual([]);
});

test("a record that isn’t exact enough names what it lacks, and can’t be followed (cat §9.1)", async ({
  page,
  context,
}) => {
  await open(page, context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-incomplete",
    listStudioCategories: "example=web-categories",
  });
  await expect(title(page)).toHaveText("Suivre dans Le Prix du Jour");
  // Each attribute by its category's name for it; one the category doesn't name, by its key.
  await expect(region(page, "Ce qui manque à sa fiche").getByRole("listitem")).toHaveText([
    "Taille d’écran",
    "garantie",
    "La référence fabricant, ou la contenance (poids ou volume)",
    "L’état neuf, parmi les états autorisés",
  ]);
  // What a published version fixes can't be added to it: another product states it.
  await expect(region(page, "Ce qui manque à sa fiche")).toContainText(
    "Une fiche publiée garde sa marque, sa référence et sa contenance. Créez un autre produit qui les indique, puis suivez-le.",
  );
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await expect(reason(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir au produit" })).toHaveAttribute("href", ENTRY);
  await accessible(page);
  await shoot(page, "S02-prix-du-jour-incomplet");
  // What its record can still gain is added there.
  await open(page, context, {
    getStudioCatalogEntry: "example=web-entry-telesahel-to-complete",
    listStudioCategories: "example=web-categories",
  });
  await expect(region(page, "Ce qui manque à sa fiche")).toContainText(
    /L’état neuf, parmi les états autorisés\s*Complétez sa fiche et publiez-la, puis suivez le produit\.$/u,
  );
});

test("a family or an archived product is never compared, and one the API says nothing of yet shows no follow (cat §2.2)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entries-by-id" });
  await page.goto("/catalogue/produits/prd_smart_tv_43/prix-du-jour");
  await expect(page.getByText("Seul un produit exact publié se compare dans Le Prix du Jour.")).toBeVisible();
  await expect(reason(page)).toHaveCount(0);
  // Its record isn't what's missing: nothing to complete.
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-archived-unfollowed" });
  await page.goto(DAILY);
  await expect(page.getByText("Seul un produit exact publié se compare dans Le Prix du Jour.")).toBeVisible();
  await expect(page.getByText("Sa fiche doit indiquer")).toHaveCount(0);
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  for (const [path, example] of [
    ["/catalogue/produits/prd_smart_tv_43", "web-entries-by-id"],
    [ENTRY, "web-entry-telesahel-archived-unfollowed"],
    [ENTRY, "web-entry-telesahel"],
  ] as const) {
    await mock(context, { getStudioCatalogEntry: `example=${example}` });
    await page.goto(path);
    await expect(actions(page)).toBeVisible();
    await expect(actions(page).getByRole("link", { name: /Prix du Jour/u })).toHaveCount(0);
    await expect(page.getByText("Le Prix du Jour", { exact: true })).toHaveCount(0);
  }
});

test("a followed product is stopped with its preview’s id, a reason and a key: what ends is counted, what stays is said (T8, T72)", async ({
  page,
  context,
}) => {
  await signIn(context, { ...FOLLOWED, stopDailyPack: "example=web-daily-stopped" });
  await page.goto(ENTRY);
  const followed = fact(page, "Le Prix du Jour");
  await expect(followed).toHaveText(/^Suivi par Studio depuis le 1er\s+décembre à 10:45$/u);
  await expect(followed).toBeVisible();
  await shoot(page, "S02-prix-du-jour-suivi", ["1280", "390"]);
  await actions(page).getByRole("link", { name: "Arrêter le suivi du Prix du Jour" }).click();
  await expect(title(page)).toHaveText("Arrêter le suivi du Prix du Jour");
  expect((await sent(PREVIEWS)).map((r) => r.body)).toEqual([{ variant_id: "var_telesahel_43ts" }]);
  const touches = region(page, "Ce que l’arrêt touche");
  await expect(touches.locator("dt")).toHaveText([
    "Boutiques qui le vendent neuf",
    "Prix confirmés en cours",
    "Demandes de prix ouvertes",
    "Alertes de prix actives",
  ]);
  await expect(touches.locator("dd")).toHaveText(["2", "2", "1", "3"]);
  await expect(region(page, "Ce qui s’arrête").getByRole("listitem")).toHaveText([
    "Ses prix quittent aussitôt Le Prix du Jour. Les boutiques ne peuvent plus en donner, jusqu’à ce que Studio le suive à nouveau.",
    "Les demandes de prix ouvertes se terminent.",
    "Les alertes de prix ne préviennent plus.",
  ]);
  await expect(region(page, "Ce qui reste")).toContainText(
    "Sa fiche, les produits des boutiques et les réservations déjà faites.",
  );
  await expect(actions(page).getByText(/^Aperçu valable encore 9\s+min/u)).toBeVisible();
  await reason(page).fill(WHY_STOP);
  await confirmedBy(page, button(page, "Arrêter le suivi"), "Ben · Administration · prise d’effet à la confirmation");
  await accessible(page);
  await shoot(page, "S02-prix-du-jour-arreter");
  await button(page, "Arrêter le suivi").click();
  await expect(title(page)).toHaveText("Suivi arrêté");
  await expect(page.getByText("Le produit n’est plus comparé dans Le Prix du Jour.")).toBeVisible();
  await expect(fact(page, "Motif")).toHaveText(WHY_STOP);
  await accessible(page);
  await shoot(page, "S02-prix-du-jour-arrete", ["1280", "390"]);
  const [request, ...more] = await sent(STOPS);
  expect(more).toEqual([]);
  expect(request?.body).toEqual({ preview_id: "prv_daily_stop_telesahel_43ts", reason: WHY_STOP });
  expect(request?.idempotencyKey).toMatch(UUID);
});

test("a shop’s first price follows a product too, and one that Studio stopped comes back from Studio alone (ADR-090)", async ({
  page,
  context,
}) => {
  await signIn(context, { ...FOLLOWED, getStudioCatalogEntry: "example=web-entry-telesahel-followed-by-shop" });
  await page.goto(ENTRY);
  const followed = fact(page, "Le Prix du Jour");
  await expect(followed).toHaveText(/^Suivi depuis le 1er\s+décembre à 10:45, avec le premier prix d’une boutique$/u);
  await shoot(page, "S02-prix-du-jour-suivi-boutique", ["1280", "390"]);
  await expect(actions(page).getByRole("link", { name: "Arrêter le suivi du Prix du Jour" })).toBeVisible();

  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-stopped" });
  await page.goto(ENTRY);
  await expect(followed).toHaveText(
    /^Suivi arrêté par Studio le 1er\s+décembre à 10:45\. Les boutiques ne peuvent plus en donner le prix\.$/u,
  );
  await accessible(page);
  await shoot(page, "S02-prix-du-jour-arrete-fiche");
  await actions(page).getByRole("link", { name: "Suivre dans Le Prix du Jour" }).click();
  await expect(region(page, "Ce qui commence").getByRole("listitem")).toHaveText([
    "Les boutiques qui le vendent neuf peuvent de nouveau donner leur prix.",
    "Les acheteurs comparent les prix confirmés depuis moins de 24 heures dans leurs zones.",
  ]);
  await expect(button(page, "Suivre ce produit")).toBeVisible();
  // One whose record lacks something isn't followed by a shop's price either: only that it isn't.
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-to-complete" });
  await page.goto(ENTRY);
  await expect(followed).toHaveText("Non suivi");
  await mock(context, { getStudioCatalogEntry: "example=web-entry-telesahel-stopped-incomplete" });
  await page.goto(ENTRY);
  await expect(followed).toHaveText(/^Suivi arrêté par Studio le /u);
});

test("a followed product goes by its published name, whatever a draft calls it (T64)", async ({ page, context }) => {
  await open(page, context, { ...FOLLOWED, getStudioCatalogEntry: "example=web-entry-telesahel-followed-renamed" });
  await expect(title(page)).toHaveText("Arrêter le suivi du Prix du Jour");
  await expect(page.locator(".page-head")).toHaveText("Arrêter le suivi du Prix du JourTélésahel 43TS · 43 pouces");
  await page.goto(ENTRY);
  await expect(fact(page, "Le Prix du Jour")).toHaveText(/^Suivi depuis le 1er\s+décembre à 10:45$/u);
});

test("a count the API doesn’t give yet is left out, never shown as zero", async ({ page, context }) => {
  await open(page, context, { ...FOLLOWED, previewDailyPackStop: "example=web-daily-stop-registrations" });
  await expect(region(page, "Ce que l’arrêt touche").locator("dt")).toHaveText(["Boutiques qui le vendent neuf"]);
  await expect(region(page, "Ce qui s’arrête").getByRole("listitem")).toHaveCount(1);
});

test("nothing is sent without a reason, and the field says so", async ({ page, context }) => {
  for (const [choices, name] of [
    [TO_FOLLOW, "Suivre ce produit"],
    [FOLLOWED, "Arrêter le suivi"],
  ] as const) {
    await open(page, context, choices);
    await button(page, name).click();
    await expect(reason(page)).toBeFocused();
    await expect(reason(page)).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
    // Sent empty again, the field takes the focus again.
    await button(page, name).focus();
    await button(page, name).click();
    await expect(reason(page)).toBeFocused();
    expect([...(await sent(FOLLOWS)), ...(await sent(STOPS))]).toEqual([]);
  }
});

test("a send that got no answer may have been recorded: its retry sends the same key, and an edited reason keeps the doubt (T54)", async ({
  page,
  context,
}) => {
  for (const [choices, operation, path, name, unknown] of [
    [TO_FOLLOW, "followDailyPack", FOLLOWS, "Suivre ce produit", "le produit est peut-être déjà suivi"],
    [FOLLOWED, "stopDailyPack", STOPS, "Arrêter le suivi", "le suivi est peut-être arrêté"],
  ] as const) {
    await open(page, context, { ...choices, [operation]: "code=502" });
    await reason(page).fill(WHY);
    await button(page, name).click();
    const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
    await expect(problem).toContainText(unknown);
    await expect(problem.getByRole("heading")).toBeFocused();
    await expect(reason(page)).toHaveValue(WHY);
    if (operation === "followDailyPack") await shoot(page, "S02-prix-du-jour-sans-reponse", ["1280", "390"]);
    await button(page, name).click();
    await expect.poll(async () => (await sent(path)).length).toBe(2);
    // The reason edited, a new key: a refusal of it says nothing of the first send.
    await mock(context, { ...choices, [operation]: "code=422, example=INVALID_REQUEST" });
    await reason(page).fill("Autre motif.");
    await button(page, name).click();
    await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
    const keys = (await sent(path)).map((r) => r.idempotencyKey);
    expect(keys[0]).toMatch(UUID);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    // The product to follow no longer there, for another edited reason: the same.
    if (operation !== "followDailyPack") continue;
    await mock(context, { ...choices, [operation]: "code=404" });
    await reason(page).fill("Encore un motif.");
    await button(page, name).click();
    await expect.poll(async () => (await sent(path)).length).toBe(4);
    await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  }
});

test("a product changed since it was read, or decided by a colleague, says so and sends nothing more", async ({
  page,
  context,
}) => {
  await open(page, context, { ...TO_FOLLOW, followDailyPack: "code=409, example=VERSION_CONFLICT" });
  await reason(page).fill(WHY);
  await button(page, "Suivre ce produit").click();
  await expect(title(page)).toHaveText("Suivi impossible");
  await expect(title(page)).toBeFocused();
  await expect(
    page.getByText("La fiche a changé depuis sa lecture, ou un collègue suit déjà le produit. Relisez-la."),
  ).toBeVisible();
  await expect(fact(page, "Motif gardé")).toHaveText(WHY);
  await expect(page.getByRole("link", { name: "Relire la fiche" })).toHaveAttribute("href", ENTRY);
  await accessible(page);
  await shoot(page, "S02-prix-du-jour-change");

  await open(page, context, { ...TO_FOLLOW, followDailyPack: "code=409, example=STATE_CONFLICT" });
  await reason(page).fill(WHY);
  await button(page, "Suivre ce produit").click();
  await expect(page.getByText("Le produit est déjà suivi, ou sa fiche ne permet plus de le comparer.")).toBeVisible();

  // Stopped by a colleague since the page was read: the page's own preview says it.
  await open(page, context, { ...FOLLOWED, previewDailyPackStop: "code=409, example=STATE_CONFLICT" });
  await expect(title(page)).toHaveText("Suivi arrêté");
  await expect(page.getByText("Le suivi est déjà arrêté.")).toBeVisible();
  await expect(button(page, "Arrêter le suivi")).toHaveCount(0);
});

test("a preview the API no longer takes, or whose time ran out, is out of date: nothing stopped, the reason kept (T1)", async ({
  page,
  context,
}) => {
  await open(page, context, { ...FOLLOWED, stopDailyPack: "code=409, example=PREVIEW_STALE" });
  await reason(page).fill(WHY_STOP);
  await button(page, "Arrêter le suivi").click();
  await expect(title(page)).toHaveText("Aperçu périmé");
  // True whichever it was: its time ran out, the shops changed, or a colleague stopped it first (T48).
  await expect(actions(page)).toContainText("ou le suivi est déjà arrêté");
  await expect(actions(page)).toContainText("Aucun arrêt n’a été enregistré depuis cette page.");
  await expect(actions(page)).toContainText(/Dernier aperçu · 2\s+décembre à 08:40/u);
  await expect(actions(page).getByRole("button")).toHaveText(["Prévisualiser à nouveau"]);
  await expect(reason(page)).toHaveValue(WHY_STOP);
  await accessible(page);
  await shoot(page, "S02-prix-du-jour-perime", ["1280", "390"]);
  await button(page, "Prévisualiser à nouveau").click();
  await expect(title(page)).toHaveText("Arrêter le suivi du Prix du Jour");
  await expect(reason(page)).toHaveValue(WHY_STOP);
  expect(await sent(PREVIEWS)).toHaveLength(2);

  await open(page, context, { ...FOLLOWED, previewDailyPackStop: "example=web-daily-stop-soon" });
  await expect(page.getByText(/^Aperçu valable encore [123]\s+s$/u)).toBeVisible();
  await reason(page).fill(WHY_STOP);
  await expect(title(page)).toHaveText("Aperçu périmé", { timeout: 6000 });
  await expect(title(page)).toBeFocused();
  await expect(reason(page)).toHaveValue(WHY_STOP);
  expect(await sent(STOPS)).toEqual([]);
});

test("the list shows the followed products alone, and says when there is none", async ({ page, context }) => {
  await signIn(context, { listStudioCatalog: "example=web-tv43-variants" });
  await page.goto("/catalogue/produits");
  await page.getByRole("combobox", { name: "Le Prix du Jour" }).selectOption("Suivis");
  await expect(page).toHaveURL(/\/catalogue\/produits\?.*prix=suivis/u);
  expect(
    new URLSearchParams((await sent("/v1/studio/catalog-entries")).at(-1)?.path.split("?")[1]).get("followed"),
  ).toBe("true");
  // A product opened from there leads back to the same list.
  await expect(page.getByRole("link", { name: /^Ouvrir/u }).first()).toHaveAttribute("href", /prix=suivis/u);
  await accessible(page);
  await shoot(page, "S02-produits-suivis");
  await mock(context, { listStudioCatalog: "example=nothing" });
  await page.goto("/catalogue/produits?prix=suivis");
  await expect(page.getByRole("heading", { name: "Aucun produit suivi" })).toBeVisible();
  await expect(
    page.getByText(
      "Un produit exact à la fiche complète est suivi dès qu’une boutique en donne le prix, sauf si Studio en a arrêté le suivi. Vous pouvez aussi l’ouvrir pour le suivre vous-même.",
    ),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-produits-suivis-aucun", ["1280", "390"]);
  // The next page keeps the choice.
  await mock(context, { listStudioCatalog: "example=web-tv-search-more" });
  await page.goto("/catalogue/produits?prix=suivis");
  await page.getByRole("link", { name: "Page suivante" }).click();
  const last = async () => {
    const query = new URLSearchParams((await sent("/v1/studio/catalog-entries")).at(-1)?.path.split("?")[1]);
    return [query.get("followed"), query.get("cursor")];
  };
  await expect.poll(last).toEqual(["true", "page-2"]);
  await expect(page).toHaveURL(/prix=suivis/u);
  await mock(context, { listStudioCatalog: "example=nothing" });
  // None left by the other choices is another thing.
  await page.goto("/catalogue/produits?prix=suivis&statut=draft");
  await expect(page.getByRole("heading", { name: "Aucun produit suivi" })).toHaveCount(0);
});

test("support is refused, and the product’s page offers the follow only to an administrator; a missing product is missing", async ({
  page,
  context,
}) => {
  await open(page, context, { ...FOLLOWED, getStudioOverview: "example=web-support" });
  await expect(title(page)).toHaveText("Accès refusé");
  expect(await sent(PREVIEWS)).toEqual([]);
  await page.goto(ENTRY);
  await expect(title(page)).toBeVisible();
  await expect(page.getByRole("link", { name: /Prix du Jour/u })).toHaveCount(0);
  // Refused by the API to this account: the refused state, without signing out.
  await open(page, context, { ...TO_FOLLOW, followDailyPack: "code=403, example=FORBIDDEN" });
  await reason(page).fill(WHY);
  await button(page, "Suivre ce produit").click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("link", { name: "Revenir au produit" })).toHaveAttribute("href", ENTRY);

  await open(page, context, { getStudioCatalogEntry: "example=web-entry-missing" });
  await expect(title(page)).toHaveText("Produit introuvable");
  await page.goto("/catalogue/produits/..%2Fx/prix-du-jour");
  await expect(title(page)).toHaveText("Produit introuvable");
  await open(page, context, { ...FOLLOWED, previewDailyPackStop: "code=404, example=NOT_FOUND" });
  await expect(title(page)).toHaveText("Produit introuvable");
  await open(page, context, { ...FOLLOWED, previewDailyPackStop: "code=502" });
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu indisponible" })).toBeVisible();
  await mock(context, FOLLOWED);
  await button(page, "Prévisualiser à nouveau").click();
  await expect(button(page, "Arrêter le suivi")).toBeVisible();
});
