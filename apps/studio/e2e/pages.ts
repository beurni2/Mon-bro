// Every page of Studio, as one of its operators may open it: its address, its title, the forms it holds
// and the mock's answers it needs. forms.spec.ts opens each before its scripts run; whole.spec.ts, from
// the keyboard and at each size.
export interface Shown {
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

export const PAGES: readonly Shown[] = [
  { path: "/connexion", heading: "Connexion à Founder Studio", forms: 1, signedOut: true },
  { path: "/a-traiter", heading: "À traiter", forms: 0 },
  { path: "/reglages/localites", heading: "Localités et zones", forms: 1 },
  {
    path: "/reglages/localites?apercu=deactivate_locality:loc_ouagadougou",
    heading: "Désactiver Ouagadougou",
    forms: 1,
    choices: { previewGeographyChange: "example=web-close-ouagadougou" },
  },
  {
    path: "/reglages/localites/historique",
    heading: "Historique des localités et zones",
    forms: 0,
    choices: { listGeographyChanges: "example=web-history" },
  },
  { path: "/catalogue", heading: "Propositions", forms: 2 },
  {
    path: "/catalogue/cpr_telesahel_43ts",
    heading: "Proposition de produit",
    forms: 4,
    choices: { getStudioCatalogProposal: "example=web-proposal-v2", listCategories: "example=web-categories-tv" },
  },
  { path: "/catalogue/recherche", heading: "Recherches", forms: 0 },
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
  // Its category's own form, then the product's, whose buttons wait for the scripts.
  { path: "/catalogue/produits/nouveau", heading: "Ajouter un produit", forms: 2 },
  {
    path: "/catalogue/produits/nouveau?categorie=cat_televiseurs&famille=prd_smart_tv_43",
    heading: "Ajouter un produit",
    forms: 2,
    choices: { listStudioCatalog: "example=web-tv-families" },
  },
  {
    path: "/catalogue/produits/var_telesahel_43ts/archiver",
    heading: "Archiver le produit",
    forms: 1,
    choices: { ...TELESAHEL, previewCatalogArchive: "example=web-archive-telesahel" },
  },
  {
    path: "/catalogue/produits/var_telesahel_43ts/prix-du-jour",
    heading: "Suivre dans Le Prix du Jour",
    forms: 1,
    choices: { getStudioCatalogEntry: "example=web-entry-telesahel-not-followed" },
  },
  // The same address once it's followed, opened from the list of the followed ones.
  {
    path: "/catalogue/produits/var_telesahel_43ts/prix-du-jour?prix=suivis",
    heading: "Arrêter le suivi du Prix du Jour",
    forms: 1,
    choices: {
      getStudioCatalogEntry: "example=web-entry-telesahel-followed",
      previewDailyPackStop: "example=web-daily-stop",
    },
  },
  {
    path: "/catalogue/schemas",
    heading: "Catégories",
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
    heading: "Caractéristiques de Téléviseurs",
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
    path: "/catalogue/types/sht_electronique_tv",
    heading: "Électronique et télévision",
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
    heading: "Mots des acheteurs",
    forms: 2,
    choices: { listStudioVocabulary: "example=web-vocabulary-first-page" },
  },
  {
    path: "/catalogue/vocabulaire/voc_ventilo",
    heading: "« ventilo »",
    forms: 1,
    choices: { getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo" },
  },
  {
    path: "/catalogue/vocabulaire/voc_ventilo/modifier",
    heading: "Modifier « ventilo »",
    forms: 1,
    choices: {
      getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo",
      listStudioCategories: "example=web-vocabulary-categories",
    },
  },
  {
    path: "/catalogue/vocabulaire/nouveau",
    heading: "Ajouter un mot",
    forms: 1,
    choices: { listStudioCategories: "example=web-vocabulary-categories" },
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
    path: "/boutiques/adresses",
    heading: "Nouvelles adresses",
    forms: 2,
    choices: { listStudioBranchChecks: "example=web-branch-checks" },
  },
  {
    path: "/boutiques/adresses/br_awa_dassasgho",
    heading: "Awa Dassasgho\u00a0· Dassasgho",
    // The three answers, then the document's reason, whose button waits for the scripts.
    forms: 4,
    choices: { getStudioBranchCheck: "example=web-branch-check" },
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
  {
    path: "/reglages/fonctions/historique",
    heading: "Historique des fonctions",
    forms: 0,
    choices: {
      listFeatureSwitches: "example=web-switches-prices-off",
      listFeatureSwitchChanges: "example=web-switch-history",
    },
  },
  {
    path: "/finances/paiements",
    heading: "Paiements",
    forms: 1,
    choices: { listStudioPaymentsToCheck: "example=web-payments-first-page" },
  },
  {
    path: "/finances/paiements/pay_debby_riz",
    heading: "Paiement P7QM-4TXD",
    forms: 1,
    choices: { getStudioPayment: "example=no_answer" },
  },
  // Its filter, in the page twice (below).
  {
    path: "/finances/remboursements",
    heading: "Remboursements",
    forms: 2,
    choices: { listStudioRefunds: "example=web-refunds-first-page" },
  },
  {
    path: "/finances/remboursements/ref_debby_huile",
    heading: "Remboursement K6RM-2XBT",
    forms: 2,
    choices: { getStudioRefund: "example=late" },
  },
  // Its filter, in the page twice (below).
  {
    path: "/finances/versements",
    heading: "Versements aux boutiques",
    forms: 2,
    choices: { listStudioPayouts: "example=to_send" },
  },
  {
    path: "/finances/versements/pyo_a_1209",
    heading: "Versement Z3HK-9QLD",
    forms: 1,
    choices: { getStudioPayout: "example=to_verify" },
  },
  {
    path: "/finances/versements/envoi",
    heading: "Envoyer les versements",
    forms: 1,
    choices: { listStudioPayouts: "example=to_send", previewStudioPayouts: "example=two" },
  },
  {
    path: "/finances/versements/pyo_a_1208/envoi",
    heading: "Envoyer un versement",
    forms: 1,
    choices: { previewStudioPayouts: "example=web-payouts-look-one" },
  },
  {
    path: "/finances/versements/bloques",
    heading: "Argent bloqué ou en attente",
    forms: 2,
    choices: { listStudioHeldSales: "example=held" },
  },
  { path: "/finances/releves", heading: "Relevés du partenaire", forms: 0 },
  {
    path: "/finances/releves/stm_1207",
    heading: "Relevé du 7 décembre 2026",
    forms: 0,
    choices: { listStudioDifferences: "example=web-differences-of-day" },
  },
  // Its filter, in the page twice.
  { path: "/finances/differences", heading: "Différences avec le partenaire", forms: 2 },
  { path: "/finances/differences/dif_ventilateur", heading: "Différence K2DP-8XHT", forms: 2 },
  { path: "/finances/differences/dif_ventilateur/preuve", heading: "Joindre une preuve", forms: 1 },
  { path: "/finances/differences/dif_ventilateur/corriger", heading: "Corriger nos comptes", forms: 1 },
  {
    path: "/finances/differences/dif_sans_demande/rendre",
    heading: "Rendre cet argent",
    forms: 1,
    choices: { getStudioDifference: "example=not_asked" },
  },
  { path: "/reglages/equipe", heading: "Équipe et accès", forms: 0 },
  { path: "/reglages/ia", heading: "Technique", forms: 0 },
  { path: "/reglages/ia/modeles", heading: "Modèles et consignes", forms: 0 },
  { path: "/reglages/ia/service", heading: "Travail automatique", forms: 0 },
  { path: "/reglages/ia/budget", heading: "Budget IA", forms: 0 },
  { path: "/reglages/ia/usage", heading: "Usage IA", forms: 1 },
  { path: "/catalogue/recherches-sans-resultat", heading: "Recherches sans résultat", forms: 0 },
  { path: "/catalogue/demande", heading: "Catalogue et demande", forms: 1 },
  { path: "/assistance/comptes", heading: "Comptes", forms: 1 },
  {
    path: "/assistance/comptes/acs_ben_1",
    heading: "Compte B3KD-5RWU",
    forms: 0,
    choices: { getStudioAccount: "example=web-account-ben" },
  },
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
    path: "/assistance/dossiers/cas_ben_ventilateur",
    heading: "Problème sur un paiement",
    forms: 4,
    choices: { getStudioSupportCase: "example=web-money-case" },
  },
  {
    path: "/assistance/dossiers/cas_ben_ventilateur/decider",
    heading: "Décider de ce dossier",
    forms: 1,
    choices: { getStudioSupportCase: "example=web-decide-case", previewStudioCaseDecision: "example=web-decide" },
  },
  {
    path: "/assistance/dossiers/cas_debby_huile/preuve",
    heading: "Joindre une preuve",
    forms: 1,
    choices: { getStudioSupportCase: "example=web-proof-case" },
  },
  {
    path: "/assistance/dossiers/cas_recovery_polo/corriger",
    heading: "Décider qui paie",
    forms: 1,
    choices: { getStudioSupportCase: "example=web-correct-case" },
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
  {
    path: "/assistance/signalements/details",
    heading: "Détails de boutiques signalés",
    forms: 2,
    choices: { listStudioDetailsReports: "example=web-details-queue" },
  },
  {
    path: "/assistance/signalements/details/rpt_details_wend_riz",
    heading: "Examiner des détails signalés",
    forms: 1,
    choices: { getStudioDetailsReport: "example=open" },
  },
  {
    path: "/assistance/marche/prix-du-jour",
    heading: "Contrôle des prix",
    forms: 2,
    choices: { listStudioPriceChecks: "example=web-checks-day" },
  },
  {
    path: "/assistance/marche/prix-du-jour/chk_wend_riz_25kg",
    heading: "Riz parfumé Marque du Marché · sac de 25 kg",
    forms: 1,
    choices: { getStudioPriceCheck: "example=web-check" },
  },
  {
    path: "/assistance/marche/baisses-de-prix",
    heading: "Baisses de prix",
    forms: 2,
    choices: { listStudioPriceDrops: "example=web-drops" },
  },
  {
    path: "/assistance/signalements/plans-achat",
    heading: "Plans d’achat signalés",
    forms: 2,
    choices: { listStudioBuyingPlanReports: "example=open" },
  },
  {
    path: "/assistance/signalements/plans-achat/pa_2Kd9Hs6Vx3",
    heading: "Examiner un plan signalé",
    forms: 1,
    choices: { getStudioBuyingPlan: "example=reported" },
  },
  {
    path: "/assistance/marche/plans-achat",
    heading: "Plans d’achat",
    forms: 2,
    choices: { listStudioBuyingPlans: "example=open" },
  },
  {
    path: "/assistance/marche/plans-achat/pa_7Qm4Tz2Wc8",
    heading: "Smart TV 43 pouces",
    forms: 0,
    choices: { getStudioBuyingPlan: "example=answered" },
  },
  { path: "/assistance/marche/plans-offre", heading: "Plans d’offre", forms: 2 },
  {
    path: "/assistance/marche/plans-offre/pl_ventilateur_boutique_a",
    heading: "Ventilateur sur pied 16 pouces",
    forms: 0,
  },
  {
    path: "/assistance/marche/plans-offre/pl_ventilateur_boutique_a/arreter",
    heading: "Arrêter les nouvelles participations",
    forms: 1,
  },
  {
    path: "/assistance/marche/plans-offre/pl_ventilateur_boutique_a/reprendre",
    heading: "Reprendre les participations",
    forms: 1,
    choices: { getStudioCampaign: "example=stopped" },
  },
  {
    path: "/assistance/marche/plans-offre/pl_ventilateur_boutique_a/annuler",
    heading: "Annuler le plan",
    forms: 1,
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
  // The photo's file needs the page's scripts: its button waits for them.
  {
    path: "/catalogue/produits/var_telesahel_43ts/photo",
    heading: "Modifier les photos",
    forms: 1,
    choices: {
      getStudioCatalogEntry: "example=web-entry-telesahel-photo",
      listStudioCatalogImages: "example=web-photos-approved",
    },
  },
  {
    path: "/catalogue/produits/var_telesahel_43ts/photo/retirer?photo=img_telesahel_43ts",
    heading: "Retirer la photo de Mon Bro",
    forms: 1,
    choices: {
      getStudioCatalogEntry: "example=web-entry-telesahel-photo",
      getStudioCatalogImage: "example=web-photo-approved",
    },
  },
  // S02 / Indexation: the states are links; a failed job's retry posts to Studio's server.
  {
    path: "/reglages/ia/indexation",
    heading: "Indexation",
    forms: 2,
    choices: {
      listStudioIndexingJobs: "example=web-indexing-first-page",
      listFeatureSwitches: "example=web-switches-ai-on",
    },
  },
  {
    path: "/reglages/ia/indexation/idx_telesahel_43ts_2",
    heading: "Télésahel 43TS · 43 pouces",
    forms: 1,
    choices: { getStudioIndexingJob: "example=web-indexing-job-failed" },
  },
];
