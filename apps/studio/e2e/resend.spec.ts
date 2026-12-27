// A send cut on its way, for each of Studio's forms that sends a command (docs/mon-bro-studio-redesign-spec-v1.md
// §15, "Unknown result"; T54): what Studio's server made of the first send never came back, and "Renvoyer"
// sends the same command, under the same key and against the same version, so the API records it once; a
// change that carries no key reads its record first. Sent again, it gets either no answer from the service,
// and the page keeps what was typed, or a refusal of the role, which says nothing of the first send: both
// times the page says the first may have been recorded. Pressed once more and refused for another reason,
// only that send is said not to have gone.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { cut, dropAnswers, mock, plant, resetSeen, scripted, seenByApi, studioSession } from "./helpers.ts";
import { FORMS } from "./own-page-forms.ts";
import { ORIGINAL, PIXEL } from "./photo-fixtures.ts";

interface Send {
  readonly name: string;
  readonly path: string;
  readonly answers: Readonly<Record<string, string>>;
  /** To the button that sends it, its form filled. */
  readonly fill: (page: Page) => Promise<void>;
  readonly send: string;
  /** Its button after a send that got no answer, for a form then held as it was sent: only that same press is left. */
  readonly held?: string;
  readonly operation: string;
  /** How many commands one press makes, one when left out: then what the first made stands in the form. */
  readonly commands?: number;
  /** For a change with no key, the record it reads before it's sent again; null for one that reads none, whose
   * refusal by version says that the first may have been recorded (S10's « Suivi », refunds.spec.ts). */
  readonly record?: string | null;
}

const text = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const check = async (page: Page) => {
  await button(page, "Vérifier la décision").and(page.locator(":visible")).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
};
const row = (page: Page, name: string | RegExp) =>
  page.getByRole("region", { name: "Actions", exact: true }).locator("summary").filter({ hasText: name });

const TELESAHEL = { getStudioCatalogEntry: "example=web-entry-telesahel" } as const;

/** The changes with no key (If-Match alone), and the record each reads before it's sent again. */
const RECORDS: Readonly<Record<string, string>> = {
  saveCatalogVersion: "/v1/studio/catalog-entries/var_telesahel_43ts",
  saveCategorySchemaDraft: "/v1/studio/categories/cat_televiseurs",
  updateShopType: "/v1/studio/shop-types",
  updateStudioVocabularyTerm: "/v1/studio/ai/vocabulary/voc_ventilo",
};

