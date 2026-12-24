// S02's "Préparer un produit" against the contract's mock (slice 4c; cat §3.2, §6.1;
// FQ79; T7, T9, T54, T71): from the approval of the Télésahel 43TS proposal
// (e2e/submission-fixtures.ts), the editor offers its category's families, starts the new variant's
// form from the shop's words and attributes, creates the draft with the proposal kept, and the
// draft's page leads back to the approval with the variant chosen. Then a variant not published yet,
// one that can't be chosen, one of another category, a proposal no longer waiting, a proposal
// missing, a category with no family, a search among its families, a family the proposal states
// otherwise or of another category, the shop's barcode left to check, a family created for the
// proposal, and the refused states.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, box, fact, mock, plant, resetSeen, scripted, seenByApi, shoot, studioSession } from "./helpers.ts";
import { PLANTED_BUYER } from "./submission-fixtures.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const PROPOSAL = "/catalogue/cpr_telesahel_43ts";
const EDITOR = "/catalogue/produits/nouvelle-variante?proposition=cpr_telesahel_43ts";
const IN_TV43 = "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43&proposition=cpr_telesahel_43ts";
const TELESAHEL = "var_telesahel_43ts";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
/** The form of the action that's open on the proposal's page. */
const form = (page: Page) => actions(page).locator("details[open]");
const fields = (page: Page) => page.locator("form.edit-form");
/** The product as the shop describes it, beside the family's choice and the form. */
const described = (page: Page) => page.getByRole("complementary", { name: "Description de la boutique" });
const sent = async (path: string, method?: string) =>
  (await seenByApi()).filter((r) => r.path.split("?")[0] === path && (method === undefined || r.method === method));

/** The mock's fixtures: the Télésahel 43TS proposal waiting for Studio, unless told otherwise. */
const choose = (context: BrowserContext, choices: Readonly<Record<string, string>> = {}) =>
  mock(context, {
    getStudioCatalogProposal: "example=web-proposal-v2",
    listCategories: "example=web-categories-tv",
    ...choices,
  });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await choose(context, choices);
  await resetSeen();
}

/** No operator's account id, and none of the buyer planted in the answers, on any page (T9). */
const NEVER = ["usr_founder", PLANTED_BUYER.display_name, PLANTED_BUYER.phone.slice(1)];

/** Nothing of the proposal but its description and its shop's words reaches the editor's pages:
 * not its photos' addresses, its note, its exchanges (the shop's answer, Studio's question and own
 * note), its group (a buyer's suggestion) or the buyer planted in its answers (T9). The page is
 * loaded afresh, so its HTML is its own, not that of a page it was reached from. */
async function onlyTheDescription(page: Page): Promise<void> {
  const shown = await title(page).textContent();
  await page.reload();
  await expect(title(page)).toHaveText(shown ?? "");
  const html = await page.content();
  for (const kept of [
    "monbro-private",
    "Modèle reçu cette semaine",
    "Le Wi-Fi est-il intégré",
    "Oui, le Wi-Fi est intégré",
    "Vérifier la fiche du fabricant",
    "csg_telesahel_43ts",
    ...NEVER,
  ]) {
    expect(html).not.toContain(kept);
  }
}

