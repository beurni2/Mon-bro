// Studio's forms with a page of their own: how each is opened, filled and sent, and where it leads.
// ways-out.spec.ts tries the way out of each; resend.spec.ts, a send cut on its way.
import type { Page } from "@playwright/test";

const PRODUCTS = "/catalogue/produits";
const SCHEMAS = "/catalogue/schemas";
const TYPES = "/catalogue/types";
const WORDS = "/catalogue/vocabulaire";
const PHOTOS = "/catalogue/photos";
const PLAN = "/assistance/marche/plans-offre/pl_ventilateur_boutique_a";

const text = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const pick = (page: Page, name: string, label: string) =>
  page.getByRole("combobox", { name, exact: true }).selectOption({ label });
const tick = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true }).check();

export interface Form {
  readonly name: string;
  readonly path: string;
  readonly answers: Readonly<Record<string, string>>;
  readonly fill: (page: Page) => Promise<void>;
  readonly send: string;
  readonly operation: string;
  /** Where "Annuler" goes, and the way out's words and place once a send had no answer. */
  readonly cancel: string;
  /** Its words, where « Annuler » would say the opposite: beside « Annuler le plan ». */
  readonly leave?: string;
  /** Its picture's name, where several forms send one operation. */
  readonly picture?: string;
  readonly after: readonly [words: string, href: string];
}

const CATEGORIES = { listStudioCategories: "example=web-categories" } as const;
const TYPE_ANSWERS = {
  ...CATEGORIES,
  listStudioShopTypes: "example=web-shop-types",
  previewShopType: "example=web-shop-type-preview",
} as const;
const WORD_ANSWERS = { listStudioCategories: "example=web-vocabulary-categories" } as const;