const SENDS: readonly Send[] = [
  // A photo is sent by its own page (photos.spec.ts).
  ...FORMS.filter((form) => form.operation !== "createStudioCatalogUpload").map((form) => {
    const record = RECORDS[form.operation];
    return record === undefined ? form : { ...form, record };
  }),
  {
    name: "a new family",
    path: "/catalogue/produits/nouvelle-famille?categorie=cat_televiseurs",
    answers: { listStudioCategories: "example=web-categories" },
    fill: async (page) => {
      await text(page, "Nom").fill("Smart TV 32 pouces");
    },
    send: "Créer le brouillon",
    operation: "createCatalogFamily",
  },
  {
    name: "a locality's zone closed",
    path: "/reglages/localites",
    answers: {},
    fill: async (page) => {
      await button(page, "Désactiver Pissy").click();
      await text(page, "Motif de la décision").fill("Fermeture de démonstration");
    },
    send: "Désactiver la zone",
    operation: "applyGeographyChange",
  },
  {
    name: "a feature turned off",
    path: "/reglages/fonctions",
    answers: { listFeatureSwitches: "example=web-switches", previewFeatureSwitch: "example=web-prices-off" },
    fill: async (page) => {
      await button(page, "Désactiver Le Prix du Jour · Ouagadougou").click();
      await text(page, "Motif de la décision").fill("Vérification.");
    },
    send: "Désactiver la fonction",
    operation: "applyFeatureSwitch",
  },
  {
    name: "two products merged",
    path: "/catalogue/fusion?doublon=var_smart_tv_43_doublon&cible=var_smart_tv_43",
    answers: { getVariant: "example=web-tv-pair" },
    fill: async (page) => {
      await button(page, "Prévisualiser la fusion").click();
      for (const same of ["Même marque", "Même produit exact", "Même conditionnement"]) {
        await page.getByRole("checkbox", { name: same }).check();
      }
      await text(page, "Motif").fill("Même téléviseur.");
    },
    send: "Fusionner les produits",
    operation: "mergeVariants",
  },
  {
    name: "a product published",
    path: "/catalogue/produits/var_telesahel_43ts",
    answers: { ...TELESAHEL, previewCatalogPublish: "example=web-preview-duplicate-only" },
    fill: async (page) => {
      await button(page, "Vérifier avant publication").click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Publier la version 2");
      await page.getByRole("checkbox", { name: /^Vérifié\s: ce n’est pas le même produit/u }).check();
    },
    send: "Publier la version 2",
    operation: "publishCatalogEntry",
  },
  {
    name: "a product's draft given up",
    path: "/catalogue/produits/var_telesahel_43ts",
    answers: TELESAHEL,
    fill: async (page) => {
      await button(page, "Abandonner le brouillon").click();
      await expect(button(page, "Garder le brouillon")).toBeVisible();
    },
    send: "Abandonner le brouillon",
    operation: "discardCatalogDraft",
  },
  {
    name: "a category's version published",
    path: "/catalogue/schemas/cat_televiseurs",
    answers: {
      listStudioCategories: "example=web-categories",
      getStudioCategory: "example=web-category-televiseurs",
    },
    fill: async (page) => {
      await row(page, "Publier la version 2").click();
      await text(page, "Motif").fill("Ajout du type de dalle.");
    },
    send: "Publier la version 2",
    operation: "publishCategorySchema",
  },
  {
    name: "a word retired",
    path: "/catalogue/vocabulaire/voc_ventilo",
    answers: { getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" },
    fill: async (page) => {
      await row(page, "Retirer ce mot").click();
      await text(page, "Motif").fill("Doublon de « ventilateur ».");
    },
    send: "Retirer ce mot",
    operation: "retireStudioVocabularyTerm",
  },
  {
    name: "an indexing job tried again",
    path: "/reglages/ia/indexation/idx_telesahel_43ts_2",
    answers: { getStudioIndexingJob: "example=web-indexing-job-failed" },
    fill: async (page) => {
      await row(page, "Relancer").click();
      await text(page, "Motif").fill("Relancer après l’indisponibilité du service.");
    },
    send: "Relancer",
    operation: "retryStudioIndexingJob",
  },
  {
    name: "a photo refused",
    path: "/catalogue/photos/img_telesahel_43ts",
    answers: {
      getStudioCatalogImage: "example=web-photo-to-review",
      createCatalogImageReadUrl: "example=web-photo-original",
    },
    fill: async (page) => {
      await row(page, "Refuser la photo").click();
      await text(page, "Motif").fill("Photo floue.");
    },
    send: "Refuser la photo",
    operation: "decideCatalogImage",
  },
  {
    name: "a shop's proposal refused",
    path: "/catalogue/cpr_telesahel_43ts",
    answers: { getStudioCatalogProposal: "example=web-proposal-v2", listCategories: "example=web-categories-tv" },
    fill: async (page) => {
      await row(page, "Refuser la proposition").click();
      await text(page, "Motif lu par la boutique").and(page.locator(":visible")).fill("Photo illisible.");
      await check(page);
    },
    send: "Confirmer et refuser",
    operation: "decideCatalogSubmission",
  },
  {
    name: "a buyer's suggestion refused",
    path: "/catalogue/suggestions/csg_telesahel_43ts",
    answers: { getStudioCatalogSuggestion: "example=web-suggestion-answered" },
    fill: async (page) => {
      await row(page, "Refuser la suggestion").click();
      await text(page, "Motif lu par l’acheteur").and(page.locator(":visible")).fill("Produit introuvable.");
      await check(page);
    },
    send: "Confirmer et refuser",
    operation: "decideCatalogSuggestion",
  },
  {
    name: "a shop's file refused",
    path: "/boutiques/mer_maison_awa",
    answers: { getStudioShop: "example=web-shop-awa", getStudioVerification: "example=web-awa" },
    fill: async (page) => {
      await row(page, /^Refuser$/u).click();
      await text(page, "Motif lu par la boutique").and(page.locator(":visible")).fill("Adresse introuvable.");
      await check(page);
    },
    send: "Confirmer et refuser",
    operation: "decideVerification",
  },
  {
    name: "a shop's new address approved",
    path: "/boutiques/adresses/br_awa_dassasgho",
    answers: { getStudioBranchCheck: "example=web-branch-check" },
    fill: async (page) => {
      await row(page, /^Approuver$/u).click();
      await text(page, "Note interne").and(page.locator(":visible")).fill("Bail et façade conformes.");
      await check(page);
    },
    send: "Confirmer et approuver",
    operation: "decideBranchCheck",
  },
  {
    name: "the owner's verified name",
    path: "/boutiques/mer_maison_awa",
    answers: { getStudioShop: "example=web-shop-awa-restricted", getStudioVerification: "example=web-awa-named" },
    fill: async (page) => {
      await page.locator("summary").filter({ hasText: "Corriger le nom du propriétaire" }).click();
      await text(page, "Nom du propriétaire").fill("Awa Exemple");
      await text(page, "Note interne").and(page.locator(":visible")).fill("Une lettre manquait.");
      await button(page, "Vérifier le nom").click();
      await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
    },
    send: "Confirmer et enregistrer",
    operation: "recordVerifiedOwnerName",
  },
  {
    name: "a case opened, then the account for it",
    path: "/assistance/comptes",
    answers: { searchStudioAccounts: "example=web-accounts-two", createStudioSupportCase: "example=web-case-k7mw" },
    fill: async (page) => {
      await page
        .getByRole("main")
        .getByRole("textbox")
        .or(page.getByRole("main").getByRole("searchbox"))
        .first()
        .fill("0001");
      await button(page, "Rechercher").click();
      await button(page, "Ouvrir le compte K7MW-3QAD").click();
      await page.getByRole("combobox", { name: "Objet du nouveau dossier" }).selectOption("account_recovery");
      await text(page, "Ce que la personne a demandé").fill("Numéro déclaré perdu par téléphone.");
      await text(page, "Motif").fill("Examiner la déclaration de numéro perdu.");
    },
    send: "Ouvrir le compte",
    operation: "openStudioAccount",
    commands: 2,
  },
  {
    name: "an account's sessions revoked",
    path: "/assistance/comptes/acs_ben_1/recuperation",
    answers: { getStudioAccount: "example=web-account-ben" },
    fill: async (page) => {
      await page.locator("summary").filter({ hasText: "Révoquer les anciennes sessions" }).click();
      await text(page, "Motif").and(page.locator(":visible")).fill("Numéro déclaré perdu.");
    },
    send: "Révoquer les sessions",
    operation: "revokeStudioAccountSessions",
  },
  {
    name: "a lost number recorded",
    path: "/assistance/comptes/acs_ben_1/recuperation",
    answers: { getStudioAccount: "example=web-account-ben" },
    fill: async (page) => {
      await page.locator("summary").filter({ hasText: "Enregistrer la récupération" }).click();
      await text(page, "Motif").and(page.locator(":visible")).fill("Numéro déclaré perdu.");
    },
    send: "Enregistrer la récupération",
    operation: "recordStudioAccountRequest",
  },
  {
    name: "an account's deletion recorded",
    path: "/assistance/comptes/acs_w2hn_1/suppression",
    answers: { getStudioAccount: "example=web-account-deletion" },
    fill: async (page) => {
      await page.locator("summary").filter({ hasText: "Enregistrer la demande" }).click();
      await text(page, "Motif").and(page.locator(":visible")).fill("Demande confirmée par la personne.");
    },
    send: "Enregistrer la demande",
    operation: "recordStudioAccountRequest",
  },
  {
    name: "a case decided",
    path: "/assistance/dossiers/cas_debby_a",
    answers: { getStudioSupportCase: "example=web-case-held" },
    fill: async (page) => {
      await row(page, "Résoudre le dossier").click();
      await page.getByRole("radio", { name: /^Annuler la réservation/u }).check();
      await text(page, "Ce que lira l’acheteur")
        .and(page.locator(":visible"))
        .fill("Le produit n’est pas celui de l’offre.");
      await text(page, "Motif interne").and(page.locator(":visible")).fill("Photos comparées à l’offre.");
      await check(page);
    },
    send: "Confirmer et annuler la réservation",
    operation: "resolveStudioSupportCase",
  },
  {
    name: "an appeal answered",
    path: "/assistance/dossiers/cas_debby_a",
    answers: { getStudioSupportCase: "example=web-case-appealed" },
    fill: async (page) => {
      await row(page, "Répondre au recours").click();
      await text(page, "Ce que lira l’acheteur").and(page.locator(":visible")).fill("La décision est maintenue.");
      await text(page, "Motif interne").and(page.locator(":visible")).fill("Aucun élément nouveau.");
      await check(page);
    },
    send: "Confirmer et envoyer la réponse",
    operation: "resolveStudioSupportCase",
  },
  {
    name: "a message to a case's buyer",
    path: "/assistance/dossiers/cas_debby_a",
    answers: { getStudioSupportCase: "example=web-case-held" },
    fill: async (page) => {
      await row(page, "Écrire à l’acheteur").click();
      await text(page, "Message · Visible par l’acheteur").fill("Pouvez-vous nous envoyer une photo ?");
    },
    send: "Envoyer à l’acheteur",
    operation: "updateStudioSupportCase",
  },
  {
    name: "a question to a case's shop",
    path: "/assistance/dossiers/cas_ben_ventilateur",
    answers: { getStudioSupportCase: "example=web-money-case" },
    fill: async (page) => {
      await row(page, "Écrire à la boutique").click();
      await text(page, "Message · Visible par la boutique").fill("Avez-vous vérifié l’article avant la remise ?");
    },
    send: "Envoyer à la boutique",
    operation: "writeToStudioCaseShop",
  },
  {
    name: "a date given to a case's buyer",
    path: "/assistance/dossiers/cas_ben_ventilateur",
    answers: { getStudioSupportCase: "example=web-money-case" },
    fill: async (page) => {
      await row(page, "Donner une date à l’acheteur").click();
      await page.getByRole("radio", { name: /^Demain/u }).check();
    },
    send: "Donner cette date",
    operation: "promiseStudioCaseNews",
  },
  {
    name: "a decision about a shop's sale",
    path: "/assistance/dossiers/cas_ben_ventilateur/decider",
    answers: { getStudioSupportCase: "example=web-decide-case", previewStudioCaseDecision: "example=web-decide" },
    fill: async (page) => {
      await page.getByRole("radio", { name: /^Remis comme convenu/u }).check();
      await text(page, "Ce que lira l’acheteur").fill("L’article était conforme au retrait.");
      await text(page, "Ce que lira la boutique").fill("L’article a été remis comme convenu.");
      await text(page, "Motif interne").fill("Essayé ensemble au comptoir.");
      await check(page);
    },
    send: "Confirmer\u00a0: remis comme convenu",
    operation: "decideStudioCase",
  },
  {
    name: "a shop's appeal answered",
    path: "/assistance/dossiers/cas_ben_ventilateur",
    answers: { getStudioSupportCase: "example=web-money-case-shop-appealed" },
    fill: async (page) => {
      await row(page, "Répondre à la boutique qui conteste").click();
      await text(page, "Ce que lira la boutique").and(page.locator(":visible")).fill("La décision est maintenue.");
      await text(page, "Motif interne").and(page.locator(":visible")).fill("Aucun élément nouveau.");
      await check(page);
    },
    send: "Confirmer et envoyer la réponse",
    operation: "answerStudioShopAppeal",
  },
  {
    name: "a reported review hidden",
    path: "/assistance/signalements/avis/rpt_rev_awa_b",
    answers: { getStudioReviewReport: "example=open" },
    fill: async (page) => {
      await page.getByRole("radio", { name: /Masquer l’avis/u }).check();
      await text(page, "Motif").fill("L’avis contient un numéro de téléphone.");
      await check(page);
    },
    send: "Confirmer et masquer l’avis",
    operation: "decideStudioReviewReport",
  },
  {
    name: "a reported message hidden",
    path: "/assistance/signalements/messages/rpt_msg_awa_r",
    answers: { getStudioMessageReport: "example=open" },
    fill: async (page) => {
      await page.getByRole("radio", { name: /Masquer le message/u }).check();
      await text(page, "Motif").fill("Propos injurieux envers la boutique.");
      await check(page);
    },
    send: "Confirmer et masquer le message",
    operation: "decideStudioMessageReport",
  },
  {
    name: "a price's check",
    path: "/assistance/marche/prix-du-jour/chk_wend_riz_25kg",
    answers: { getStudioPriceCheck: "example=web-check" },
    fill: async (page) => {
      await page.getByRole("radio", { name: /^Prix différent/u }).check();
      await button(page, "Vérifier avant d’enregistrer").click();
    },
    send: "Confirmer et retirer le prix",
    operation: "recordStudioPriceCheck",
  },
  {
    name: "a reported request removed",
    path: "/assistance/signalements/demandes/int_tv43_r",
    answers: { getStudioIntent: "example=web-intent", previewStudioIntentRemoval: "example=web-intent-preview" },
    fill: async (page) => {
      await button(page, "Préparer le retrait").click();
      await text(page, "Motif").fill("Demande injurieuse.");
    },
    send: "Confirmer le retrait",
    operation: "removeStudioIntent",
  },
  {
    name: "a request's reports dismissed",
    path: "/assistance/signalements/demandes/int_tv43_r",
    answers: { getStudioIntent: "example=web-intent" },
    fill: async (page) => {
      await button(page, "Classer les signalements").click();
      await text(page, "Motif").fill("La demande décrit bien un produit du catalogue.");
    },
    send: "Confirmer le classement",
    operation: "dismissStudioIntentReports",
  },
  {
    name: "another refund for the same sum",
    path: "/finances/remboursements/ref_ben_kit",
    answers: { getStudioRefund: "example=refused" },
    fill: async (page) => {
      await text(page, "Motif").fill("Refusé par le partenaire.");
      await check(page);
    },
    send: "Relancer le remboursement",
    operation: "relaunchStudioRefund",
  },
  {
    name: "a refund followed",
    path: "/finances/remboursements/ref_ben_kit",
    answers: { getStudioRefund: "example=refused" },
    fill: async (page) => {
      await page.getByText("Suivre ce remboursement").click();
      await page.getByRole("radio", { name: /^Demain/u }).check();
    },
    send: "Enregistrer le suivi",
    operation: "followStudioRefund",
    record: null,
  },
  {
    name: "the payouts sent",
    path: "/finances/versements/envoi",
    answers: { listStudioPayouts: "example=to_send", previewStudioPayouts: "example=two" },
    fill: () => Promise.resolve(),
    send: "Envoyer ces 2 versements",
    operation: "sendStudioPayouts",
  },
  {
    name: "a correction of our accounts",
    path: "/finances/differences/dif_ventilateur/corriger",
    answers: { getStudioDifference: "example=amount" },
    fill: async (page) => {
      await page.getByRole("radio", { name: /^Frais gardés par le partenaire/u }).check();
      await text(page, "Motif").fill("Frais écrits par le partenaire.");
    },
    send: "Proposer la correction",
    held: "Réessayer",
    operation: "proposeStudioDifferenceCorrection",
  },
  {
    name: "a correction approved",
    path: "/finances/differences/dif_ventilateur/corriger",
    answers: { getStudioDifference: "example=to_decide" },
    fill: async (page) => {
      await text(page, "Votre motif").fill("Vu avec le relevé.");
    },
    send: "Approuver la correction",
    held: "Réessayer",
    operation: "decideStudioCorrection",
  },
  {
    name: "money given back to whoever paid it",
    path: "/finances/differences/dif_sans_demande/rendre",
    answers: { getStudioDifference: "example=not_asked" },
    fill: async (page) => {
      await text(page, "Motif").fill("Reçu sans demande.");
    },
    send: "Rendre 4\u202f000\u00a0F\u00a0CFA",
    held: "Réessayer",
    operation: "giveBackStudioDifference",
  },
  {
    name: "who bears a payment taken back",
    path: "/assistance/dossiers/cas_recovery_polo/corriger",
    answers: { getStudioSupportCase: "example=web-correct-case" },
    fill: async (page) => {
      await page.getByRole("radio", { name: /^À la charge de la boutique/u }).check();
      await text(page, "Ce que lira la boutique").fill("Cette somme est à votre charge.");
      await text(page, "Motif").fill("Polo remis.");
    },
    send: "Proposer la correction",
    held: "Réessayer",
    operation: "proposeStudioCaseCorrection",
  },
];

/** The form filled and sent, and what Studio answered lost on its way. */
async function sentAndLost(
  page: Page,
  context: BrowserContext,
  { path, answers, fill, send }: Send,
  choices: Readonly<Record<string, string>>,
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { ...answers, ...choices });
  // The photo to decide on, which has to show first.
  await context.route(ORIGINAL, (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
  await page.goto(path);
  await scripted(page, "main :is(form, details)");
  await fill(page);
  await resetSeen();
  await dropAnswers(page, { arrived: true });
  await button(page, send).click();
  await expect(cut(page)).toBeVisible();
  // Its button no longer says it's on its way, and waits.
  await expect(button(page, send)).toBeDisabled();
}

/** The commands the API got, each with a key or against a version: the first send's, then the same again. */
async function sameTwice({ commands = 1, record }: Send): Promise<void> {
  const seen = await seenByApi();
  const isCommand = (one: (typeof seen)[number]) =>
    one.method !== "GET" && (one.idempotencyKey !== null || one.ifMatch !== null);
  const sent = seen.filter(isCommand);
  expect(sent).toHaveLength(2 * commands);
  expect(sent.slice(commands)).toEqual(sent.slice(0, commands));
  if (record === undefined) {
    expect(new Set(sent.map((one) => one.idempotencyKey)).size).toBe(commands);
    expect(sent.map((one) => one.idempotencyKey)).not.toContain(null);
    return;
  }
  if (record === null) return;
  const between = seen.slice(seen.findIndex(isCommand) + 1, seen.findLastIndex(isCommand));
  expect(between.map((one) => `${one.method} ${one.path.split("?")[0] ?? ""}`)).toContain(`GET ${record}`);
}

/** Everything typed, picked and ticked in the page. */
const typed = (page: Page) =>
  page
    .getByRole("main")
    .locator("input:not([type=hidden]), textarea, select")
    .evaluateAll((all) =>
      all.map((e) => {
        const field = e as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
        return "checked" in field ? `${field.value} ${String(field.checked)}` : field.value;
      }),
    );

const NOTHING_DONE = /[Rr]ien n’a été/u;

for (const form of SENDS) {
  test(`${form.name}: sent again after a cut, it's the same command, once`, async ({ page, context }) => {
    await sentAndLost(page, context, form, { [form.operation]: "code=502" });
    const words = await typed(page);
    await button(page, "Renvoyer").click();
    await expect(cut(page)).toHaveCount(0);
    await expect(page.getByRole("alert").filter({ hasText: "peut-être" }).first()).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(NOTHING_DONE);
    if (form.held !== undefined) {
      // Its choice is read, no longer picked; its words stand as they were typed.
      const left = await typed(page);
      expect(left.length).toBeGreaterThan(0);
      expect(words).toEqual(expect.arrayContaining(left));
    } else if (form.commands === undefined) expect(await typed(page)).toEqual(words);
    await sameTwice(form);
    // Pressed again and refused without settling the first: only this send is said not to have gone.
    await mock(context, { ...form.answers, [form.operation]: "code=429, example=RATE_LIMITED" });
    await button(page, form.held ?? form.send).click();
    await expect(page.getByRole("alert", { name: "Cet envoi n’a pas abouti" })).toBeVisible();
    await expect(page.getByRole("main")).toContainText(/Un envoi précédent (?:est )?resté sans réponse/u);
    await expect(page.getByRole("main")).not.toContainText(NOTHING_DONE);
  });

  test(`${form.name}: refused when it's sent again, the page says the first may have been recorded`, async ({
    page,
    context,
  }) => {
    await sentAndLost(page, context, form, {});
    await mock(context, { ...form.answers, [form.operation]: "code=403, example=FORBIDDEN" });
    await button(page, "Renvoyer").click();
    await expect(cut(page)).toHaveCount(0);
    await expect(page.getByRole("main")).toContainText(
      /Un envoi précédent est resté sans réponse\s: il a peut-être été enregistré\./u,
    );
    await expect(page.getByRole("main")).not.toContainText(NOTHING_DONE);
    await sameTwice(form);
  });
}

test("words changed after a send with no answer, then a cut: the new send has its own key, the same when it's sent again", async ({
  page,
  context,
}) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { applyGeographyChange: "code=502" });
  await page.goto("/reglages/localites");
  await scripted(page, "main form");
  await button(page, "Désactiver Pissy").click();
  const reason = text(page, "Motif de la décision");
  await reason.fill("Fermeture de démonstration");
  await resetSeen();
  await button(page, "Désactiver la zone").click();
  await expect(page.getByRole("alert", { name: "Réponse non reçue" })).toBeVisible();
  await reason.fill("Fermeture de la zone de démonstration");
  await dropAnswers(page, { arrived: true });
  await button(page, "Désactiver la zone").click();
  await expect(cut(page)).toBeVisible();
  await button(page, "Renvoyer").click();
  await expect(cut(page)).toHaveCount(0);
  await expect.poll(async () => (await seenByApi()).length).toBe(3);
  const [first, second, third] = await seenByApi();
  expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
  expect(third).toEqual(second);
});
