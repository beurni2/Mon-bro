// Every Studio form before the page's scripts run (T13, T14): a slow connection or a script that
// failed leaves the page as Studio's server streamed it, and a form pressed then is sent by the
// browser itself. A form with no step of its own would go as a GET to the page, with its fields (a
// reason, a name, digits) in the address, the history and the logs. Each page here is opened with its
// scripts refused (the streamed content still shows, as React's inline instructions need none of
// them), and each of its forms must post to Studio's server, or be one of the few searches that go in
// the address on purpose (`method="get"`, with nothing private), or have every button that sends it
// disabled until the scripts run. Two presses then show a form's fields going to Studio's server, never
// to the address, and a creation sent twice carrying one key (T54).
import { expect, test, type BrowserContext, type Page, type Response } from "@playwright/test";

import { BASE, mock, plant, resetSeen, seenByApi, studioSession } from "./helpers.ts";

const title = (page: Page) => page.getByRole("heading", { level: 1 });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

interface Shown {
  /** A page as one of Studio's operators may open it, with the mock's fixtures it needs. */
  readonly path: string;
  readonly heading: string;
  /** The page's own forms (the frame's sign-out forms apart), so a page that lost
   * its content fails. */
  readonly forms: number;
  readonly choices?: Readonly<Record<string, string>>;
  readonly signedOut?: true;
}

const TELESAHEL = { getStudioCatalogEntry: "example=web-entry-telesahel" } as const;