test("from the approval, the editor offers the families of the proposal's category, the archived one left out, and says which one the proposal states otherwise", async ({
  page,
  context,
}) => {
  await signIn(context, { listStudioCatalog: "example=web-tv-families" });
  await page.goto(PROPOSAL);
  await actions(page).locator("summary").filter({ hasText: "Préparer un produit" }).click();
  // Publishing a variant approves nothing by itself (studio §6.2).
  await expect(form(page)).toContainText(
    /^Préparer un produit\s*L’éditeur s’ouvre avec la description de la boutique\. Publiez le produit exact, puis revenez ici\s: le publier n’approuve pas la proposition\./u,
  );
  const open = form(page).getByRole("link", { name: "Ouvrir l’éditeur" });
  await expect(open).toHaveAttribute("href", EDITOR);
  await expect(open).not.toHaveAttribute("target", /.+/u);
  await resetSeen();
  await open.click();

  await expect(title(page)).toHaveText("Choisir le produit général");
  await expect(
    page.getByText("Pour la proposition cpr_telesahel_43ts · Maison Awa · Gounghin", { exact: true }),
  ).toBeVisible();
  expect((await sent("/v1/studio/catalog-entries")).map((r) => r.path)).toEqual([
    "/v1/studio/catalog-entries?kind=family&category_id=cat_televiseurs",
  ]);
  // The search among the category's families first, then a line each, then a new one.
  const families = page.getByRole("region", { name: "Produits généraux de la catégorie Téléviseurs" });
  await expect(
    families.getByRole("searchbox", { name: "Chercher un produit général de cette catégorie" }),
  ).toBeVisible();
  await expect(families.getByRole("listitem")).toHaveText([
    /^Smart TV 43 pouces\s*Écran\s: 43\spouces\s*Ajouter le produit exact à ce produit général Smart TV 43 pouces$/u,
    /^Smart TV 32 pouces\s*Écran\s: 32\spouces\s*La proposition indique Écran\s: 43\spouces\.\s*Brouillon · pas encore visible\s*Ajouter le produit exact à ce produit général Smart TV 32 pouces$/u,
  ]);
  await expect(page.getByText("Smart TV 55 pouces")).toHaveCount(0);
  await expect(
    families.getByRole("link", { name: "Ajouter le produit exact à ce produit général Smart TV 43 pouces" }),
  ).toHaveAttribute("href", IN_TV43);
  await expect(page.getByRole("link", { name: "Créer un produit général dans cette catégorie" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-famille?categorie=cat_televiseurs&proposition=cpr_telesahel_43ts",
  );
  await expect(families).not.toContainText("D’autres produits généraux");
  // The shop's description beside them, its facts by name; the way back under it.
  await expect(described(page)).toContainText(/Télésahel 43TS\s+· Smart TV 43 pouces/u);
  await expect(fact(described(page), "Catégorie")).toHaveText("Téléviseurs");
  await expect(fact(described(page), "État vendu")).toHaveText("Neuf");
  await expect(page.getByText(/La photo de la boutique ne devient jamais/u)).toHaveCount(0);
  await expect(described(page).getByRole("link", { name: "Revenir à la proposition" })).toHaveAttribute(
    "href",
    PROPOSAL,
  );
  await onlyTheDescription(page);
  await accessible(page);
  await shoot(page, "S02-nouvelle-variante-famille", ["1280", "390"]);
});

test("the form starts from the proposal's words and attributes, its family's values read and no image; the draft opens with the way back to the proposal (T71; T54)", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCatalogEntry: "example=web-entries-for-proposal",
    createCatalogVariant: "example=web-variant-for-proposal",
  });
  await page.goto(IN_TV43);
  await expect(title(page)).toHaveText("Ajouter un produit exact");
  await expect(page.getByText("Produit général · Smart TV 43 pouces", { exact: true })).toBeVisible();
  const form = fields(page);
  // Said once, over the form: that it's prefilled, and from what.
  await expect(
    page.getByText(/^Prérempli à partir de la proposition cpr_telesahel_43ts\s: vérifiez chaque champ/u),
  ).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Marque et référence" }).getByRole("radio", { name: /^Avec une marque/u }),
  ).toBeChecked();
  await expect(form.getByRole("textbox", { name: "Titre" })).toHaveValue("Smart TV 43 pouces");
  await expect(form.getByRole("textbox", { name: "Marque" })).toHaveValue("Télésahel");
  await expect(form.getByRole("textbox", { name: "Référence fabricant" })).toHaveValue("43TS");
  await expect(form.getByRole("combobox", { name: "Wi-Fi" })).toHaveValue("true");
  // The family's screen stays its own, read.
  await expect(form.getByRole("textbox", { name: "Écran" })).toHaveCount(0);
  await expect(form.getByRole("checkbox", { name: "Neuf" })).toBeChecked();
  await expect(form.getByRole("checkbox", { name: "Occasion" })).not.toBeChecked();
  await expect(described(page)).toContainText(/Télésahel 43TS\s+· Smart TV 43 pouces/u);
  await expect(described(page)).not.toContainText("La proposition indique");
  await expect(described(page).getByRole("heading", { name: "Non repris dans le formulaire" })).toHaveCount(0);
  await expect(described(page)).toContainText("La photo de la boutique ne devient jamais l’image du produit");
  await expect(page.getByRole("link", { name: "Choisir un autre produit général" })).toHaveAttribute("href", EDITOR);
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", PROPOSAL);
  await onlyTheDescription(page);
  await accessible(page);
  await shoot(page, "S02-nouvelle-variante-proposition");

  await scripted(page, "form.edit-form");
  await form.getByRole("textbox", { name: "Titre" }).fill("Télésahel 43TS · 43 pouces");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("status", { name: "Brouillon créé" })).toBeVisible();
  // The address loses `?cree=1` and keeps the proposal.
  await expect(page).toHaveURL(/\/catalogue\/produits\/var_telesahel_43ts\?proposition=cpr_telesahel_43ts$/u);
  const posts = await sent("/v1/studio/catalog-variants", "POST");
  expect(posts).toHaveLength(1);
  expect(posts[0]?.idempotencyKey).toMatch(UUID);
  // No image: the shop's reference photo never becomes the catalog's (T71).
  expect(posts[0]?.body).toEqual({
    family_id: "prd_smart_tv_43",
    title: "Télésahel 43TS · 43 pouces",
    brand: "Télésahel",
    model: "43TS",
    generic: false,
    pack: { count: 1 },
    attributes: [
      { type: "number", key: "ecran_pouces", value: 43 },
      { type: "boolean", key: "wifi", value: true },
    ],
    conditions: ["new"],
  });
  const back = page.getByRole("region", { name: "Proposition d’une boutique" });
  await expect(back).toContainText(
    /Pour la proposition cpr_telesahel_43ts\s: publiez ce produit exact, et son produit général d’abord s’il est encore un brouillon, puis revenez à la proposition pour l’approuver avec lui\./u,
  );
  const toProposal = back.getByRole("link", { name: "Revenir à la proposition" });
  await expect(toProposal).toHaveAttribute("href", `${PROPOSAL}?approuver=${TELESAHEL}`);
  // Its family wasn't prepared for the proposal: it opens as any product.
  await expect(fact(page, "Produit général").getByRole("link")).toHaveAttribute(
    "href",
    "/catalogue/produits/prd_smart_tv_43",
  );
  // Outlined, at its words' width (studio §4.4).
  await expect(toProposal).toHaveClass(/secondary-button/u);
  expect((await box(toProposal)).height).toBeGreaterThanOrEqual(48);
  await accessible(page);
  await shoot(page, "S02-variante-proposition", ["1280", "390"]);
});

