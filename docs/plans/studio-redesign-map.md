# Founder Studio's redesign: where every page and every state goes

The map `docs/plans/studio-redesign.md` builds from, which the specification asks for before anything moves (studio §13, §19 phase 0, §20). Made on 23 December 2026 from `design/reference/INVENTORY.md`, `apps/studio/src/roles.ts` and Studio's browser tests, at `main` `bdf4513`. Each slice's pull request keeps its rows true.

**Slices:** 1 the shell and À traiter; 2 a case and a reported message; 3 a proposal and a shop; then the founder looks; 4 the products; 5 the rest of Catalogue, in two pull requests: 5a categories, shop types and photos, 5b vocabulary, indexing, searches without results, catalogue and demand; 6 the rest of Assistance; 7 Réglages; 8 the last checks; and "shops", between 4 and 5, every shop and one shop's page. **Families** FS-00 to FS-15 are studio §13's.

## 1. Every page

The old addresses lead to the new ones from slice 1, with their ids and their filters. The slice is the one that rebuilds the page's inside; its address and its frame change in slice 1. Roles are the API's (T6): a page or an action shows only to the roles listed, and the API refuses the others whatever Studio shows.

| Page now | Page then | Family | Slice | Read, and who may | Actions, and who may |
|---|---|---|---|---|---|
| `/connexion` | `/connexion` | FS-00 | 1 | none: the sign-in's own steps | none |
| `/` | `/a-traiter` | FS-01 | 1 | `getStudioOverview` (administration, support, finances) | none |
| `/catalogue` | `/catalogue` | FS-02, FS-03 | 3 | `listStudioCatalogSubmissions` (administration) | none |
| `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | `getStudioCatalogProposal` (administration) | `decideCatalogSubmission` (administration) |
| `/catalogue/suggestions/<id>` | `/catalogue/suggestions/<id>` | FS-03 | 3 | `getStudioCatalogSuggestion` (administration) | `decideCatalogSuggestion` (administration) |
| `/catalogue/produits` | `/catalogue/produits` | FS-04 | 4 | `listStudioCatalog` (administration) | none |
| `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | `getStudioCatalogEntry` (administration) | `discardCatalogDraft` (administration); `previewCatalogPublish` (administration); `publishCatalogEntry` (administration) |
| none | `/catalogue/produits/<id>/modifier` | FS-04 | 4 | `getStudioCatalogEntry` (administration) | `saveCatalogVersion` (administration) |
| `/catalogue/produits/<id>/archiver` | `/catalogue/produits/<id>/archiver` | FS-04 | 4 | `previewCatalogArchive` (administration) | `archiveCatalogEntry` (administration) |
| none | `/catalogue/produits/nouveau` | FS-04 | 4 | `listStudioCategories`, `listStudioCatalog` (administration) | none: a choice, which leads to one of the two pages below |
| `/catalogue/produits/nouvelle-famille` | `/catalogue/produits/nouvelle-famille` | FS-04 | 4 | `listStudioCategories` (administration) | `createCatalogFamily` (administration) |
| `/catalogue/produits/nouvelle-variante` | `/catalogue/produits/nouvelle-variante` | FS-04 | 4 | `listStudioCatalog` (administration) | `createCatalogVariant` (administration) |
| `/catalogue/fusion` | `/catalogue/fusion` | FS-04 | 4 | `previewVariantMerge` (administration) | `mergeVariants` (administration) |
| `/catalogue/schemas`, `/catalogue/schemas/<id>`, `/catalogue/schemas/<id>/brouillon`, `/catalogue/schemas/nouvelle` | the same | FS-05 | 5a | `listStudioCategories` (administration) | `getStudioCategory` (administration); `saveCategorySchemaDraft` (administration); `publishCategorySchema` (administration); `createStudioCategory` (administration) |
| `/catalogue/types`, `/catalogue/types/nouveau` | the same, with `/catalogue/types/<id>` and `/catalogue/types/<id>/modifier` | FS-05 | 5a | `listStudioShopTypes` (administration) | `previewShopType` (administration); `updateShopType` (administration); `createShopType` (administration) |
| `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | `listStudioCatalogImages` (administration) | `getStudioCatalogImage` (administration); `createCatalogImageReadUrl` (administration); `createStudioCatalogUpload` (administration); `decideCatalogImage` (administration); `revokeCatalogImage` (administration) |
| none | `/catalogue/recherche` | FS-06 | 1, 5 | none: a short list of the four pages below, each for its roles | none |
| `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | `listStudioVocabulary` (administration) | `getStudioVocabularyTerm` (administration); `createStudioVocabularyTerm` (administration); `updateStudioVocabularyTerm` (administration); `retireStudioVocabularyTerm` (administration) |
| `/catalogue/indexation`, `/catalogue/indexation/<id>` | `/reglages/ia/indexation`, `/reglages/ia/indexation/<id>` (since ADR-073) | FS-06 | 5b | `listStudioIndexingJobs` (administration) | `getStudioIndexingJob` (administration); `getStudioReindex` (administration); `retryStudioIndexingJob` (administration) |
| `/marches/recherches-sans-resultat` | `/catalogue/recherches-sans-resultat` | FS-06 | 5b | `listStudioUnmetSearches` (administration, support) | none |
| `/marches/catalogue-et-demande` | `/catalogue/demande` | FS-06 | 5b | `getStudioCatalogMeasures` (administration) | none |
| `/boutiques` | `/boutiques` | FS-02, FS-07 | 3, shops | `listStudioShops` (administration, support) | none |
| `/boutiques/<a file's id>` | `/boutiques/<a shop's id>` | FS-07 | 3, shops | `getStudioShop`, `getStudioVerification` (administration, support) | `createDocumentReadUrl` (administration); `decideVerification` (administration) |
| none | `/boutiques/<id>/produits/<branch's id>` | FS-07 | shops | `listStudioBranchProducts` (administration, support) | none |
| `/litiges/dossiers` | `/assistance/dossiers` | FS-02, FS-08 | 2 | `listStudioSupportCases` (support, administration) | none |
| `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | `getStudioSupportCase` (support, administration) | `updateStudioSupportCase` (support, administration); `resolveStudioSupportCase` (administration) |
| `/litiges/messages` | `/assistance/signalements/messages` | FS-02, FS-10 | 2 | `listStudioMessageReports` (support, administration) | none |
| `/litiges/messages/<id>` | `/assistance/signalements/messages/<id>` | FS-10 | 2 | `getStudioMessageReport` (support, administration) | `decideStudioMessageReport` (administration) |
| `/litiges/avis`, `/litiges/avis/<id>` | `/assistance/signalements/avis`, `/assistance/signalements/avis/<id>` | FS-10 | 6 | `listStudioReviewReports` (support, administration) | `getStudioReviewReport` (support, administration); `decideStudioReviewReport` (administration) |
| `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | `listStudioIntentReports` (support, administration) | `getStudioIntent` (support, administration); `previewStudioIntentRemoval` (support, administration); `removeStudioIntent` (administration); `dismissStudioIntentReports` (administration) |
| `/litiges` | `/assistance/comptes` | FS-09 | 6 | `searchStudioAccounts` (support, administration) | `createStudioSupportCase` (support, administration); `openStudioAccount` (support, administration) |
| `/litiges/comptes/<access>`, `/litiges/comptes/<access>/recuperation`, `/litiges/comptes/<access>/suppression` | `/assistance/comptes/<access>`, `/assistance/comptes/<access>/recuperation`, `/assistance/comptes/<access>/suppression` | FS-09 | 6 | `getStudioAccount` (support, administration) | `revokeStudioAccountSessions` (support, administration); `recordStudioAccountRequest` (support, administration) |
| `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | `listStudioLocalities` (administration, support) | `previewGeographyChange` (administration); `applyGeographyChange` (administration); `listGeographyChanges` (administration, support) |
| `/parametres/droits` | `/reglages/equipe` | FS-13 | 7 | `listStudioStaff` (administration) | none |
| `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/nouveau`, `/reglages/fonctions/historique` | FS-13 | 7 | `listFeatureSwitches` (administration) | `listStudioShops` (administration); `previewFeatureSwitch` (administration); `applyFeatureSwitch` (administration); `listFeatureSwitchChanges` (administration) |
| none | `/reglages/ia` | FS-13 | 1, 7 | none: a short list of its pages, each for its roles | none |
| `/parametres/ia/modeles` | `/reglages/ia/modeles` | FS-13 | 7 | `getStudioAiModels` (administration) | none |
| `/parametres/ia/budget` | `/reglages/ia/budget` | FS-13 | 7 | `getStudioAiBudget` (administration, finances) | none |
| `/marches/usage-ia` | `/reglages/ia/usage` | FS-13 | 7 | `getStudioAiUsage` (administration, finances) | none |
| none | `/reglages/ia/service` | FS-13 | after 7 (`docs/plans/stage-6-service-page.md`) | `getStudioServiceHealth` (administration) | none |
| none | `/assistance`, `/assistance/signalements` | FS-08 to FS-10 | 1 | none: each leads to the first of its pages the roles can read | none |
| `/parametres` | `/reglages` | FS-13 | 1 | none: the same | none |
| `/deconnexion` | `/deconnexion` | FS-00 | none | the session's own end | `signOut` |
| `/rubrique` | none | FS-00 | 1 | none: it answered the pages' list on a phone, which becomes a list of links | none |

## 2. Every state

One row per state of the inventory, in its order. A state keeps its name, its fixture and its test; what changes is the page around it. "Not built" states belong to a later stage, and their place is only reserved here: nothing of them shows in the menu.

| State | Name in the inventory | Page now | Page then | Family | Slice | Status today | Test |
|---|---|---|---|---|---|---|---|
| S01 / Connexion | `S01-connexion` | `/connexion` | `/connexion` | FS-00 | 1 | built | `signin.spec.ts` |
| S01 / Bureau | `S01-bureau` | `/` | `/a-traiter` | FS-01 | 1 | built | `overview.spec.ts` |
| S01 / Bureau / files de Litiges | `S01-bureau-files-litiges` | `/` | `/a-traiter` | FS-01 | 1 | built | `overview.spec.ts` |
| S01 / Connexion / Numéro | `S01-connexion-numero` | `/connexion` | `/connexion` | FS-00 | 1 | built | `signin.spec.ts` |
| S01 / Connexion / Code | `S01-connexion-code` | `/connexion` | `/connexion` | FS-00 | 1 | built | `signin.spec.ts` |
| S01 / Connexion / Enrôlement | `S01-connexion-enrolement` | `/connexion` | `/connexion` | FS-00 | 1 | built | `signin.spec.ts` |
| S01 / Connexion / Compte bloqué | `S01-connexion-compte-bloque` | `/connexion` | `/connexion` | FS-00 | 1 | built | `signin.spec.ts` |
| S01 / Connexion / Accès refusé | `S01-connexion-acces-refuse` | `/connexion` | `/connexion` | FS-00 | 1 | built | `signin.spec.ts` |
| S01 / Activer une zone | `S01-activer-une-zone` | `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | built | `geography.spec.ts` |
| S01 / Désactiver | `S01-desactiver` | `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | built | `geography.spec.ts` |
| S01 / Localités et zones | `S01-localites-et-zones` | `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | built | `geography.spec.ts` |
| S01 / Activer une localité | `S01-activer-une-localite` | `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | built | `geography.spec.ts` |
| S01 / Désactiver une localité | `S01-desactiver-une-localite` | `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | built | `geography.spec.ts` |
| S01 / Aperçu périmé | `S01-apercu-perime` | `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | built | `geography.spec.ts` |
| S01 / Changement appliqué | `S01-changement-applique` | `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | built | `geography.spec.ts` |
| S01 / Historique | `S01-historique` | `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | built | `geography.spec.ts` |
| S01 / Bureau / budget IA | `S01-bureau-budget-ia` | `/` | `/a-traiter` | FS-01 | 1 | built | `ai.spec.ts` |
| S01 / Bureau / retard | `S01-bureau-retard` | none | `/a-traiter` | FS-01 | after 7 | built | `service.spec.ts` |
| S01 / Connexion interrompue | `S01-connexion-interrompue` | none | every page with a form, and `/connexion` | FS-00 | 8 | built | `connection.spec.ts` |
| S01 / Studio mis à jour | `S01-studio-mis-a-jour` | none | the same | FS-00 | 8 | built | `connection.spec.ts` |
| S01 / Page en panne | `S01-page-en-panne` | none | every page | FS-00 | 8 | built | `connection.spec.ts` |
| S02 / Variantes manquantes | `S02-variantes-manquantes` | `/catalogue` | `/catalogue` | FS-02, FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Fusion | `S02-fusion` | `/catalogue/fusion` | `/catalogue/fusion` | FS-04 | 4 | built | `catalog.spec.ts` |
| S02 / Choisir la cible | `S02-choisir-la-cible` | `/catalogue/fusion` | `/catalogue/fusion` | FS-04 | 4 | built | `catalog.spec.ts` |
| S02 / Proposition | `S02-proposition` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Proposition / échanges | `S02-proposition-echanges` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Proposition / sans consentement | `S02-proposition-sans-consentement` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Proposition / en attente de la boutique | `S02-proposition-en-attente-de-la-boutique` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Proposition retirée | `S02-proposition-retiree` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Proposition approuvée / non inscrite | `S02-proposition-non-inscrite` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Proposition / sans version | `S02-proposition-sans-version` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `catalog.spec.ts` |
| S02 / Approbation | `S02-approbation` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Demande envoyée | `S02-demande-envoyee` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Version modifiée | `S02-version-modifiee` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Variante refusée | `S02-variante-refusee` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Approbation / variante préparée | `S02-approbation-preparee` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `proposal-editor.spec.ts` |
| S02 / Suggestion | `S02-suggestion` | `/catalogue/suggestions/<id>` | `/catalogue/suggestions/<id>` | FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Suggestion résolue | `S02-suggestion-resolue` | `/catalogue/suggestions/<id>` | `/catalogue/suggestions/<id>` | FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Suggestion / Résolution | `S02-suggestion-resolution` | `/catalogue/suggestions/<id>` | `/catalogue/suggestions/<id>` | FS-03 | 3 | built | `suggestion-decisions.spec.ts` |
| S02 / Suggestion / Précision | `S02-suggestion-precision` | `/catalogue/suggestions/<id>` | `/catalogue/suggestions/<id>` | FS-03 | 3 | built | `suggestion-decisions.spec.ts` |
| S02 / Suggestion / Refus | `S02-suggestion-refus` | `/catalogue/suggestions/<id>` | `/catalogue/suggestions/<id>` | FS-03 | 3 | built | `suggestion-decisions.spec.ts` |
| S02 / Suggestion / Décision enregistrée | `S02-suggestion-decision-enregistree` | `/catalogue/suggestions/<id>` | `/catalogue/suggestions/<id>` | FS-03 | 3 | built | `suggestion-decisions.spec.ts` |
| S02 / Suggestion modifiée | `S02-suggestion-modifiee` | `/catalogue/suggestions/<id>` | `/catalogue/suggestions/<id>` | FS-03 | 3 | built | `suggestion-decisions.spec.ts` |
| S02 / Suggestion déjà décidée | `S02-suggestion-deja-decidee` | `/catalogue/suggestions/<id>` | `/catalogue/suggestions/<id>` | FS-03 | 3 | built | `suggestion-decisions.spec.ts` |
| S02 / Proposition / vérification | `S02-proposition-verification` | none | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Refus avec motif | `S02-refus-avec-motif` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Fusion bloquée | `S02-fusion-bloquee` | `/catalogue/fusion` | `/catalogue/fusion` | FS-04 | 4 | built | `catalog.spec.ts` |
| S02 / Fusion faite | `S02-fusion-faite` | `/catalogue/fusion` | `/catalogue/fusion` | FS-04 | 4 | built | `catalog.spec.ts` |
| S02 / File vide | `S02-file-vide` | `/catalogue` | `/catalogue` | FS-02, FS-03 | 3 | built | `submissions.spec.ts` |
| S02 / Ajout | `S02-ajout` | retired | retired | none | none | retired | none |
| S02 / Déjà au catalogue | `S02-deja-au-catalogue` | retired | retired | none | none | retired | none |
| S02 / Rattachement | `S02-rattachement` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Décision enregistrée | `S02-decision-enregistree` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Déjà décidée | `S02-deja-decidee` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Aperçu périmé | `S02-fusion-perimee` | `/catalogue/fusion` | `/catalogue/fusion` | FS-04 | 4 | built | `catalog.spec.ts` |
| S02 / Catalogue | `S02-catalogue` | `/catalogue/produits` | `/catalogue/produits` | FS-04 | 4 | built | `entries.spec.ts` |
| S02 / Famille | `S02-famille` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `entries.spec.ts` |
| S02 / Variante | `S02-variante` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `entries.spec.ts` |
| S02 / Variante / modifier | `S02-variante-modifier` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>/modifier` | FS-04 | 4 | built | `editor.spec.ts` |
| S02 / Nouveau produit | `S02-nouveau-produit` | `/catalogue/produits/nouvelle-famille` | `/catalogue/produits/nouveau` | FS-04 | 4 | built | `editor.spec.ts` |
| S02 / Nouvelle famille | `S02-nouvelle-famille` | `/catalogue/produits/nouvelle-famille` | `/catalogue/produits/nouvelle-famille` | FS-04 | 4 | built | `editor.spec.ts` |
| S02 / Nouvelle variante | `S02-nouvelle-variante` | `/catalogue/produits/nouvelle-variante` | `/catalogue/produits/nouvelle-variante` | FS-04 | 4 | built | `editor.spec.ts` |
| S02 / Nouvelle variante / Famille | `S02-nouvelle-variante-famille` | `/catalogue/produits/nouvelle-variante` | `/catalogue/produits/nouvelle-variante` | FS-04 | 4 | built | `proposal-editor.spec.ts` |
| S02 / Nouvelle variante / Proposition | `S02-nouvelle-variante-proposition` | `/catalogue/produits/nouvelle-variante` | `/catalogue/produits/nouvelle-variante` | FS-04 | 4 | built | `proposal-editor.spec.ts` |
| S02 / Variante / Proposition | `S02-variante-proposition` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `proposal-editor.spec.ts` |
| S02 / Brouillon enregistré | `S02-brouillon-enregistre` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `editor.spec.ts` |
| S02 / Champ refusé | `S02-champ-refuse` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>/modifier` | FS-04 | 4 | built | `editor.spec.ts` |
| S02 / Modifiée entre-temps | `S02-modifiee-entre-temps` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>/modifier` | FS-04 | 4 | built | `editor.spec.ts` |
| S02 / Vérifications | `S02-verifications` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `entries.spec.ts` |
| S02 / Aperçu mobile | `S02-apercu-mobile` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `entries.spec.ts` |
| S02 / Publication enregistrée | `S02-publication-enregistree` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `entries.spec.ts` |
| S02 / Publication / déjà au catalogue | `S02-publication-deja-au-catalogue` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `entries.spec.ts` |
| S02 / Publication / nom refusé | `S02-publication-nom-refuse` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `entries.spec.ts` |
| S02 / Vérifications changées | `S02-verifications-changees` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `entries.spec.ts` |
| S02 / Archivage | `S02-archivage` | `/catalogue/produits/<id>/archiver` | `/catalogue/produits/<id>/archiver` | FS-04 | 4 | built | `archive.spec.ts` |
| S02 / Archivage périmé | `S02-archivage-perime` | `/catalogue/produits/<id>/archiver` | `/catalogue/produits/<id>/archiver` | FS-04 | 4 | built | `archive.spec.ts` |
| S02 / Entrée archivée | `S02-entree-archivee` | `/catalogue/produits/<id>/archiver` | `/catalogue/produits/<id>/archiver` | FS-04 | 4 | built | `archive.spec.ts` |
| S02 / Archivage sans réponse | `S02-archivage-sans-reponse` | `/catalogue/produits/<id>/archiver` | `/catalogue/produits/<id>/archiver` | FS-04 | 4 | built | `archive.spec.ts` |
| S02 / Archivage aperçu indisponible | `S02-archivage-apercu-indisponible` | `/catalogue/produits/<id>/archiver` | `/catalogue/produits/<id>/archiver` | FS-04 | 4 | built | `archive.spec.ts` |
| S02 / Archivage impossible | `S02-archivage-impossible` | `/catalogue/produits/<id>/archiver` | `/catalogue/produits/<id>/archiver` | FS-04 | 4 | built | `archive.spec.ts` |
| S02 / Schémas de catégorie | `S02-schemas-de-categorie` | `/catalogue/schemas`, `/catalogue/schemas/<id>`, `/catalogue/schemas/<id>/brouillon`, `/catalogue/schemas/nouvelle` | the same | FS-05 | 5a | built | `schemas.spec.ts` |
| S02 / Brouillon du schéma | `S02-schema-brouillon` | `/catalogue/schemas`, `/catalogue/schemas/<id>`, `/catalogue/schemas/<id>/brouillon`, `/catalogue/schemas/nouvelle` | the same | FS-05 | 5a | built | `schemas.spec.ts` |
| S02 / Schéma champ refusé | `S02-schema-champ-refuse` | `/catalogue/schemas`, `/catalogue/schemas/<id>`, `/catalogue/schemas/<id>/brouillon`, `/catalogue/schemas/nouvelle` | the same | FS-05 | 5a | built | `schemas.spec.ts` |
| S02 / Schéma modifié entre-temps | `S02-schema-modifie-entre-temps` | `/catalogue/schemas`, `/catalogue/schemas/<id>`, `/catalogue/schemas/<id>/brouillon`, `/catalogue/schemas/nouvelle` | the same | FS-05 | 5a | built | `schemas.spec.ts` |
| S02 / Schéma sans réponse | `S02-schema-sans-reponse` | `/catalogue/schemas`, `/catalogue/schemas/<id>`, `/catalogue/schemas/<id>/brouillon`, `/catalogue/schemas/nouvelle` | the same | FS-05 | 5a | built | `schemas.spec.ts` |
| S02 / Schéma déjà publié | `S02-schema-deja-publie` | `/catalogue/schemas`, `/catalogue/schemas/<id>`, `/catalogue/schemas/<id>/brouillon`, `/catalogue/schemas/nouvelle` | the same | FS-05 | 5a | built | `schemas.spec.ts` |
| S02 / Nouvelle catégorie | `S02-nouvelle-categorie` | `/catalogue/schemas`, `/catalogue/schemas/<id>`, `/catalogue/schemas/<id>/brouillon`, `/catalogue/schemas/nouvelle` | the same | FS-05 | 5a | built | `schemas.spec.ts` |
| S02 / Arbre vide | `S02-schemas-vide` | `/catalogue/schemas`, `/catalogue/schemas/<id>`, `/catalogue/schemas/<id>/brouillon`, `/catalogue/schemas/nouvelle` | the same | FS-05 | 5a | built | `schemas.spec.ts` |
| S02 / Types de boutique | `S02-types-de-boutique` | `/catalogue/types`, `/catalogue/types/nouveau` | the same, with `/catalogue/types/<id>` and `/catalogue/types/<id>/modifier` | FS-05 | 5a | built | `shop-types.spec.ts` |
| S02 / Nouveau type de boutique | `S02-nouveau-type` | `/catalogue/types`, `/catalogue/types/nouveau` | the same, with `/catalogue/types/<id>` and `/catalogue/types/<id>/modifier` | FS-05 | 5a | built | `shop-types.spec.ts` |
| S02 / Photothèque | `S02-phototheque` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Approbation d'une photo | `S02-approbation-d-une-photo` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Photo retirée | `S02-photo-retiree` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Photothèque / vide | `S02-phototheque-vide` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Photothèque / aucun résultat | `S02-phototheque-aucun-resultat` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Ajouter une photo | `S02-ajouter-une-photo` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Ajouter une photo / interrompue | `S02-ajouter-une-photo-interrompue` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Photo / vérification | `S02-photo-verification` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Photo / fichier refusé | `S02-photo-fichier-refuse` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Photo approuvée | `S02-photo-approuvee` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Photo refusée | `S02-photo-refusee` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Photo retirée / fiche | `S02-photo-retiree-fiche` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Approbation d'une photo / conflit | `S02-approbation-d-une-photo-conflit` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Approbation d'une photo / original indisponible | `S02-photo-original-indisponible` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Retirer une image | `S02-retirer-une-image` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Retirer une image / sans réponse | `S02-retrait-sans-reponse` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Retirer une image / remplacement refusé | `S02-retrait-remplacement-refuse` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Image déjà retirée | `S02-image-deja-retiree` | `/catalogue/photos`, `/catalogue/photos/<id>`, `/catalogue/photos/<id>/retirer`, `/catalogue/photos/nouvelle` | the same | FS-05 | 5a | built | `photos.spec.ts` |
| S02 / Variante / image | `S02-variante-image` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>/modifier` | FS-04 | 4 | built | `editor.spec.ts` |
| S02 / Informations demandées | `S02-informations-demandees` | `/catalogue/<id>` | `/catalogue/<id>` | FS-03 | 3 | built | `decisions.spec.ts` |
| S02 / Vocabulaire | `S02-vocabulaire` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary.spec.ts` |
| S02 / Vocabulaire / Vide | `S02-vocabulaire-vide` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary.spec.ts` |
| S02 / Vocabulaire / Nouveau terme | `S02-vocabulaire-nouveau-terme` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary-terms.spec.ts` |
| S02 / Vocabulaire / Conflit | `S02-vocabulaire-conflit` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary-terms.spec.ts` |
| S02 / Vocabulaire / Nouveau terme / incomplet | `S02-vocabulaire-nouveau-terme-incomplet` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary-terms.spec.ts` |
| S02 / Vocabulaire / Nouveau terme / phrase à clarifier | `S02-vocabulaire-nouveau-terme-clarifier` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary-terms.spec.ts` |
| S02 / Vocabulaire / Création sans réponse | `S02-vocabulaire-creation-sans-reponse` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary-terms.spec.ts` |
| S02 / Vocabulaire / Terme créé | `S02-vocabulaire-terme-cree` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary-terms.spec.ts` |
| S02 / Vocabulaire / Modifier | `S02-vocabulaire-modifier` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary-terms.spec.ts` |
| S02 / Vocabulaire / Modifier / changé entre-temps | `S02-vocabulaire-modifier-change` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary-terms.spec.ts` |
| S02 / Vocabulaire / Terme | `S02-vocabulaire-terme` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary.spec.ts` |
| S02 / Vocabulaire / Terme retiré | `S02-vocabulaire-terme-retire` | `/catalogue/vocabulaire`, `/catalogue/vocabulaire/<id>`, `/catalogue/vocabulaire/<id>/modifier`, `/catalogue/vocabulaire/nouveau` | the same | FS-06 | 5b | built | `vocabulary.spec.ts` |
| S02 / Indexation | `S02-indexation` | `/catalogue/indexation`, `/catalogue/indexation/<id>` | `/reglages/ia/indexation`, `/reglages/ia/indexation/<id>` (since ADR-073) | FS-06 | 5b | built | `indexing.spec.ts` |
| S02 / Indexation / Échec | `S02-indexation-echec` | `/catalogue/indexation`, `/catalogue/indexation/<id>` | `/reglages/ia/indexation`, `/reglages/ia/indexation/<id>` (since ADR-073) | FS-06 | 5b | built | `indexing.spec.ts` |
| S02 / Indexation / Suspendue | `S02-indexation-suspendue` | `/catalogue/indexation`, `/catalogue/indexation/<id>` | `/reglages/ia/indexation`, `/reglages/ia/indexation/<id>` (since ADR-073) | FS-06 | 5b | built | `indexing.spec.ts` |
| S02 / Entrée / Indexation | `S02-entree-indexation` | `/catalogue/produits/<id>` | `/catalogue/produits/<id>` | FS-04 | 4 | built | `indexing.spec.ts` |
| S02 / Recherche et indexation | `S02-recherche-et-indexation` | none | `/catalogue/recherche` | FS-06 | 1 | built | `navigation.spec.ts` |
| S03 / File | `S03-file` | `/boutiques` | `/boutiques` | FS-02, FS-07 | 3 | built | `shops.spec.ts` |
| S03 / Dossier | `S03-dossier` | `/boutiques/<id>` | `/boutiques/<id>` | FS-07 | 3 | built | `verification.spec.ts` |
| S03 / Boutique vérifiée | `S03-boutique-verifiee` | none | `/boutiques/<id>` | FS-07 | shops | built | `shops.spec.ts` |
| S03 / Produits d'une boutique | `S03-produits-boutique` | none | `/boutiques/<id>/produits/<branch's id>` | FS-07 | shops | built | `shops.spec.ts` |
| S03 / Correction demandée | `S03-correction-demandee` | `/boutiques/<id>` | `/boutiques/<id>` | FS-07 | 3 | built | `verification.spec.ts` |
| S03 / Décision | `S03-decision` | `/boutiques/<id>` | `/boutiques/<id>` | FS-07 | 3 | built | `verification.spec.ts` |
| S03 / File filtrée | `S03-file-filtree` | `/boutiques` | `/boutiques` | FS-02, FS-07 | 3 | built | `shops.spec.ts` |
| S03 / Motif d'ouverture | `S03-motif-d-ouverture` | `/boutiques/<id>` | `/boutiques/<id>` | FS-07 | 3 | built | `verification.spec.ts` |
| S03 / Document protégé | `S03-document-protege` | `/boutiques/<id>` | `/boutiques/<id>` | FS-07 | 3 | built | `verification.spec.ts` |
| S03 / Lien expiré | `S03-lien-expire` | `/boutiques/<id>` | `/boutiques/<id>` | FS-07 | 3 | built | `verification.spec.ts` |
| S03 / Refuser | `S03-refuser` | `/boutiques/<id>` | `/boutiques/<id>` | FS-07 | 3 | built | `verification.spec.ts` |
| S03 / Décision enregistrée | `S03-decision-enregistree` | `/boutiques/<id>` | `/boutiques/<id>` | FS-07 | 3 | built | `verification.spec.ts` |
| S03 / Conflit de version | `S03-conflit-de-version` | `/boutiques/<id>` | `/boutiques/<id>` | FS-07 | 3 | built | `verification.spec.ts` |
| S04 / Recherche masquée | `S04-recherche-masquee` | `/litiges` | `/assistance/comptes` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Motif d'accès | `S04-motif-d-acces` | `/litiges` | `/assistance/comptes` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Récupération ou suppression | `S04-recuperation-ou-suppression` | `/litiges/comptes/<access>`, `/litiges/comptes/<access>/recuperation`, `/litiges/comptes/<access>/suppression` | `/assistance/comptes/<access>`, `/assistance/comptes/<access>/recuperation`, `/assistance/comptes/<access>/suppression` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Aucun compte trouvé | `S04-aucun-compte-trouve` | `/litiges` | `/assistance/comptes` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Compte | `S04-compte` | `/litiges/comptes/<access>`, `/litiges/comptes/<access>/recuperation`, `/litiges/comptes/<access>/suppression` | `/assistance/comptes/<access>`, `/assistance/comptes/<access>/recuperation`, `/assistance/comptes/<access>/suppression` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Demande traitée | `S04-demande-traitee` | `/litiges/comptes/<access>`, `/litiges/comptes/<access>/recuperation`, `/litiges/comptes/<access>/suppression` | `/assistance/comptes/<access>`, `/assistance/comptes/<access>/recuperation`, `/assistance/comptes/<access>/suppression` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Accès terminé | `S04-acces-termine` | `/litiges/comptes/<access>`, `/litiges/comptes/<access>/recuperation`, `/litiges/comptes/<access>/suppression` | `/assistance/comptes/<access>`, `/assistance/comptes/<access>/recuperation`, `/assistance/comptes/<access>/suppression` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Suppression | `S04-suppression` | `/litiges/comptes/<access>`, `/litiges/comptes/<access>/recuperation`, `/litiges/comptes/<access>/suppression` | `/assistance/comptes/<access>`, `/assistance/comptes/<access>/recuperation`, `/assistance/comptes/<access>/suppression` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Avis signalés | `S04-avis-signales` | `/litiges/avis`, `/litiges/avis/<id>` | `/assistance/signalements/avis`, `/assistance/signalements/avis/<id>` | FS-10 | 6 | built | `reviews.spec.ts` |
| S04 / Avis signalé | `S04-avis-signale` | `/litiges/avis`, `/litiges/avis/<id>` | `/assistance/signalements/avis`, `/assistance/signalements/avis/<id>` | FS-10 | 6 | built | `reviews.spec.ts` |
| S04 / Avis signalé / décidé | `S04-avis-signale-decide` | `/litiges/avis`, `/litiges/avis/<id>` | `/assistance/signalements/avis`, `/assistance/signalements/avis/<id>` | FS-10 | 6 | built | `reviews.spec.ts` |
| S04 / Avis signalé / support | `S04-avis-signale-support` | `/litiges/avis`, `/litiges/avis/<id>` | `/assistance/signalements/avis`, `/assistance/signalements/avis/<id>` | FS-10 | 6 | built | `reviews.spec.ts` |
| S04 / Avis signalé / déjà décidé | `S04-avis-signale-deja-decide` | `/litiges/avis`, `/litiges/avis/<id>` | `/assistance/signalements/avis`, `/assistance/signalements/avis/<id>` | FS-10 | 6 | built | `reviews.spec.ts` |
| S04 / Avis signalé / décision peut-être enregistrée | `S04-avis-signale-decision-peut-etre-enregistree` | `/litiges/avis`, `/litiges/avis/<id>` | `/assistance/signalements/avis`, `/assistance/signalements/avis/<id>` | FS-10 | 6 | built | `reviews.spec.ts` |
| S04 / Dossiers | `S04-dossiers` | `/litiges/dossiers` | `/assistance/dossiers` | FS-02, FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossiers / vide | `S04-dossiers-vide` | `/litiges/dossiers` | `/assistance/dossiers` | FS-02, FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossiers / aucun résultat | `S04-dossiers-aucun-resultat` | `/litiges/dossiers` | `/assistance/dossiers` | FS-02, FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier | `S04-dossier` | `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier / vérification | `S04-dossier-verification` | none | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier / support | `S04-dossier-support` | `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier / ouvert par l'équipe | `S04-dossier-ouvert-par-l-equipe` | `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier / résolu | `S04-dossier-resolu` | `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier / recours | `S04-dossier-recours` | `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier / a changé | `S04-dossier-a-change` | `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier / action peut-être faite | `S04-dossier-action-peut-etre-faite` | `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier / action refusée | `S04-dossier-action-refusee` | `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Dossier / introuvable après une action | `S04-dossier-introuvable-action` | `/litiges/dossiers/<id>` | `/assistance/dossiers/<id>` | FS-08 | 2 | built | `cases.spec.ts` |
| S04 / Recherche masquée / limite atteinte | `S04-recherche-limitee` | `/litiges` | `/assistance/comptes` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Motif d'accès / propre compte | `S04-motif-propre-compte` | `/litiges` | `/assistance/comptes` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Motif d'accès / propre compte / dossier | `S04-motif-propre-compte-dossier` | `/litiges` | `/assistance/comptes` | FS-09 | 6 | built | `support.spec.ts` |
| S04 / Messages signalés | `S04-messages-signales` | `/litiges/messages` | `/assistance/signalements/messages` | FS-02, FS-10 | 2 | built | `messages.spec.ts` |
| S04 / Messages signalés / vide | `S04-messages-signales-vide` | `/litiges/messages` | `/assistance/signalements/messages` | FS-02, FS-10 | 2 | built | `messages.spec.ts` |
| S04 / Message signalé | `S04-message-signale` | `/litiges/messages/<id>` | `/assistance/signalements/messages/<id>` | FS-10 | 2 | built | `messages.spec.ts` |
| S04 / Message signalé / vérification | `S04-message-signale-verification` | none | `/assistance/signalements/messages/<id>` | FS-10 | 2 | built | `messages.spec.ts` |
| S04 / Message signalé / décidé | `S04-message-signale-decide` | `/litiges/messages/<id>` | `/assistance/signalements/messages/<id>` | FS-10 | 2 | built | `messages.spec.ts` |
| S04 / Message signalé / décision peut-être enregistrée | `S04-message-signale-peut-etre-enregistree` | `/litiges/messages/<id>` | `/assistance/signalements/messages/<id>` | FS-10 | 2 | built | `messages.spec.ts` |
| S04 / Message signalé / support | `S04-message-signale-support` | `/litiges/messages/<id>` | `/assistance/signalements/messages/<id>` | FS-10 | 2 | built | `messages.spec.ts` |
| S05 / Demandes | `S05-demandes` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Demande | `S05-demande` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Décision enregistrée | `S05-decision-enregistree` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Demande / dossier | `S05-demande-dossier` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Demande / classement | `S05-demande-classement` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Décision enregistrée / classement | `S05-decision-enregistree-classement` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Demande / retrait peut-être fait | `S05-demande-retrait-sans-reponse` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Demande / aperçu périmé | `S05-demande-apercu-perime` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Demande / changée | `S05-demande-changee` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Demande / support | `S05-demande-support` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Demande / retirée | `S05-demande-retiree` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Demande / rien à décider | `S05-demande-rien-a-decider` | `/demandes`, `/demandes/<id>` | `/assistance/signalements/demandes`, `/assistance/signalements/demandes/<id>` | FS-10 | 6 | built | `moderation.spec.ts` |
| S05 / Prix du jour | `S05-prix-du-jour` | none before | `/assistance/marche/prix-du-jour` | FS-11 | Stage 3 | built | `price-checks.spec.ts` |
| S05 / Plans d'achat | `S05-plans-d-achat` | not built | Assistance → Signalements, « Plans » | FS-10 | Stage 7 | spec only | none |
| S06 / Édition | `S06-edition` | none before | `/assistance/marche/plans-offre`, `/assistance/marche/plans-offre/<id>` | FS-11 | Stage 6 | built | `plans.spec.ts` |
| S06 / Liste de clôture | `S06-liste-de-cloture` | none before | `/assistance/marche/plans-offre`, `/assistance/marche/plans-offre/<id>` | FS-11 | Stage 6 | built | `plans.spec.ts` |
| S06 / Suspension | `S06-suspension` | none before | `/assistance/marche/plans-offre/<id>/arreter`, `…/reprendre`, `…/annuler` | FS-11 | Stage 6 | built | `plan-acts.spec.ts` |
| S07 / Dossier | `S07-dossier` | none before | `/assistance/dossiers/<id>` | FS-08, FS-12 | Stage 4 | built | `cases-money.spec.ts` |
| S07 / Règlement bloqué | `S07-reglement-bloque` | none before | `/assistance/dossiers/<id>` | FS-08, FS-12 | Stage 4 | built | `cases-money.spec.ts` |
| S07 / Recours | `S07-recours` | none before | `/assistance/dossiers/<id>` | FS-08, FS-12 | Stage 4 | built | `cases-money.spec.ts` |
| S08 / Audience | `S08-audience` | not built | Réglages → Fonctions et notifications | FS-13, FS-14 | Stage 8 | spec only | none |
| S08 / Confirmation | `S08-confirmation` | not built | Réglages → Fonctions et notifications | FS-13, FS-14 | Stage 8 | spec only | none |
| S09 / Recherche | `S09-recherche` | none before | `/finances/paiements` (« Paiements », studio's « Transactions ») | FS-12 | Stage 4 | built | `payments.spec.ts` |
| S09 / Débit sans place | `S09-debit-sans-place` | none before | `/finances/paiements/<id>` | FS-12 | Stage 4 | built | `payments.spec.ts` |
| S10 / Remboursement / Bureau | `S10-remboursement-bureau` | none before | `/finances/remboursements/<id>` | FS-12 | Stage 4 | built | `refunds.spec.ts` |
| S10 / Remboursement / Étroit | `S10-remboursement-etroit` | none before | `/finances/remboursements/<id>` | FS-12 | Stage 4 | built | `refunds.spec.ts` |
| S10 / Remboursement / Prestataire injoignable | `S10-remboursement-prestataire-injoignable` | none before | `/finances/remboursements/<id>` | FS-12 | Stage 4 | built | `refunds.spec.ts` |
| S11 / Lot | `S11-lot` | not built | Finances → Versements | FS-12 | Stage 4 | spec only | none |
| S11 / Approbation | `S11-approbation` | not built | Finances → Versements | FS-12 | Stage 4 | spec only | none |
| S12 / Écarts | `S12-ecarts` | not built | Finances → Rapprochement | FS-12 | Stage 4 | spec only | none |
| S12 / Ajustement | `S12-ajustement` | not built | Finances → Rapprochement | FS-12 | Stage 4 | spec only | none |
| S13 / Indicateurs | `S13-indicateurs` | not built | Réglages, « permitted business settings » | FS-13 | Stage 8 | spec only | none |
| S13 / Abonnements | `S13-abonnements` | not built | Réglages, « permitted business settings » | FS-13 | Stage 8 | spec only | none |
| S13 / IA / Vue d'ensemble | `S13-ia-vue-d-ensemble` | `/marches/usage-ia` | `/reglages/ia/usage` | FS-13 | 7 | built | `ai-usage.spec.ts` |
| S13 / IA / Vue d'ensemble / Vide | `S13-ia-vue-d-ensemble-vide` | `/marches/usage-ia` | `/reglages/ia/usage` | FS-13 | 7 | built | `ai-usage.spec.ts` |
| S13 / IA / Vue d'ensemble / Adaptateur de test | `S13-ia-vue-d-ensemble-adaptateur-de-test` | `/marches/usage-ia` | `/reglages/ia/usage` | FS-13 | 7 | built | `ai-usage.spec.ts` |
| S13 / Recherches sans résultat | `S13-recherches-sans-resultat` | `/marches/recherches-sans-resultat` | `/catalogue/recherches-sans-resultat` | FS-06 | 5b | built | `ai-usage.spec.ts` |
| S13 / Recherches sans résultat / Vide | `S13-recherches-sans-resultat-vide` | `/marches/recherches-sans-resultat` | `/catalogue/recherches-sans-resultat` | FS-06 | 5b | built | `ai-usage.spec.ts` |
| S13 / Catalogue et demande | `S13-catalogue-et-demande` | `/marches/catalogue-et-demande` | `/catalogue/demande` | FS-06 | 5b | built | `ai-usage.spec.ts` |
| S14 / Droits | `S14-droits` | `/parametres/droits` | `/reglages/equipe` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Interrupteurs | `S14-interrupteurs` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Historique | `S14-historique` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Aperçu d'un interrupteur | `S14-apercu-d-un-interrupteur` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Aperçu périmé | `S14-apercu-perime` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Déjà en place | `S14-deja-en-place` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Activation bloquée | `S14-activation-bloquee` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Interrupteur modifié | `S14-interrupteur-modifie` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Réservé aux administrateurs | `S14-reserve-aux-administrateurs` | `/geographie`, `/geographie/historique` | `/reglages/localites`, `/reglages/localites/historique` | FS-13 | 7 | built | `geography.spec.ts` |
| S14 / Nouvel interrupteur | `S14-nouvel-interrupteur` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions/nouveau` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Nouvel interrupteur · commerce | `S14-nouvel-interrupteur-commerce` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions/nouveau` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Aucun interrupteur | `S14-aucun-interrupteur` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `switches.spec.ts` |
| S14 / Interrupteurs / IA | `S14-interrupteurs-ia` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `ai-switches.spec.ts` |
| S14 / Interrupteurs / IA / Aperçu | `S14-interrupteurs-ia-apercu` | `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` | `/reglages/fonctions`, `/reglages/fonctions/historique` | FS-13 | 7 | built | `ai-switches.spec.ts` |
| S14 / IA / Modèles et consignes | `S14-ia-modeles-et-consignes` | `/parametres/ia/modeles` | `/reglages/ia/modeles` | FS-13 | 7 | built | `ai.spec.ts` |
| S14 / IA / Modèles et consignes / Adaptateur de test | `S14-ia-modeles-et-consignes-adaptateur-de-test` | `/parametres/ia/modeles` | `/reglages/ia/modeles` | FS-13 | 7 | built | `ai.spec.ts` |
| S14 / IA / Budget | `S14-ia-budget` | `/parametres/ia/budget` | `/reglages/ia/budget` | FS-13 | 7 | built | `ai.spec.ts` |
| S14 / IA / Budget atteint | `S14-ia-budget-atteint` | `/parametres/ia/budget` | `/reglages/ia/budget` | FS-13 | 7 | built | `ai.spec.ts` |
| S14 / IA et opérations | `S14-ia-et-operations` | none | `/reglages/ia` | FS-13 | 1 | built | `navigation.spec.ts` |
| S14 / Travail automatique | `S14-service` | none | `/reglages/ia/service` | FS-13 | after 7 | built | `service.spec.ts` |
| S14 / Travail automatique / Tout avance | `S14-service-tout-avance` | none | `/reglages/ia/service` | FS-13 | after 7 | built | `service.spec.ts` |
| S14 / Travail automatique / Indisponible | `S14-service-indisponible` | none | `/reglages/ia/service` | FS-13 | after 7 | built | `service.spec.ts` |
| W03 / Fiche | `W03-fiche` | the public site | the public site | FS-15 | none | built | `apps/site/e2e` |
| W03 / Restreinte ou fermée | `W03-restreinte-ou-fermee` | the public site | the public site | FS-15 | none | built | `apps/site/e2e` |
| W03 / Introuvable | `W03-introuvable` | the public site | the public site | FS-15 | none | built | `apps/site/e2e` |
| W03 / Sections vides | `W03-sections-vides` | the public site | the public site | FS-15 | none | built | `apps/site/e2e` |
| W03 / Photos | `W03-photos` | the public site | the public site | FS-15 | none | built | `apps/site/e2e` |
| W03 / Avis indisponibles | `W03-avis-indisponibles` | the public site | the public site | FS-15 | none | built | `apps/site/e2e` |
| W03 / Service indisponible | `W03-indisponible` | the public site | the public site | FS-15 | none | built | `apps/site/e2e` |

**Counts:** 238 rows: S01 17, S02 106, S03 13, S04 37, S05 14, S06 3, S07 3, S08 2, S09 2, S10 3, S11 2, S12 2, S13 8, S14 19, W03 7. Of Studio's 231, 219 are on a page today (slice 1: 11, slice 2: 20, slice 3: 39, slice 4: 32, the shops' slice: 2, slice 5a: 28, slice 5b: 18, slice 6: 29, slice 7: 29, Stage 4's payments: 2, refunds: 3, cases about money: 3, Stage 6's Plans d'offre: 3), 10 belong to a later stage and 2 are retired. The 7 of W03 are the public site's, unchanged (studio §3.2).

## 3. Handoff 4 part 8's 49 states, in its order

The specification asks that these stay traceable (studio §20). A frame at 390, 320 or 200 % is its state's own screenshot at that size.

| # | Frame | Row above | Slice |
|---|---|---|---|
| 1 | S01 / Bureau / files de Litiges | `S01-bureau-files-litiges` | 1 |
| 2 | S01 / Bureau / files de Litiges / 320 | `S01-bureau-files-litiges` | 1 |
| 3 | S01 / Bureau / files de Litiges / 200 % | `S01-bureau-files-litiges` | 1 |
| 4 | S04 / Accès terminé | `S04-acces-termine` | 6 |
| 5 | S04 / Suppression | `S04-suppression` | 6 |
| 6 | S04 / Recherche masquée / limite atteinte | `S04-recherche-limitee` | 6 |
| 7 | S04 / Motif d'accès / propre compte | `S04-motif-propre-compte` | 6 |
| 8 | S04 / Motif d'accès / propre compte / dossier | `S04-motif-propre-compte-dossier` | 6 |
| 9 | S04 / Dossiers | `S04-dossiers` | 2 |
| 10 | S04 / Dossiers / vide | `S04-dossiers-vide` | 2 |
| 11 | S04 / Dossiers / aucun résultat | `S04-dossiers-aucun-resultat` | 2 |
| 12 | S04 / Dossier | `S04-dossier` | 2 |
| 13 | S04 / Dossier / 390 | `S04-dossier` | 2 |
| 14 | S04 / Dossier / support | `S04-dossier-support` | 2 |
| 15 | S04 / Dossier / ouvert par l'équipe | `S04-dossier-ouvert-par-l-equipe` | 2 |
| 16 | S04 / Dossier / résolu | `S04-dossier-resolu` | 2 |
| 17 | S04 / Dossier / recours | `S04-dossier-recours` | 2 |
| 18 | S04 / Dossier / a changé | `S04-dossier-a-change` | 2 |
| 19 | S04 / Dossier / action peut-être faite | `S04-dossier-action-peut-etre-faite` | 2 |
| 20 | S04 / Dossier / action refusée | `S04-dossier-action-refusee` | 2 |
| 21 | S04 / Dossier / introuvable après une action | `S04-dossier-introuvable-action` | 2 |
| 22 | S04 / Avis signalé / décidé | `S04-avis-signale-decide` | 6 |
| 23 | S04 / Avis signalé / support | `S04-avis-signale-support` | 6 |
| 24 | S04 / Avis signalé / déjà décidé | `S04-avis-signale-deja-decide` | 6 |
| 25 | S04 / Avis signalé / décision peut-être enregistrée | `S04-avis-signale-decision-peut-etre-enregistree` | 6 |
| 26 | S04 / Avis signalé / 390 | `S04-avis-signale` | 6 |
| 27 | S04 / Messages signalés | `S04-messages-signales` | 2 |
| 28 | S04 / Messages signalés / vide | `S04-messages-signales-vide` | 2 |
| 29 | S04 / Message signalé | `S04-message-signale` | 2 |
| 30 | S04 / Message signalé / 390 | `S04-message-signale` | 2 |
| 31 | S04 / Message signalé / décidé | `S04-message-signale-decide` | 2 |
| 32 | S04 / Message signalé / décision peut-être enregistrée | `S04-message-signale-peut-etre-enregistree` | 2 |
| 33 | S04 / Message signalé / support | `S04-message-signale-support` | 2 |
| 34 | S05 / Demande / dossier | `S05-demande-dossier` | 6 |
| 35 | S05 / Demande / 390 | `S05-demande` | 6 |
| 36 | S05 / Demande / classement | `S05-demande-classement` | 6 |
| 37 | S05 / Décision enregistrée / classement | `S05-decision-enregistree-classement` | 6 |
| 38 | S05 / Demande / retrait peut-être fait | `S05-demande-retrait-sans-reponse` | 6 |
| 39 | S05 / Demande / aperçu périmé | `S05-demande-apercu-perime` | 6 |
| 40 | S05 / Demande / changée | `S05-demande-changee` | 6 |
| 41 | S05 / Demande / support | `S05-demande-support` | 6 |
| 42 | S05 / Demande / retirée | `S05-demande-retiree` | 6 |
| 43 | S05 / Demande / rien à décider | `S05-demande-rien-a-decider` | 6 |
| 44 | W03 / Fiche / Résumé des avis | `W03-fiche` | none |
| 45 | W03 / Photos | `W03-photos` | none |
| 46 | W03 / Photos / 320 | `W03-photos` | none |
| 47 | W03 / Photos / 200 % | `W03-photos` | none |
| 48 | W03 / Avis indisponibles | `W03-avis-indisponibles` | none |
| 49 | W03 / Service indisponible | `W03-indisponible` | none |