const PAGES: readonly Shown[] = [
  { path: "/connexion", heading: "Connexion à Founder Studio", forms: 1, signedOut: true },
  { path: "/a-traiter", heading: "À traiter", forms: 0 },
  { path: "/reglages/localites", heading: "Localités et zones", forms: 1 },
  {
    path: "/reglages/localites?apercu=deactivate_locality:loc_ouagadougou",
    heading: "Désactiver Ouagadougou",
    forms: 1,
    choices: { previewGeographyChange: "example=web-close-ouagadougou" },
  },
  { path: "/catalogue", heading: "Propositions", forms: 2 },
  {
    path: "/catalogue/cpr_telesahel_43ts",
    heading: "Proposition de produit",
    forms: 4,
    choices: { getStudioCatalogProposal: "example=web-proposal-v2", listCategories: "example=web-categories-tv" },
  },
  { path: "/catalogue/suggestions/csg_telesahel_43ts", heading: "Suggestion de produit", forms: 3 },
  { path: "/catalogue/fusion", heading: "Choisir le doublon", forms: 1 },
  {
    path: "/catalogue/fusion?doublon=var_smart_tv_43_doublon&cible=var_smart_tv_43",
    heading: "Fusionner deux produits",
    forms: 1,
    choices: { getVariant: "example=web-tv-pair" },
  },
  // The list's filters, twice: on a computer, and folded on a phone.
  { path: "/catalogue/produits", heading: "Produits", forms: 2 },
  {
    path: "/catalogue/produits/var_telesahel_43ts",
    heading: "Télésahel 43TS · 43 pouces",
    forms: 1,
    choices: TELESAHEL,
  },
  {
    path: "/catalogue/produits/var_telesahel_43ts/modifier",
    heading: "Modifier le brouillon",
    forms: 1,
    choices: TELESAHEL,
  },
  { path: "/catalogue/produits/nouveau", heading: "Ajouter un produit", forms: 1 },
  {
    path: "/catalogue/produits/nouveau?categorie=cat_televiseurs",
    heading: "Ajouter un produit",
    forms: 1,
    choices: { listStudioCatalog: "example=web-tv-families" },
  },
  { path: "/catalogue/produits/nouvelle-famille?categorie=cat_televiseurs", heading: "Créer une famille", forms: 1 },
  {
    path: "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43",
    heading: "Ajouter une variante",
    forms: 1,
    choices: { getStudioCatalogEntry: "example=web-entries-by-id" },
  },
  {
    path: "/catalogue/produits/var_telesahel_43ts/archiver",
    heading: "Archiver le produit",
    forms: 1,
    choices: { ...TELESAHEL, previewCatalogArchive: "example=web-archive-telesahel" },
  },
  {
    path: "/catalogue/schemas",
    heading: "Catégories et attributs",
    forms: 0,
    choices: { listStudioCategories: "example=web-categories" },
  },
  {
    path: "/catalogue/schemas/nouvelle",
    heading: "Créer une catégorie",
    forms: 1,
    choices: { listStudioCategories: "example=web-categories" },
  },
  {
    path: "/catalogue/schemas/cat_televiseurs",
    heading: "Téléviseurs",
    forms: 1,
    choices: {
      listStudioCategories: "example=web-categories",
      getStudioCategory: "example=web-category-televiseurs-draft",
    },
  },
  {
    path: "/catalogue/schemas/cat_televiseurs/brouillon",
    heading: "Attributs de Téléviseurs",
    forms: 1,
    choices: { getStudioCategory: "example=web-category-televiseurs-draft" },
  },
  {
    path: "/catalogue/types",
    heading: "Types de boutique",
    forms: 0,
    choices: { listStudioShopTypes: "example=web-shop-types", listStudioCategories: "example=web-categories" },
  },
  {
    path: "/catalogue/types/sht_electronique_tv/modifier?famille=smart",
    heading: "Modifier Électronique et télévision",
    forms: 2,
    choices: {
      listStudioShopTypes: "example=web-shop-types",
      listStudioCategories: "example=web-categories",
      listStudioCatalog: "example=web-family-search",
    },
  },
  {
    path: "/catalogue/types/nouveau",
    heading: "Créer un type de boutique",
    forms: 1,
    choices: { listStudioCategories: "example=web-categories" },
  },
  {
    path: "/catalogue/vocabulaire",
    heading: "Vocabulaire",
    forms: 2,
    choices: { listStudioVocabulary: "example=web-vocabulary-first-page" },
  },
  {
    path: "/catalogue/vocabulaire/voc_ventilo",
    heading: "« ventilo »",
    forms: 1,
    choices: { getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" },
  },
  { path: "/boutiques", heading: "Boutiques", forms: 2 },
  {
    path: "/boutiques/mer_maison_awa",
    heading: "Maison Awa",
    // The four answers, then the two documents' reasons, whose buttons wait for the scripts.
    forms: 6,
    choices: { getStudioShop: "example=web-shop-awa", getStudioVerification: "example=web-awa" },
  },
  {
    path: "/boutiques/mer_maison_awa/produits/br_maison_awa_gounghin",
    heading: "Produits de Maison Awa\u00a0· Gounghin",
    forms: 2,
    choices: {
      getStudioShop: "example=web-shop-awa-approved",
      listStudioBranchProducts: "example=web-branch-products",
    },
  },
  {
    path: "/reglages/fonctions",
    heading: "Fonctions",
    forms: 1,
    choices: { listFeatureSwitches: "example=web-switches" },
  },
  {
    path: "/reglages/fonctions/nouveau?commerce=awa",
    heading: "Nouvel interrupteur",
    // The merchant search, and the new switch.
    forms: 2,
    choices: { listFeatureSwitches: "example=web-switches", listStudioShops: "example=awa" },
  },
  { path: "/reglages/equipe", heading: "Équipe et accès", forms: 0 },
  { path: "/reglages/ia/modeles", heading: "Modèles et consignes", forms: 0 },
  { path: "/reglages/ia/budget", heading: "Budget IA", forms: 0 },
  { path: "/reglages/ia/usage", heading: "Usage IA", forms: 1 },
  { path: "/catalogue/recherches-sans-resultat", heading: "Recherches sans résultat", forms: 0 },
  { path: "/catalogue/demande", heading: "Catalogue et demande", forms: 1 },
  { path: "/assistance/comptes", heading: "Comptes", forms: 1 },
  {
    path: "/assistance/comptes/acs_ben_1/recuperation",
    heading: "Récupération du compte",
    forms: 2,
    choices: { getStudioAccount: "example=web-account-ben" },
  },
  {
    path: "/assistance/comptes/acs_w2hn_1/suppression",
    heading: "Demande de suppression",
    forms: 1,
    choices: { getStudioAccount: "example=web-account-deletion" },
  },
  // A list's filters are a search in the address, in the page twice: in a row, and under one line on a
  // phone (app/(studio)/filters.tsx).
  {
    path: "/assistance/dossiers",
    heading: "Dossiers d’assistance",
    forms: 2,
    choices: { listStudioSupportCases: "example=web-cases-queue" },
  },
  {
    path: "/assistance/dossiers/cas_debby_a",
    heading: "Problème au retrait",
    forms: 3,
    choices: { getStudioSupportCase: "example=web-case-held" },
  },
  {
    path: "/assistance/dossiers/cas_ben_recovery",
    heading: "Numéro perdu ou réattribué",
    forms: 3,
    choices: { getStudioSupportCase: "example=web-case-recovery" },
  },
  {
    path: "/assistance/signalements/avis",
    heading: "Avis signalés",
    forms: 2,
    choices: { listStudioReviewReports: "example=web-reviews-queue" },
  },
  {
    path: "/assistance/signalements/avis/rpt_rev_awa_b",
    heading: "Examiner un avis signalé",
    forms: 1,
    choices: { getStudioReviewReport: "example=open" },
  },
  {
    path: "/assistance/signalements/messages",
    heading: "Messages signalés",
    forms: 2,
    choices: { listStudioMessageReports: "example=web-messages-queue" },
  },
  {
    path: "/assistance/signalements/messages/rpt_msg_awa_r",
    heading: "Examiner un message signalé",
    forms: 1,
    choices: { getStudioMessageReport: "example=open" },
  },
  // S05: the queue's filters are a search in the address (a state, a zone's id, nothing private).
  {
    path: "/assistance/signalements/demandes",
    heading: "Demandes signalées",
    forms: 2,
    choices: { listStudioIntentReports: "example=web-intents-queue" },
  },
  {
    path: "/assistance/signalements/demandes/int_tv43_r",
    heading: "Examiner une demande signalée",
    forms: 1,
    choices: { getStudioIntent: "example=web-intent" },
  },
  {
    path: "/catalogue/photos",
    heading: "Photothèque",
    forms: 2,
    choices: { listStudioCatalogImages: "example=web-photos" },
  },
  // The upload needs the page's scripts: its button waits for them.
  { path: "/catalogue/photos/nouvelle", heading: "Ajouter une photo", forms: 1 },
  {
    path: "/catalogue/photos/img_telesahel_43ts?variante=t%C3%A9l%C3%A9sahel",
    heading: "Photo sans produit",
    forms: 3,
    choices: {
      getStudioCatalogImage: "example=web-photo-to-review",
      createCatalogImageReadUrl: "example=web-photo-original",
      listStudioCatalog: "example=web-photo-variants",
    },
  },
  {
    path: "/catalogue/photos/img_telesahel_43ts/retirer",
    heading: "Retirer la photo",
    forms: 1,
    choices: {
      getStudioCatalogImage: "example=web-photo-approved",
      listStudioCatalogImages: "example=web-photos-approved",
    },
  },
  // S02 / Indexation: the states are links; a failed job's retry posts to Studio's server.
  {
    path: "/catalogue/indexation",
    heading: "Indexation",
    forms: 2,
    choices: {
      listStudioIndexingJobs: "example=web-indexing-first-page",
      listFeatureSwitches: "example=web-switches-ai-on",
    },
  },
  {
    path: "/catalogue/indexation/idx_telesahel_43ts_2",
    heading: "Télésahel 43TS · 43 pouces",
    forms: 1,
    choices: { getStudioIndexingJob: "example=web-indexing-job-failed" },
  },
];

interface Form {
  readonly name: string;
  /** The frame's own: "Se déconnecter", in the header and in the drawer of every signed-in page
   * (app/(studio)/layout.tsx), checked below with the page's forms. */
  readonly frame: boolean;
  readonly method: string;
  readonly action: string | null;
  readonly declaredGet: boolean;
  readonly sendable: boolean;
}

/** Each form on the page: where and how the browser would send it, and whether a press or Enter
 * would send it now (a form with no button to send it still goes with Enter in its one field). */
async function formsOf(page: Page): Promise<Form[]> {
  return page.locator("form").evaluateAll((forms) =>
    forms.map((element) => {
      const form = element as HTMLFormElement;
      const senders = [...form.elements].filter(
        (field): field is HTMLButtonElement | HTMLInputElement =>
          (field instanceof HTMLButtonElement || field instanceof HTMLInputElement) &&
          (field.type === "submit" || field.type === "image"),
      );
      return {
        name: form.className || form.getAttribute("aria-labelledby") || form.outerHTML.slice(0, 80),
        frame: form.closest(".studio") !== null && form.closest("main") === null,
        method: form.method,
        action: form.getAttribute("action"),
        // A search declares GET, or is next/form's (`role="search"`), which may not declare a method.
        declaredGet:
          form.getAttribute("method")?.toLowerCase() === "get" ||
          (form.method === "get" && form.getAttribute("role") === "search"),
        sendable: senders.length === 0 || senders.some((sender) => !sender.disabled),
      };
    }),
  );
}

/** The page's scripts refused since the test began: none ran, so nothing hydrated. */
let refused = 0;

/** A press the browser itself sent: a navigation, not a fetch by the page's scripts. */
const pressedTo = (pathname: string) => (r: Response) =>
  r.request().method() === "POST" && r.request().isNavigationRequest() && new URL(r.url()).pathname === pathname;

test.describe("before the page's scripts run", () => {
  test.beforeEach(async ({ page }) => {
    refused = 0;
    await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, (route) => {
      refused += 1;
      return route.abort();
    });
  });

  for (const shown of PAGES) {
    test(`${shown.path}: each form posts to Studio's server, searches on purpose, or waits for the scripts`, async ({
      page,
      context,
    }) => {
      if (shown.signedOut === true) await mock(context, shown.choices ?? {});
      else await signIn(context, shown.choices);
      await page.goto(shown.path);
      await expect(title(page)).toHaveText(shown.heading);
      expect(refused).toBeGreaterThan(0);
      const forms = await formsOf(page);
      expect(forms.filter((form) => !form.frame).map((form) => form.name)).toHaveLength(shown.forms);
      expect(forms.filter((form) => form.frame)).toHaveLength(shown.signedOut === true ? 0 : 2);
      for (const form of forms) {
        if (!form.sendable) continue;
        if (form.declaredGet) {
          // A search that goes in the address on purpose names where it goes.
          expect(form.action, form.name).toMatch(/^\/[a-z]/u);
          continue;
        }
        expect(form.method, form.name).toBe("post");
        expect(form.action ?? "", form.name).not.toMatch(/^javascript:/iu);
      }
    });
  }

  test("a family's creation goes to Studio's server with the page's own key, so the same press sent twice makes one family (cat §2.1; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, { getStudioCatalogEntry: "example=web-entries-by-id" });
    const here = "/catalogue/produits/nouvelle-famille";
    await page.goto(`${here}?categorie=cat_televiseurs`);
    await expect(title(page)).toHaveText("Créer une famille");
    expect(refused).toBeGreaterThan(0);
    const form = page.locator("form.edit-form");
    await form.getByRole("textbox", { name: "Nom générique" }).fill("Smart TV 32 pouces");
    await form
      .getByRole("group", { name: "Attributs de la famille" })
      .getByRole("textbox", { name: "Écran" })
      .fill("32");
    // The browser sends the press twice, as a second press or a resent form would.
    await page.route(
      (url) => url.pathname === here,
      async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        await route.fetch({ maxRedirects: 0 });
        return route.fulfill({ response: await route.fetch({ maxRedirects: 0 }) });
      },
    );
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Créer le brouillon" }).click();
    await pressed;
    await expect(page).toHaveURL(/\/catalogue\/produits\/prd_smart_tv_32(?:\?cree=1)?$/u);
    const posts = (await seenByApi()).filter((r) => r.method === "POST" && r.path === "/v1/studio/catalog-families");
    expect(posts).toHaveLength(2);
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
    expect(posts[1]?.idempotencyKey).toBe(posts[0]?.idempotencyKey);
    expect(posts[1]?.body).toEqual(posts[0]?.body);
    expect(posts[0]?.body).toMatchObject({ category_id: "cat_televiseurs", title: "Smart TV 32 pouces" });
  });

  test("a case's internal note goes to Studio's server with the case's version, never to the address (spec §19; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioSupportCase: "example=web-case-held",
      updateStudioSupportCase: "example=web-case-noted",
    });
    const here = "/assistance/dossiers/cas_debby_a";
    await page.goto(here);
    await expect(title(page)).toHaveText("Problème au retrait");
    expect(refused).toBeGreaterThan(0);
    const note = "Rappeler la boutique à 14 h pour la photo du rayon.";
    // The browser itself opens an action's line.
    const line = page.locator("summary").filter({ hasText: "Ajouter une note interne" });
    await line.click();
    const field = page.getByRole("textbox", { name: "Note interne · Jamais lue par l’acheteur" });
    await field.fill(note);
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Enregistrer la note interne" }).click();
    const answer = await pressed;
    expect(answer.request().postData() ?? "").toContain("Rappeler la boutique");
    await expect(page).toHaveURL(`${BASE}${here}`);
    await expect(page.getByRole("heading", { name: "Note interne enregistrée" })).toBeVisible();
    // The note sent starts empty again, so a second press never sends it twice.
    await line.click();
    await expect(field).toHaveValue("");
    const posts = (await seenByApi()).filter(
      (r) => r.method === "POST" && r.path === "/v1/studio/support-cases/cas_debby_a/actions",
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ ifMatch: '"5"', body: { action: "note", text: note } });
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  });

  test("a case's decision is checked by Studio's server first, then sent once confirmed (spec §14, §19; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioSupportCase: "example=in_review",
      resolveStudioSupportCase: "example=web-case-decided",
    });
    const here = "/assistance/dossiers/cas_debby_a";
    await page.goto(here);
    expect(refused).toBeGreaterThan(0);
    await page.locator("summary").filter({ hasText: "Résoudre le dossier" }).click();
    await page.getByRole("radio", { name: /^Annuler la réservation/u }).check();
    await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill("Ta réservation est annulée.");
    await page.getByRole("textbox", { name: "Motif interne" }).fill("Photo concordante.");
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    await checked;
    // The decision's line is open on its check; nothing is decided yet, and "Modifier" gives the words back.
    await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
    await page.getByRole("button", { name: "Modifier" }).click();
    await expect(page.getByRole("textbox", { name: "Motif interne" })).toHaveValue("Photo concordante.");
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
    await page.getByRole("button", { name: "Confirmer et annuler la réservation" }).click();
    await expect(page.getByRole("heading", { name: "Dossier résolu" })).toBeVisible();
    await expect(page).toHaveURL(`${BASE}${here}`);
    const posts = (await seenByApi()).filter((r) => r.method === "POST");
    expect(posts.map((r) => [r.path, r.body])).toEqual([
      [
        "/v1/studio/support-cases/cas_debby_a/resolution",
        {
          action: "resolve",
          outcome: "reservation_cancelled",
          message: "Ta réservation est annulée.",
          reason: "Photo concordante.",
        },
      ],
    ]);
  });

  test("a reported review's decision goes to Studio's server with its key, never to the address (spec §20; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioReviewReport: "example=open",
      decideStudioReviewReport: "example=kept",
    });
    const here = "/assistance/signalements/avis/rpt_rev_awa_b";
    await page.goto(here);
    await expect(title(page)).toHaveText("Examiner un avis signalé");
    expect(refused).toBeGreaterThan(0);
    const reason = "L’avis décrit une expérience d’achat sans contenu interdit.";
    await page.getByRole("radio", { name: /Conserver l’avis/u }).check();
    await page.getByRole("textbox", { name: "Motif" }).fill(reason);
    // Checked first, by the server too: nothing is decided until it's confirmed.
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    await checked;
    await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
    expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
    // The page is read again with each press; once confirmed, it's decided.
    await mock(context, { getStudioReviewReport: "example=kept", decideStudioReviewReport: "example=kept" });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Confirmer et conserver l’avis" }).click();
    const answer = await pressed;
    expect(answer.request().postData() ?? "").toContain("sans contenu interdit");
    await expect(page).toHaveURL(`${BASE}${here}`);
    await expect(page.getByRole("heading", { name: "Décision enregistrée" })).toBeVisible();
    // Read again: the decision in place of the form, so a second press can't send it twice.
    await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
    const posts = (await seenByApi()).filter(
      (r) => r.method === "POST" && r.path === "/v1/studio/review-reports/rpt_rev_awa_b/decision",
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ ifMatch: null, body: { outcome: "kept", reason } });
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  });

  test("a reported message's decision goes to Studio's server with its key, never to the address (spec §19; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioMessageReport: "example=open",
      decideStudioMessageReport: "example=hidden",
    });
    const here = "/assistance/signalements/messages/rpt_msg_awa_r";
    await page.goto(here);
    await expect(title(page)).toHaveText("Examiner un message signalé");
    expect(refused).toBeGreaterThan(0);
    const reason = "Propos injurieux envers la boutique.";
    await page.getByRole("radio", { name: /Masquer le message/u }).check();
    await page.getByRole("textbox", { name: "Motif" }).fill(reason);
    // Checked first, by the server too: nothing is decided until it's confirmed.
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    await checked;
    await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
    expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
    // The page is read again with each press; once confirmed, it's decided.
    await mock(context, { getStudioMessageReport: "example=hidden", decideStudioMessageReport: "example=hidden" });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Confirmer et masquer le message" }).click();
    const answer = await pressed;
    expect(answer.request().postData() ?? "").toContain("Propos injurieux");
    await expect(page).toHaveURL(`${BASE}${here}`);
    await expect(page.getByRole("heading", { name: "Décision enregistrée" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
    const posts = (await seenByApi()).filter(
      (r) => r.method === "POST" && r.path === "/v1/studio/message-reports/rpt_msg_awa_r/decision",
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ ifMatch: null, body: { outcome: "hidden", reason } });
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  });

  test("a new category's name goes to Studio's server, never to the address (cat §3.1; T13)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      listStudioCategories: "example=web-categories",
      createStudioCategory: "example=web-category-created",
    });
    const here = "/catalogue/schemas/nouvelle";
    await page.goto(here);
    await expect(title(page)).toHaveText("Créer une catégorie");
    expect(refused).toBeGreaterThan(0);
    await page.getByRole("textbox", { name: "Nom" }).fill("Réfrigérateurs");
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Créer la catégorie" }).click();
    const answer = await pressed;
    expect(answer.request().postData() ?? "").toContain("Réfrigérateurs");
    // Studio's server sends the operator on to the category created; the name stays out of the address.
    await expect(page).toHaveURL(`${BASE}/catalogue/schemas/cat_refrigerateurs?cree=1`);
    const created = (await seenByApi()).filter((r) => r.method === "POST" && r.path === "/v1/studio/categories");
    expect(created).toHaveLength(1);
    expect(created[0]?.body).toMatchObject({ name: "Réfrigérateurs" });
  });

  test("a shop type's change goes to Studio's server, and the page it answers with keeps what was typed (cat §3.1)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      listStudioShopTypes: "example=web-shop-types",
      listStudioCategories: "example=web-categories",
      updateShopType: "example=web-shop-type-name-taken",
    });
    const here = "/catalogue/types/sht_electronique_tv/modifier";
    await page.goto(here);
    await expect(title(page)).toHaveText("Modifier Électronique et télévision");
    expect(refused).toBeGreaterThan(0);
    const name = page.getByRole("textbox", { name: "Nom du type" });
    await name.fill("Alimentation générale");
    await page.getByRole("checkbox", { name: "Smart TV 43 pouces", exact: true }).uncheck();
    await page.getByRole("textbox", { name: "Motif" }).fill("Renommer le type.");
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await pressed;
    await expect(page.getByText("Un autre type porte déjà ce nom.")).toBeVisible();
    await expect(name).toHaveValue("Alimentation générale");
    await expect(page.getByRole("checkbox", { name: "Smart TV 43 pouces", exact: true })).not.toBeChecked();
    await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Renommer le type.");
    const patches = (await seenByApi()).filter((r) => r.method === "PATCH");
    expect(patches.map((r) => [r.path, r.ifMatch, r.body])).toEqual([
      [
        "/v1/studio/shop-types/sht_electronique_tv",
        '"2"',
        { name: "Alimentation générale", family_ids: [], reason: "Renommer le type." },
      ],
    ]);
  });

  test("a shop type changed meanwhile, pressed before the scripts run, is said, with what was typed laid over it (T54)", async ({
    page,
    context,
  }) => {
    const choices = {
      listStudioShopTypes: "example=web-shop-types",
      listStudioCategories: "example=web-categories",
      listStudioCatalog: "example=web-family-search",
    };
    await signIn(context, choices);
    const here = "/catalogue/types/sht_electronique_tv/modifier";
    await page.goto(`${here}?famille=smart+tv`);
    await expect(title(page)).toHaveText("Modifier Électronique et télévision");
    expect(refused).toBeGreaterThan(0);
    await page.getByRole("checkbox", { name: "Smart TV 32 pouces", exact: true }).check();
    await page.getByRole("textbox", { name: "Motif" }).fill("Ajouter les 32 pouces.");
    // Another operator renames the type meanwhile: the page answering the press reads it at version 3.
    await mock(context, { ...choices, listStudioShopTypes: "example=web-shop-types-renamed" });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await pressed;
    await expect(page.getByRole("heading", { name: "Type modifié entre-temps" })).toBeVisible();
    await expect(title(page)).toHaveText("Modifier Télévision");
    await expect(page.getByRole("textbox", { name: "Nom du type" })).toHaveValue("Télévision");
    await expect(page.getByRole("checkbox", { name: "Smart TV 32 pouces", exact: true })).toBeChecked();
    await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Ajouter les 32 pouces.");
    expect((await seenByApi()).filter((r) => r.method === "PATCH")).toEqual([]);
  });
});
