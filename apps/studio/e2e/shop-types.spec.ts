// S02 / Types de boutique against the contract's mock (handoff 3's F24; cat §2.1, §3.1; T54, T65): the
// types, one type's categories and families and what a shop of that type browses first; a family
// found by its words, ticked and saved as a PATCH under If-Match with no key, only the families sent,
// with the reason; a type changed by someone else meanwhile, never overwritten unasked; refusals
// beside their fields; a new type under one key; and the empty, unavailable, refused and missing
// states. Each test shows what Studio's server sent the API.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, box as place, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const TYPES = "/catalogue/types";
const TV = `${TYPES}?type=sht_electronique_tv`;
const TV_API = "/v1/studio/shop-types/sht_electronique_tv";
const REASON = "Présenter les téléviseurs 32 pouces aux boutiques Électronique.";
const NOTE =
  "Un type de boutique filtre uniquement le catalogue initial. Il n’inscrit aucun produit et n’ouvre aucune demande.";
/** "Dernière actualisation · 9 décembre à 01:25": the mock's Date header is the real clock. */
const REFRESHED = /^Dernière actualisation · .+ à (?:\d\d:\d\d|\d{1,2}\s+h)$/u;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sent = async (path: string, method: string) =>
  (await seenByApi()).filter((r) => r.path.split("?")[0] === path && r.method === method);
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif" });
const save = (page: Page) => page.getByRole("button", { name: "Enregistrer ces associations" });
const box = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });
const presented = (page: Page) => page.getByRole("group", { name: "Familles présentées" });
const found = (page: Page, q: string) => page.getByRole("group", { name: `Familles trouvées pour « ${q} »` });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, {
    listStudioShopTypes: "example=web-shop-types",
    listStudioCategories: "example=web-categories",
    previewShopType: "example=web-shop-type-preview",
    ...choices,
  });
  await resetSeen();
}