export const FORMS: readonly Form[] = [
  ...(
    [
      ["a plan's new places stopped", "arreter", "running", "Arrêter les nouvelles participations"],
      ["a plan opened to new buyers again", "reprendre", "stopped", "Reprendre les participations"],
      ["a plan cancelled", "annuler", "running", "Annuler le plan"],
    ] as const
  ).map(([name, act, state, send]) => ({
    name,
    path: `${PLAN}/${act}`,
    answers: { getStudioCampaign: `example=${state}` },
    fill: async (page: Page) => {
      await text(page, "Motif").fill("Trois acheteurs disent que la boutique est fermée.");
    },
    send,
    operation: "decideStudioCampaign",
    picture: `plan-${act}`,
    cancel: PLAN,
    ...(act === "annuler" ? { leave: "Garder le plan" } : {}),
    after: ["Voir le plan", PLAN] as const,
  })),
  {
    name: "a product's draft",
    path: `${PRODUCTS}/var_telesahel_43ts/modifier`,
    answers: { getStudioCatalogEntry: "example=web-entry-telesahel" },
    fill: async (page) => {
      await text(page, "Autres noms").fill("télé télésahel 43 · tv télésahel 43");
    },
    send: "Enregistrer le brouillon",
    operation: "saveCatalogVersion",
    cancel: `${PRODUCTS}/var_telesahel_43ts`,
    after: ["Revenir au produit", `${PRODUCTS}/var_telesahel_43ts`],
  },
  {
    name: "a new variant",
    path: `${PRODUCTS}/nouvelle-variante?famille=prd_smart_tv_43`,
    answers: { getStudioCatalogEntry: "example=web-entries-by-id" },
    fill: async (page) => {
      await page.getByRole("radio", { name: /^Avec une marque/u }).check();
      await text(page, "Titre").fill("Télésahel 43TW · 43 pouces");
      await text(page, "Marque").fill("Télésahel");
      await text(page, "Référence fabricant").fill("43TW");
      await page.getByRole("combobox", { name: "Wi-Fi" }).selectOption("true");
    },
    send: "Créer le brouillon",
    operation: "createCatalogVariant",
    cancel: `${PRODUCTS}/prd_smart_tv_43`,
    after: ["Revenir aux produits", PRODUCTS],
  },
  {
    name: "a product to archive",
    path: `${PRODUCTS}/var_telesahel_43ts/archiver`,
    answers: {
      getStudioCatalogEntry: "example=web-entry-telesahel",
      previewCatalogArchive: "example=web-archive-telesahel",
    },
    fill: async (page) => {
      await text(page, "Motif").fill("Modèle retiré de la vente par le fabricant.");
    },
    send: "Archiver le produit",
    operation: "archiveCatalogEntry",
    cancel: `${PRODUCTS}/var_telesahel_43ts`,
    after: ["Revenir au produit", `${PRODUCTS}/var_telesahel_43ts`],
  },
  {
    name: "a product to follow in Le Prix du Jour",
    path: `${PRODUCTS}/var_telesahel_43ts/prix-du-jour`,
    answers: { getStudioCatalogEntry: "example=web-entry-telesahel-not-followed" },
    fill: async (page) => {
      await text(page, "Motif").fill("Vendu dans plusieurs boutiques.");
    },
    send: "Suivre ce produit",
    operation: "followDailyPack",
    cancel: `${PRODUCTS}/var_telesahel_43ts`,
    after: ["Revenir au produit", `${PRODUCTS}/var_telesahel_43ts`],
  },
  {
    name: "a product to follow no longer",
    path: `${PRODUCTS}/var_telesahel_43ts/prix-du-jour`,
    answers: {
      getStudioCatalogEntry: "example=web-entry-telesahel-followed",
      previewDailyPackStop: "example=web-daily-stop",
    },
    fill: async (page) => {
      await text(page, "Motif").fill("Modèle remplacé par le fabricant.");
    },
    send: "Arrêter le suivi",
    operation: "stopDailyPack",
    cancel: `${PRODUCTS}/var_telesahel_43ts`,
    after: ["Revenir au produit", `${PRODUCTS}/var_telesahel_43ts`],
  },
  {
    name: "a new category",
    path: `${SCHEMAS}/nouvelle`,
    answers: CATEGORIES,
    fill: async (page) => {
      await text(page, "Nom").fill("Réfrigérateurs");
    },
    send: "Créer la catégorie",
    operation: "createStudioCategory",
    cancel: SCHEMAS,
    after: ["Voir les catégories", SCHEMAS],
  },
  {
    name: "a category's draft",
    path: `${SCHEMAS}/cat_televiseurs/brouillon`,
    answers: { ...CATEGORIES, getStudioCategory: "example=web-category-televiseurs-draft" },
    fill: async (page) => {
      await page.getByRole("button", { name: "Ajouter une caractéristique" }).click();
      const added = page.getByRole("group", { name: /^Caractéristique 6\b/u });
      await added.getByRole("textbox", { name: "Nom", exact: true }).fill("Dolby Vision");
      await added.getByRole("combobox", { name: "Type de réponse" }).selectOption({ label: "Oui ou non" });
    },
    send: "Enregistrer le brouillon",
    operation: "saveCategorySchemaDraft",
    cancel: `${SCHEMAS}/cat_televiseurs`,
    after: ["Revenir à la catégorie", `${SCHEMAS}/cat_televiseurs`],
  },
  {
    name: "a shop type",
    path: `${TYPES}/sht_electronique_tv/modifier`,
    answers: TYPE_ANSWERS,
    fill: async (page) => {
      await text(page, "Nom du type").fill("Télévision et son");
      await text(page, "Motif").fill("Renommer le type.");
    },
    send: "Enregistrer",
    operation: "updateShopType",
    cancel: `${TYPES}/sht_electronique_tv`,
    after: ["Revenir au type", `${TYPES}/sht_electronique_tv`],
  },
  {
    name: "a new shop type",
    path: `${TYPES}/nouveau`,
    answers: TYPE_ANSWERS,
    fill: async (page) => {
      await text(page, "Nom du type").fill("Électroménager");
      await tick(page, "Électronique");
      await text(page, "Motif").fill("Un type pour l’électroménager.");
    },
    send: "Créer le type",
    operation: "createShopType",
    cancel: TYPES,
    after: ["Voir les types de boutique", TYPES],
  },
  {
    name: "a new word",
    path: `${WORDS}/nouveau`,
    answers: WORD_ANSWERS,
    fill: async (page) => {
      await text(page, "Mot ou expression").fill("brasseur");
      await pick(page, "Catégorie", "Électroménager · Ventilateur");
      await text(page, "Motif").fill("Mot courant au marché.");
    },
    send: "Ajouter ce mot",
    operation: "createStudioVocabularyTerm",
    cancel: WORDS,
    after: ["Voir les mots des acheteurs", WORDS],
  },
  {
    name: "a word",
    path: `${WORDS}/voc_ventilo/modifier`,
    answers: { ...WORD_ANSWERS, getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" },
    fill: async (page) => {
      await pick(page, "Catégorie", "Électroménager · Réfrigérateur");
      await text(page, "Motif").fill("Rattacher aux réfrigérateurs.");
    },
    send: "Enregistrer",
    operation: "updateStudioVocabularyTerm",
    cancel: `${WORDS}/voc_ventilo`,
    after: ["Revenir au mot", `${WORDS}/voc_ventilo`],
  },
  {
    name: "a new photo",
    path: `${PHOTOS}/nouvelle`,
    answers: {},
    fill: async (page) => {
      await page
        .getByLabel(/^Photo/u)
        .setInputFiles({ name: "telesahel.jpg", mimeType: "image/jpeg", buffer: Buffer.from("only bytes") });
    },
    send: "Envoyer la photo",
    operation: "createStudioCatalogUpload",
    cancel: PHOTOS,
    after: ["Voir la photothèque", PHOTOS],
  },
  {
    name: "a photo to withdraw",
    path: `${PHOTOS}/img_telesahel_43ts/retirer`,
    answers: {
      getStudioCatalogImage: "example=web-photo-approved",
      listStudioCatalogImages: "example=web-photos-approved",
    },
    fill: async (page) => {
      await text(page, "Motif").fill("Image inexacte : ce n’est pas ce modèle.");
      await page.getByRole("radio", { name: /img_smart_tv_43/u }).check();
      await tick(page, "Je confirme le retrait de cette photo.");
    },
    send: "Retirer la photo",
    operation: "revokeCatalogImage",
    cancel: `${PHOTOS}/img_telesahel_43ts`,
    after: ["Voir la photo", `${PHOTOS}/img_telesahel_43ts`],
  },
];