test("back from the editor, the approval opens with the published variant chosen and unticked, checks it and sends it (FQ79)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel" });
  await page.goto(`${PROPOSAL}?approuver=${TELESAHEL}`);
  await expect(title(page)).toHaveText("Proposition de produit");
  expect((await sent(`/v1/studio/catalog-entries/${TELESAHEL}`)).length).toBe(1);
  // The way back opens the page once: a reload opens the proposal as it is.
  await expect(page).toHaveURL(/\/catalogue\/cpr_telesahel_43ts$/u);
  const prepared = form(page).getByRole("group", { name: "Produit préparé" });
  await expect(prepared.getByRole("radio")).toHaveCount(1);
  await expect(prepared.getByRole("radio", { name: /^Télésahel 43TS · 43 pouces/u })).toBeChecked();
  // It's the one to choose: no editor and no search beside it.
  await expect(form(page).getByRole("link")).toHaveCount(0);
  await expect(form(page).getByRole("searchbox")).toHaveCount(0);
  // The page as its server sent it: the entry read for it holds an operator's id, which never
  // reaches the browser (T9; PR #134).
  const html = await (await page.request.get(`${PROPOSAL}?approuver=${TELESAHEL}`)).text();
  expect(html).toContain("Produit préparé");
  for (const kept of NEVER) expect(html).not.toContain(kept);
  // Studio says whether it's the product described: never ticked for the operator (FQ79).
  const asDescribed = form(page).getByRole("checkbox", { name: "Même identité et même état que la proposition" });
  await expect(asDescribed).not.toBeChecked();
  await accessible(page);
  await shoot(page, "S02-approbation-preparee", ["1280", "390"]);

  await asDescribed.check();
  await form(page)
    .getByRole("textbox", { name: "Note interne", exact: true })
    .fill("Variante préparée depuis la proposition.");
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
  await expect(form(page).locator(".facts > div").first()).toHaveText(/^Décision\s*Approuver le produit préparé$/u);
  await choose(context, {
    getStudioCatalogProposal: "example=web-proposal-registered",
    decideCatalogSubmission: "example=web-decided-approved",
  });
  await form(page).getByRole("button", { name: "Confirmer et approuver" }).click();
  await expect(page.locator("#result-title")).toHaveText("Décision enregistrée");
  const [request] = await sent("/v1/studio/catalog-proposals/cpr_telesahel_43ts/reviews");
  expect(request?.body).toEqual({
    outcome: "approve",
    entry_id: TELESAHEL,
    as_described: true,
    reason: "Variante préparée depuis la proposition.",
  });
  expect(request?.ifMatch).toBe('"3"');
});