test("the types, one type’s categories and families, and what a shop of that type browses first (F24; cat §2.1; T65)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto(TYPES);
  await expect(title(page)).toHaveText("Types de boutique");
  await expect(page.getByText("Aide à la première sélection des produits")).toBeVisible();
  await expect(page.locator(".page-head").getByText(REFRESHED)).toBeVisible();
  await expect(page.getByRole("link", { name: "Types de boutique" })).toHaveAttribute("aria-current", "page");
  const list = page.getByRole("navigation", { name: "Types disponibles" });
  await expect(list.getByRole("link")).toHaveText([
    /^Alimentation générale\s*1 catégorie · aucune famille$/u,
    /^Électronique et télévision\s*2 catégories · 1 famille$/u,
    /^Vêtements\s*1 catégorie · aucune famille$/u,
  ]);
  await expect(
    page.getByText("Choisissez un type dans la liste pour voir ses associations et son aperçu."),
  ).toBeVisible();
  await expect(page.getByText(NOTE)).toBeVisible();
  expect((await seenByApi()).map((r) => `${r.method} ${r.path}`).sort()).toEqual(
    ["GET /v1/studio/categories", "GET /v1/studio/overview", "GET /v1/studio/shop-types"].sort(),
  );
  await accessible(page);
  await shoot(page, "S02-types");

  await list.getByRole("link", { name: /^Électronique et télévision/u }).click();
  await expect(page).toHaveURL(TV);
  await expect(list.getByRole("link", { name: /^Électronique et télévision/u })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("heading", { name: "Modifier Électronique et télévision" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom du type" })).toHaveValue("Électronique et télévision");
  const categories = page.getByRole("group", { name: "Catégories présentées" });
  // By path, each category after its parent.
  await expect(categories.locator(".choice")).toHaveText([
    "Alimentation",
    "Alimentation · Riz",
    "Électronique",
    "Électronique · Téléviseurs",
    "Vêtements",
    "Vêtements · Polos",
  ]);
  await expect(box(page, "Électronique")).toBeChecked();
  await expect(box(page, "Électronique · Téléviseurs")).toBeChecked();
  await expect(box(page, "Alimentation")).not.toBeChecked();
  await expect(box(page, "Vêtements · Polos")).not.toBeChecked();
  await expect(presented(page).getByRole("checkbox")).toHaveCount(1);
  await expect(box(page, "Smart TV 43 pouces")).toBeChecked();
  const preview = page.getByRole("region", { name: "Aperçu pour une boutique Électronique et télévision" });
  await expect(preview.getByRole("listitem")).toHaveText(["Électronique", "Téléviseurs"]);
  await expect(preview).toContainText("1 famille publiée · 2 variantes publiées");
  expect((await sent(`${TV_API}/preview`, "GET")).length).toBe(1);
  await accessible(page);
  await shoot(page, "S02-types-television");
});

test("a family found by its words, ticked and saved: a PATCH under If-Match with no key, the families and the reason (T54)", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalog: "example=web-family-search" });
  await page.goto(TV);
  // Typed before the search, kept through it: the search changes the address, not the form.
  await reason(page).fill(REASON);
  await page.getByRole("searchbox", { name: "Nom ou alias de la famille" }).fill("smart tv");
  await page.getByRole("button", { name: "Chercher" }).click();
  await expect(page).toHaveURL(`${TV}&famille=smart+tv`);
  const results = found(page, "smart tv");
  // The family the type shows and the archived one aren't offered.
  await expect(results.getByRole("checkbox")).toHaveCount(2);
  await expect(results.getByRole("checkbox", { name: "Smart TV 32 pouces" })).not.toBeChecked();
  // A draft family may be added; shops see it once it's published.
  await expect(results.getByRole("checkbox", { name: "Smart TV 50 pouces · brouillon" })).not.toBeChecked();
  await expect(reason(page)).toHaveValue(REASON);
  const searched = (await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-entries"));
  expect(searched.map((r) => r.path)).toEqual(["/v1/studio/catalog-entries?kind=family&q=smart+tv&limit=20"]);
  await accessible(page);
  await shoot(page, "S02-types-recherche", ["1280", "390"]);

  // Ticked, it stays where it was found, with the focus.
  await results.getByRole("checkbox", { name: "Smart TV 32 pouces" }).check();
  await expect(results.getByRole("checkbox", { name: "Smart TV 32 pouces" })).toBeFocused();
  await expect(presented(page).getByRole("checkbox")).toHaveCount(1);

  await mock(context, {
    listStudioShopTypes: "example=web-shop-types-saved",
    listStudioCategories: "example=web-categories",
    previewShopType: "example=web-shop-type-preview",
    listStudioCatalog: "example=web-family-search",
    updateShopType: "example=web-shop-type-updated",
  });
  await resetSeen();
  await save(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Type enregistré" })).toBeVisible();
  // Said once: the address loses `enregistre`, and the form starts again from version 3.
  await expect(page).toHaveURL(TV);
  await expect(presented(page).getByRole("checkbox")).toHaveCount(2);
  await expect(reason(page)).toHaveValue("");
  const patches = await sent(TV_API, "PATCH");
  expect(patches.map((r) => [r.ifMatch, r.idempotencyKey, r.body])).toEqual([
    ['"2"', null, { family_ids: ["prd_smart_tv_43", "prd_smart_tv_32"], reason: REASON }],
  ]);
  await accessible(page);
  await shoot(page, "S02-types-enregistre", ["1280"]);
});

test("a type changed by someone else meanwhile is shown, never overwritten unasked; the second press is the operator’s (T54)", async ({
  page,
  context,
}) => {
  await signIn(context);
  await page.goto(TV);
  await box(page, "Smart TV 43 pouces").uncheck();
  await reason(page).fill("Retirer la famille 43 pouces.");
  await mock(context, {
    listStudioShopTypes: "example=web-shop-types-renamed",
    listStudioCategories: "example=web-categories",
    previewShopType: "example=web-shop-type-preview",
    updateShopType: "example=web-shop-type-updated",
  });
  await resetSeen();
  await save(page).click();
  const changed = page.getByRole("alert").filter({ hasText: "Type modifié entre-temps" });
  await expect(changed).toBeVisible();
  await expect(changed.getByRole("listitem")).toHaveText([
    "Nom : Télévision",
    "Catégories : Électronique · Téléviseurs",
    "Familles : Smart TV 43 pouces",
  ]);
  await expect(page.getByRole("heading", { name: "Type modifié entre-temps" })).toBeFocused();
  expect(await sent(TV_API, "PATCH")).toEqual([]);
  // The other operator's name and categories, which this one didn't touch, are laid under the form;
  // the family this one unticked stays so, and the heading names the type as it is now.
  await expect(page.getByRole("heading", { name: "Modifier Télévision" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom du type" })).toHaveValue("Télévision");
  await expect(box(page, "Électronique")).not.toBeChecked();
  await expect(box(page, "Électronique · Téléviseurs")).toBeChecked();
  await expect(box(page, "Smart TV 43 pouces")).not.toBeChecked();
  await expect(reason(page)).toHaveValue("Retirer la famille 43 pouces.");
  await accessible(page);
  await shoot(page, "S02-types-modifie", ["1280", "390"]);

  // A press the form refuses doesn't lose the version read again.
  await reason(page).fill("");
  await save(page).click();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await reason(page).fill("Retirer la famille 43 pouces.");
  await save(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Type enregistré" })).toBeVisible();
  // Only what this operator changed, under the version read again: the other's change stands.
  const patches = await sent(TV_API, "PATCH");
  expect(patches.map((r) => [r.ifMatch, r.body])).toEqual([
    ['"3"', { family_ids: [], reason: "Retirer la famille 43 pouces." }],
  ]);
});

test("refusals show beside their fields and take the focus; a form Studio refuses sends nothing", async ({
  page,
  context,
}) => {
  await signIn(context, { updateShopType: "example=web-shop-type-name-taken" });
  await page.goto(TV);
  await page.getByRole("textbox", { name: "Nom du type" }).fill(" ");
  await save(page).click();
  await expect(page.getByText("Indiquez le nom du type.")).toBeVisible();
  await expect(page.getByText("Indiquez le motif, en 500 caractères au plus.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom du type" })).toBeFocused();
  expect(await sent(TV_API, "PATCH")).toEqual([]);
  await accessible(page);
  await shoot(page, "S02-types-refus", ["1280", "390"]);

  await page.getByRole("textbox", { name: "Nom du type" }).fill("Alimentation générale");
  await reason(page).fill("Renommer le type.");
  await save(page).click();
  await expect(page.getByText("Un autre type porte déjà ce nom.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom du type" })).toBeFocused();
  // A refusal shows while its field is as sent.
  await page.getByRole("textbox", { name: "Nom du type" }).fill("Alimentation");
  await expect(page.getByText("Un autre type porte déjà ce nom.")).toHaveCount(0);
  expect((await sent(TV_API, "PATCH")).map((r) => r.body)).toEqual([
    { name: "Alimentation générale", reason: "Renommer le type." },
  ]);

  await mock(context, {
    listStudioShopTypes: "example=web-shop-types",
    listStudioCategories: "example=web-categories",
    previewShopType: "example=web-shop-type-preview",
    updateShopType: "example=web-shop-type-family-refused",
  });
  await page.getByRole("textbox", { name: "Nom du type" }).fill("Électronique et télévision");
  await box(page, "Smart TV 43 pouces").uncheck();
  await save(page).click();
  await expect(page.getByText("Une famille cochée est archivée ou n’existe plus : décochez-la.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Familles présentées" })).toBeVisible();
  await expect(page.locator("#families-legend")).toBeFocused();

  // Nothing to save: said, nothing sent.
  await resetSeen();
  await box(page, "Smart TV 43 pouces").check();
  await save(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Aucune modification" })).toContainText(
    /^Aucune modification\s*Le formulaire dit déjà ce que dit le type\s:\srien n’a été envoyé\.$/u,
  );
  expect(await sent(TV_API, "PATCH")).toEqual([]);
});

test("a new type with its name, its categories and the reason, under one key, opens its page", async ({
  page,
  context,
}) => {
  await signIn(context, { createShopType: "example=web-shop-type-create-name-taken" });
  await page.goto(TYPES);
  await page.getByRole("link", { name: "Créer un type" }).click();
  await expect(title(page)).toHaveText("Créer un type de boutique");
  await page.getByRole("button", { name: "Créer le type" }).click();
  await expect(page.getByText("Indiquez le nom du type.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nom du type" })).toBeFocused();
  expect(await sent("/v1/studio/shop-types", "POST")).toEqual([]);
  // F43: the actions beside the fields' card, then what a type does and doesn't do.
  const name = await place(page.getByRole("textbox", { name: "Nom du type" }));
  const create = await place(page.getByRole("button", { name: "Créer le type" }));
  const back = await place(page.getByRole("link", { name: "Retour aux types de boutique" }));
  expect(create.x).toBeGreaterThan(name.x + name.width);
  expect([back.x, back.width]).toEqual([create.x, create.width]);
  expect(back.y).toBeGreaterThan(create.y);
  expect((await place(page.getByText(NOTE))).y).toBeGreaterThan(back.y);
  await accessible(page);
  await shoot(page, "S02-nouveau-type");

  await page.getByRole("textbox", { name: "Nom du type" }).fill("Alimentation générale");
  await box(page, "Alimentation").check();
  await reason(page).fill("Un type pour l’électroménager.");
  await page.getByRole("button", { name: "Créer le type" }).click();
  await expect(page.getByText("Un autre type porte déjà ce nom.")).toBeVisible();

  await mock(context, {
    listStudioShopTypes: "example=web-shop-types-created",
    listStudioCategories: "example=web-categories",
    previewShopType: "example=web-shop-type-preview-empty",
    createShopType: "example=web-shop-type-created",
  });
  await page.getByRole("textbox", { name: "Nom du type" }).fill("Électroménager");
  await box(page, "Alimentation").uncheck();
  await box(page, "Électronique").check();
  await page.getByRole("button", { name: "Créer le type" }).click();
  const created = page.getByRole("status").filter({ hasText: "Type créé" });
  await expect(created).toContainText("Ajoutez-lui des familles si besoin, puis enregistrez.");
  // R12: beside its tick, on a forest edge.
  await expect(created.locator(".card.confirmed .circle svg")).toBeVisible();
  await expect(page).toHaveURL(`${TYPES}?type=sht_electromenager`);
  await expect(page.getByRole("heading", { name: "Modifier Électroménager" })).toBeVisible();
  const preview = page.getByRole("region", { name: "Aperçu pour une boutique Électroménager" });
  await expect(preview).toContainText("Aucune catégorie offerte.");
  await expect(preview).toContainText("Aucune famille publiée · aucune variante publiée");
  const posts = await sent("/v1/studio/shop-types", "POST");
  expect(posts.map((r) => r.body)).toEqual([
    {
      name: "Alimentation générale",
      category_ids: ["cat_alimentation"],
      family_ids: [],
      reason: "Un type pour l’électroménager.",
    },
    {
      name: "Électroménager",
      category_ids: ["cat_electronique"],
      family_ids: [],
      reason: "Un type pour l’électroménager.",
    },
  ]);
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  expect(posts[1]?.idempotencyKey).not.toBe(posts[0]?.idempotencyKey);
  await accessible(page);
  await shoot(page, "S02-type-cree", ["1280"]);
});

test("an empty list, the service not answering, a refusal, a missing type and a search that fails each say so", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioShopTypes: "example=web-shop-types-empty" });
  await page.goto(TYPES);
  await expect(page.getByText("Aucun type de boutique pour l’instant.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Créer un type" })).toHaveAttribute("href", "/catalogue/types/nouveau");
  await expect(page.getByText(NOTE)).toBeVisible();
  await accessible(page);
  await shoot(page, "S02-types-vide", ["1280", "390"]);

  await signIn(context, { listStudioShopTypes: "code=502" });
  await page.goto(TYPES);
  await expect(page.getByRole("alert").filter({ hasText: "Types de boutique indisponibles" })).toContainText(
    "Le service ne répond pas.",
  );
  await accessible(page);

  await signIn(context, { listStudioShopTypes: "code=403, example=FORBIDDEN" });
  await page.goto(TYPES);
  await expect(title(page)).toHaveText("Accès refusé");

  await signIn(context);
  await page.goto(`${TYPES}?type=sht_inconnu`);
  await expect(page.getByRole("alert").filter({ hasText: "Type introuvable" })).toBeVisible();
  await page.goto(`${TYPES}?type=sht%20inconnu`);
  await expect(
    page.getByText("Choisissez un type dans la liste pour voir ses associations et son aperçu."),
  ).toBeVisible();
  expect((await seenByApi()).filter((r) => r.path.includes("preview"))).toEqual([]);

  await signIn(context, { listStudioCatalog: "code=502", previewShopType: "code=502" });
  await page.goto(`${TV}&famille=smart`);
  await expect(page.getByText("La recherche n’a pas abouti : réessayez dans un instant.")).toBeVisible();
  await expect(page.getByText("Aperçu indisponible : le service n’a pas répondu.")).toBeVisible();
  await accessible(page);

  // Support may read neither the types nor the creation.
  await signIn(context, { getStudioOverview: "example=web-support" });
  await page.goto(`${TYPES}/nouveau`);
  await expect(title(page)).toHaveText("Accès refusé");
});