test("the variant prepared stays when the proposal changed meanwhile: chosen, its note kept, never prepared twice", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entry-telesahel" });
  await page.goto(`${PROPOSAL}?approuver=${TELESAHEL}`);
  await expect(page).toHaveURL(/\/catalogue\/cpr_telesahel_43ts$/u);
  // The row says what it does now, not that a product is still to prepare.
  await expect(
    page.locator(".record-actions summary").filter({ hasText: "Approuver le produit préparé" }),
  ).toBeVisible();
  await expect(page.locator(".record-actions summary").filter({ hasText: "Préparer un produit" })).toHaveCount(0);
  const note = form(page).getByRole("textbox", { name: "Note interne", exact: true });
  await note.fill("Variante préparée depuis la proposition.");
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await choose(context, {
    getStudioCatalogProposal: "example=web-proposal-v2-moved",
    decideCatalogSubmission: "code=409, example=VERSION_CONFLICT",
  });
  await form(page).getByRole("button", { name: "Confirmer et approuver" }).click();
  await expect(page.locator("#result-title")).toHaveText("La proposition a changé");
  await expect(form(page).getByRole("radio", { name: /^Télésahel 43TS · 43 pouces/u })).toBeChecked();
  await expect(note).toHaveValue("Variante préparée depuis la proposition.");
  await expect(form(page).getByRole("link", { name: "Ouvrir l’éditeur" })).toHaveCount(0);
  // The API won't take it any more: it says why, and the editor and the search come back.
  await form(page).getByRole("button", { name: "Vérifier la décision" }).click();
  await choose(context, {
    getStudioCatalogProposal: "example=web-proposal-v2-moved",
    decideCatalogSubmission: "example=web-entry-refused",
  });
  await form(page).getByRole("button", { name: "Confirmer et approuver" }).click();
  await expect(form(page).locator("p[role='status']")).toContainText(`Le produit ${TELESAHEL} ne peut pas être choisi`);
  await expect(form(page).getByRole("link", { name: "Ouvrir l’éditeur" })).toHaveAttribute("href", EDITOR);
});

test("a variant not published yet, one that can't be chosen or read, and a proposal no longer waiting each say so", async ({
  page,
  context,
}) => {
  /** Why the variant prepared can't be chosen, first in the form. */
  const why = form(page).locator("p[role='status']");
  await signIn(context, { getStudioCatalogEntry: "example=web-entries-for-proposal" });
  await page.goto(`${PROPOSAL}?approuver=${TELESAHEL}`);
  await expect(why).toHaveText(
    "Le produit exact var_telesahel_43ts n’est pas encore publié. Publiez-le, puis revenez ici.",
  );
  // Its own page, the proposal kept: never a second variant started from the proposal.
  await expect(form(page).getByRole("link")).toHaveText(["Ouvrir le produit exact"]);
  await expect(form(page).getByRole("link")).toHaveAttribute(
    "href",
    `/catalogue/produits/${TELESAHEL}?proposition=cpr_telesahel_43ts`,
  );
  await expect(form(page).getByRole("radio")).toHaveCount(0);
  await expect(form(page).getByRole("button", { name: "Vérifier la décision" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S02-approbation-non-publiee", ["1280", "390"]);

  // A family is no variant to approve with.
  await page.goto(`${PROPOSAL}?approuver=prd_smart_tv_43`);
  await expect(why).toContainText("Le produit prd_smart_tv_43 ne peut pas être choisi");
  await expect(form(page).getByRole("link", { name: "Ouvrir l’éditeur" })).toHaveAttribute("href", EDITOR);

  // A variant of another category isn't offered as the one prepared for this proposal.
  await page.goto(`${PROPOSAL}?approuver=var_ventilateur_16`);
  await expect(why).toHaveText(
    "Le produit exact var_ventilateur_16 n’est pas dans la catégorie de la proposition. Choisissez-en un autre.",
  );
  await expect(form(page).getByRole("radio")).toHaveCount(0);

  await choose(context, { getStudioCatalogEntry: "code=502" });
  await page.goto(`${PROPOSAL}?approuver=${TELESAHEL}`);
  await expect(why).toHaveText("Le produit exact var_telesahel_43ts n’a pas pu être lu. Cherchez-le ci-dessous.");

  // A role the API refuses for the entry is refused, as everywhere in Studio.
  await choose(context, { getStudioCatalogEntry: "code=403" });
  await page.goto(`${PROPOSAL}?approuver=${TELESAHEL}`);
  await expect(title(page)).toHaveText("Accès refusé");

  // A proposal decided meanwhile: another variant prepared for it stays in the catalog, and isn't
  // read; the one its decision names says nothing more.
  await choose(context, { getStudioCatalogProposal: "example=web-proposal-registered" });
  await resetSeen();
  await page.goto(`${PROPOSAL}?approuver=var_telesahel_32ts`);
  await expect(title(page)).toHaveText("Proposition de produit");
  await expect(page.getByRole("status").filter({ hasText: "préparé pour elle" })).toHaveText(
    /^Cette proposition n’attend pas de décision\s: le produit exact var_telesahel_32ts, préparé pour elle, reste dans le catalogue\.$/u,
  );
  await page.goto(`${PROPOSAL}?approuver=${TELESAHEL}`);
  await expect(title(page)).toHaveText("Proposition de produit");
  await expect(page.getByRole("status").filter({ hasText: "préparé pour elle" })).toHaveCount(0);
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-entries/"))).toHaveLength(0);
  // An id Studio wouldn't send reads nothing.
  await choose(context);
  await page.goto(`${PROPOSAL}?approuver=..%2Fx`);
  await expect(title(page)).toHaveText("Proposition de produit");
  await expect(form(page)).toHaveCount(0);
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-entries/"))).toHaveLength(0);
});

test("the editor says when the proposal is missing or no longer waiting, when its category has no family or more, and when a family states it otherwise (T7)", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogProposal: "code=404" });
  await page.goto("/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43&proposition=cpr_inconnue");
  await expect(title(page)).toHaveText("Proposition introuvable");
  await expect(page.getByRole("link", { name: "Ajouter un produit exact sans proposition" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43",
  );
  await resetSeen();
  await page.goto("/catalogue/produits/nouvelle-variante?proposition=..%2Fstudio");
  await expect(title(page)).toHaveText("Proposition introuvable");
  expect((await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/catalog-proposals"))).toHaveLength(0);

  await choose(context, { getStudioCatalogProposal: "example=web-proposal-registered" });
  await page.goto(EDITOR);
  await expect(title(page)).toHaveText("Aucun produit à préparer");
  await expect(
    page.getByText(/^Cette proposition n’attend plus de décision de Studio\. État\s: Ajoutée au catalogue\.$/u),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir à la proposition" })).toHaveAttribute("href", PROPOSAL);
  await accessible(page);

  await choose(context, { listStudioCatalog: "example=web-no-families" });
  await page.goto(EDITOR);
  await expect(
    page.getByText(
      /^Aucun produit général de cette catégorie ne peut recevoir de produit exact\s: créez d’abord un produit général\.$/u,
    ),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Créer un produit général dans cette catégorie" })).toBeVisible();
  await page.goto(`${EDITOR}&q=oled`);
  await expect(
    page.getByText(/^Aucun produit général de cette catégorie ne correspond à «\soled\s»\.$/u),
  ).toBeVisible();

  // More than the first page: a search among the category's families keeps the proposal.
  await choose(context, { listStudioCatalog: "example=web-tv-families-more" });
  await page.goto(EDITOR);
  await expect(
    page.getByText(/^D’autres produits généraux existent dans cette catégorie\s: cherchez-le par son nom\.$/u),
  ).toBeVisible();
  await resetSeen();
  await page.getByRole("searchbox", { name: "Chercher un produit général de cette catégorie" }).fill("43 pouces");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(
    /\/catalogue\/produits\/nouvelle-variante\?proposition=cpr_telesahel_43ts&q=43\+pouces$/u,
  );
  await expect(page.getByRole("searchbox", { name: "Chercher un produit général de cette catégorie" })).toHaveValue(
    "43 pouces",
  );
  expect((await sent("/v1/studio/catalog-entries")).map((r) => r.path)).toEqual([
    "/v1/studio/catalog-entries?kind=family&category_id=cat_televiseurs&q=43+pouces",
  ]);
  await expect(page.getByRole("link", { name: "Voir les produits généraux de la catégorie" })).toHaveAttribute(
    "href",
    EDITOR,
  );
  await accessible(page);

  // The categories unread: the category by its id, said.
  await choose(context, { listStudioCatalog: "example=web-tv-families", listStudioCategories: "code=502" });
  await page.goto(EDITOR);
  await expect(page.getByRole("heading", { name: "Produits généraux de la catégorie cat_televiseurs" })).toBeVisible();
  await expect(page.getByText(/^Les catégories ne peuvent pas être lues pour le moment/u)).toBeVisible();

  await choose(context, { listStudioCatalog: "code=502" });
  await page.goto(EDITOR);
  await expect(page.getByRole("alert", { name: "Produit indisponible" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", EDITOR);

  // A family whose screen the proposal states otherwise: said beside the form, with the way back.
  await choose(context, { getStudioCatalogEntry: "example=web-entries-by-id" });
  await page.goto("/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_32&proposition=cpr_telesahel_43ts");
  await expect(described(page)).toContainText(/La proposition indique Écran\s: 43\spouces\./u);
  await expect(page.getByRole("link", { name: "Choisir un autre produit général" })).toHaveAttribute("href", EDITOR);
  await expect(fields(page).getByRole("combobox", { name: "Wi-Fi" })).toHaveValue("true");
  await accessible(page);
  await shoot(page, "S02-nouvelle-variante-proposition-autre-famille", ["1280"]);

  // A family of another category: its schema is its own, and the form says so.
  await page.goto("/catalogue/produits/nouvelle-variante?famille=prd_ecrans_divers&proposition=cpr_telesahel_43ts");
  await expect(
    page.getByText(
      /^Le produit général Écrans divers n’est pas dans la catégorie de la proposition \(Téléviseurs\)\s: le formulaire suit les caractéristiques de sa propre catégorie/u,
    ),
  ).toBeVisible();
  await expect(described(page).getByRole("heading", { name: "Non repris dans le formulaire" })).toBeVisible();
});

test("the shop's barcode is left beside the form, for the operator to check before typing it (cat §3.3)", async ({
  page,
  context,
}) => {
  await signIn(context, {
    getStudioCatalogProposal: "example=web-proposal-v2-barcode",
    getStudioCatalogEntry: "example=web-entries-for-proposal",
  });
  await page.goto(IN_TV43);
  await expect(fields(page).getByRole("textbox", { name: "Code-barres vérifié" })).toHaveValue("");
  // What the form couldn't take, under the description.
  const left = described(page).getByRole("region", { name: "Non repris dans le formulaire" });
  await expect(left).toContainText(/Code-barres indiqué, à vérifier avant de le saisir\s+: 6181234567890/u);
  // Said once: the description leaves out the barcode listed there.
  await expect(described(page).getByText(/6181234567890/u)).toHaveCount(1);
});

test("a family made for the proposal opens with the way to add its variant; another role than an administrator's gets the refused state", async ({
  page,
  context,
}) => {
  await signIn(context, { getStudioCatalogEntry: "example=web-entries-by-id" });
  await page.goto("/catalogue/produits/nouvelle-famille?categorie=cat_televiseurs&proposition=cpr_telesahel_43ts");
  const form = fields(page);
  await expect(
    page.getByText(/^Pour la proposition cpr_telesahel_43ts\s: une fois le produit général créé/u),
  ).toBeVisible();
  await scripted(page, "form.edit-form");
  await form.getByRole("textbox", { name: "Nom", exact: true }).fill("Smart TV 32 pouces");
  await form
    .getByRole("group", { name: "Caractéristiques communes" })
    .getByRole("textbox", { name: "Écran" })
    .fill("32");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(title(page)).toHaveText("Smart TV 32 pouces");
  await expect(page).toHaveURL(/\/catalogue\/produits\/prd_smart_tv_32\?proposition=cpr_telesahel_43ts$/u);
  const back = page.getByRole("region", { name: "Proposition d’une boutique" });
  await expect(back).toContainText(
    /Pour la proposition cpr_telesahel_43ts\s: ajoutez à ce produit général le produit exact de la proposition\./u,
  );
  await expect(back.getByRole("link", { name: "Ajouter le produit exact de la proposition" })).toHaveAttribute(
    "href",
    "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_32&proposition=cpr_telesahel_43ts",
  );
  await expect(back.getByRole("link", { name: "Revenir à la proposition" })).toHaveAttribute("href", PROPOSAL);
  // Its one way to a new variant: the proposal is never left behind.
  await expect(actions(page).getByRole("link", { name: "Ajouter un produit exact", exact: true })).toHaveCount(0);
  await accessible(page);

  await signIn(context, { getStudioOverview: "example=web-support" });
  await page.goto(EDITOR);
  await expect(title(page)).toHaveText("Accès refusé");
});
