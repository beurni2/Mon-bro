# Mon Bro — Design handoff 4, partie 2

Founder Studio · Opérations IA · Stage 2A

## Contenu et ordre

Le pack contient les 20 états de bureau demandés et leurs 7 variantes mobiles, soit 27 cadres. Chaque variante « / 390 » suit immédiatement son état de bureau. Les titres exacts figurent dans le manifeste, les signets du PDF et les métadonnées des PNG.

Les cadres de bureau font 1280 × 800 points. Les cadres mobiles font 390 points de large et au moins 844 points de haut, avec défilement vertical lorsque nécessaire. Tous les PNG sont à 2×. Le PDF conserve du texte sélectionnable et des polices incorporées. Les compositions HTML modifiables, Source Sans 3 Regular, Semibold, Bold et la licence OFL sont incluses.

`index.html` ouvre tous les cadres, le PDF et ces notes. `review-patterns.html` montre les variantes complémentaires de lignes d’indexation et le refus d’une activation hors dev, sans ajouter de cadre à l’ordre demandé.

## Place des nouvelles pages

Le placement proposé est conservé. Les sept destinations du rail restent Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges et Paramètres.

| Destination | Navigation secondaire |
| --- | --- |
| Marchés | Vue d’ensemble, Géographie, IA, Recherches sans résultat, Catalogue et demande |
| Paramètres | Interrupteurs, Accès de l’équipe, Modèles et consignes, Budget IA |
| Catalogue | Catalogue, Schémas, Photothèque, Vocabulaire, Indexation |

S13 porte les mesures d’activité sous Marchés. S14 rassemble les configurations d’exploitation sous Paramètres. Le vocabulaire et les jobs restent près des entrées du catalogue. Cette organisation garde les réglages et les mesures accessibles sans ajouter une huitième destination IA au rail.

Sur mobile, le rail devient le bouton Menu. Le sélecteur de page conserve les mêmes rubriques. Les tableaux de mesures et de jobs deviennent des cartes lisibles sans défilement horizontal. Tous les cadres sont des vues déjà authentifiées ; Ben · Administration est le nom de l’opérateur, jamais un identifiant technique.

## Périodes des données synthétiques

Les chiffres ne représentent ni un relevé réel de fournisseur ni une prévision de facturation.

- La vue d’usage illustre le mois civil de novembre 2026, du 1 au 30 novembre : 1 240 requêtes, 248 000 jetons entrants, 49 600 sortants, 41 minutes de transcription, 31 % de cache, médiane 0,9 s, P95 2,4 s, 6 erreurs, 2 rejets et 0,47 $ US.
- Les vues de budget et d’arrêt illustrent décembre 2026. Le plafond et le montant dépensé sont de 25 $ US. Les seuils 50 %, 80 % et 100 % sont franchis le 14 décembre à 10 h, le 16 décembre à 10 h et le 17 décembre à 18 h.
- L’heure serveur de référence est le 18 décembre 2026 à 10:15, UTC. Les appels étant déjà arrêtés depuis la veille, la vue vide « Aujourd’hui » peut ne montrer aucune utilisation.
- La reprise est fournie par le serveur au 1 janvier 2027 à 0 h UTC. Ce n’est pas un délai calculé par l’ordinateur de l’opérateur.

Cette distinction des mois évite de représenter 0,47 $ US comme 100 % d’un budget de 25 $ US. Les dates d’activation et d’audit des modèles sont des dates de fixture, pas l’historique d’un déploiement réel.

Les répartitions par mode et par modèle se rapprochent des mêmes totaux pour les requêtes, jetons, minutes, erreurs, rejets et micro-dollars. Ce sont deux axes de lecture d’une même activité. Les requêtes mises en cache restent attribuées au rôle et au mode configurés ; une requête servie n’est pas nécessairement un appel externe. Les pourcentages et quantiles sont fournis par la fixture serveur, sans moyenne de lignes calculée dans Studio.

L’adaptateur de test a une ligne distincte, 40 requêtes et 0,00 $ US, hors du total de 1 240. Son détail mobile reste explicitement identifié. Il n’appelle aucun prestataire. Les répartitions de coûts sont des montants synthétiques, sans recalcul à partir d’un tarif commercial courant.

## Dollars et compteurs

Les coûts sont exprimés en micro-dollars entiers dans `fixtures.json`. L’affichage seul les formate en dollars US : zéro devient « 0,00 $ US », un coût positif sous un cent devient « moins de 0,01 $ US » et les autres coûts sont arrondis au cent. Le budget entier est affiché « 25 $ US ».

Aucune conversion et aucun montant du marché en F CFA ne figurent dans les vues IA. Les chiffres disposent d’une chasse tabulaire. Les sommes de valeurs déjà arrondies à l’écran ne servent jamais à recalculer un total. Les nombres, ratios, seuils, âges et progressions sont des champs de la fixture serveur ; les seules opérations de présentation sont le groupement des chiffres et le format de monnaie.

## Budget et interrupteurs

F01 ajoute une ligne d’alerte au bureau, sans la transformer en tuile de file. Elle mène au budget. Le canal montré est Studio ; aucun envoi de message, SMS ou courriel n’est créé par ce livrable.

Les quatre workflows IA sont présentés à côté des fonctionnalités existantes : guidage Trouve-moi ça, guidage Mes produits et offre privée, transcription vocale et indexation du catalogue. Leur portée IA est la plateforme. Les clés exactes du contrat restent du côté de l’application ; l’opérateur lit leur nom fonctionnel.

La transcription vocale est désactivée dans la fixture. Les autres interrupteurs sont activés, mais le budget arrête leurs appels. Les colonnes distinguent donc la configuration et la disponibilité effective. L’arrêt budgétaire n’est ni un cinquième interrupteur ni une modification des réglages.

F04 prévisualise une désactivation : effet, éléments conservés, motif et confirmation. La réactivation emploie le même parcours, dans l’autre sens, après un nouvel état confirmé. Elle n’autorise pas d’appel tant que le budget reste atteint. Hors dev, une activation est refusée et ne modifie aucun réglage.

La simulation HTML garde une demande dont la réponse manque dans un état à vérifier. Un second appui ne produit pas une nouvelle commande. Le bouton « Vérifier l’état » résout la fixture locale avant un autre changement. Une prévisualisation périmée bloque la confirmation et demande un nouvel aperçu. Le résultat affiche le nom de l’opérateur, la date et le motif.

Le budget est en lecture seule. Il ne propose ni commande d’augmentation ni bouton permettant de contourner l’arrêt. Au mois suivant, les interrupteurs conservent leur état : la voix restera désactivée tant que l’opérateur ne la réactive pas par son parcours normal. Les formulaires manuels, la recherche exacte et par mots-clés et les transactions restent disponibles.

## Modèles et consignes

La configuration active présente un modèle par rôle : Granite 4.0 H Micro pour le langage, EmbeddingGemma 2 pour l’embedding, Whisper Large V3 Turbo pour la transcription cloud, sur Cloudflare Workers AI.

Les trois modes de ce stage affichent leur version de consigne et de schéma : individual_search v3, merchant_product_selection v2 et merchant_private_offer v2, avec un schéma v1. Ces exemples sont des versions de fixture, pas une assertion sur les versions du contrat encore en préparation.

Ces pages sont en lecture seule. Aucun éditeur de prompt, changement de modèle, compte fournisseur, secret, jeton ou URL d’endpoint n’est présenté. La vue Adaptateur de test montre l’exécution effective par l’adaptateur, aucun prestataire appelé et aucun coût. Elle ne décrit pas les modèles configurés comme s’ils répondaient réellement.

## Usage et recherches sans résultat

La vue d’usage présente les quatre périodes du plan : Aujourd’hui, 7 jours, Ce mois, Le mois dernier. Les matrices de bureau gardent toutes les mesures côte à côte. Les mêmes informations sont empilées en cartes sur mobile. Un changement de période dans le prototype masque les anciennes mesures en attendant les données ; il ne fabrique pas un résultat filtré.

Les erreurs et rejets sont des nombres. Il n’existe pas de lien vers des recherches, transcriptions ou événements individuels de politique dans ce stage.

Les recherches sans résultat sont des agrégats mensuels publiables seulement à partir d’au moins trois comptes différents. Les lignes fournies sont Électroménager / ventilateur sur pied, 7 recherches, dernière date 16 décembre, et Téléphonie / chargeur rapide, 4 recherches, dernière date 15 décembre.

Le terme est normalisé, sans chiffre ni motif de contact. La date de dernière occurrence est volontairement sans heure : FQ94 interdit l’heure d’une recherche, contrairement aux horodatages d’administration et d’actualisation. Aucune zone, identité, référence de client ou phrase complète ne figure dans ces lignes.

L’ouverture de l’éditeur ne crée aucun produit et ne publie rien. Le fondateur choisit et valide l’entrée. L’état vide dit qu’aucun agrégat ne remplit les conditions ; il ne prétend pas que toutes les recherches ont réussi.

La page Catalogue et demande présente des compteurs synthétiques supplémentaires : 12 catégories couvertes par une entrée publiée, 38 parcours de sélection terminés sur 50, 8 propositions en attente dont la plus ancienne date du 15 décembre à 10 h, 3 doublons fusionnés, 2 signalements de demandes non pertinentes et 5 refus d’éligibilité. Les libellés disent ce que les nombres comptent et ne révèlent aucun dossier.

## Vocabulaire

Ventilo et frigo sont des synonymes de termes du catalogue. Portable reste une expression à clarifier entre Téléphone et Ordinateur portable. Le vocabulaire général ne crée pas d’identité produit, de version de catalogue ou d’indexation. Un alias propre à un produit passe par l’éditeur de l’entrée et sa nouvelle version.

Le nouveau terme demande son type, sa cible ou ses choix et un motif. La validation de la fixture illustre deux refus de champ : terme déjà utilisé et référence archivée. Le résultat d’une validation refusée n’est pas présenté comme une modification réussie.

La page du terme conserve auteur, date et motif dans l’historique. Retirer le terme concerne les interprétations futures ; les valeurs et engagements déjà confirmés restent conservés. Chaque commande utilise la version lue et son identité d’opération. L’HTML illustre la requête et sa confirmation, sans écrire dans un système réel.

## Indexation

Les états de jobs sont « À indexer », « En cours », « En échec » et « Périmé ». Les compteurs de la fixture sont 12, 0, 2 et 3. La plus ancienne attente date du 17 décembre à 18 h, soit un âge fourni de 16 h 15 min au point de référence. La réindexation est suspendue à 18 jobs terminés sur 24 ; la progression de 75 % est fournie séparément.

Le P95 de 42 secondes décrit les derniers jobs terminés, à côté de l’objectif de 60 secondes de la spécification. Il ne prétend pas que les jobs actuellement arrêtés par budget ont respecté ce délai. Les jobs périmés ne sont pas repris dans la recherche ; une ancienne version ne remplace jamais la version courante qui attend son vecteur.

Le motif d’échec est une formulation de Studio, « Le service de calcul n’a pas répondu à temps. », sans texte brut de prestataire. Relancer remet le job en file ; le budget peut encore empêcher tout appel. Le prototype garde l’opération à vérifier avant d’accepter une autre tentative et ne marque pas le job comme terminé.

Le catalogue reste publiable et utilisable en recherche exacte ou par mots-clés avant la fin de l’indexation. F27 montre la ligne « Recherche sémantique : suspendue ». Les trois variantes « à jour », « à indexer » et « en échec » sont présentées dans `review-patterns.html`, avec les mêmes garanties sur les recherches de base.

## Sources, vérifications et limites

Les neuf sources du dépôt ont été relues sur main ; leurs copies correspondent aux empreintes de `source-manifest.json`. Le plan web actuel complète les addenda de décembre. Les composants des handoffs 0 à 3, la marque et ses tokens restent les références.

Les vérifications portent sur les 27 titres et leur ordre, les dimensions, le texte PDF natif, les signets, les PNG 2×, les polices et la licence, la typographie française, les dollars, les sommes des fixtures, les cibles de 48 points, les débordements et les sept destinations du menu. Les interactions locales testées couvrent motif, confirmation, résultat inconnu, aperçu périmé, refus hors dev, filtres, conflit de vocabulaire et relance dédupliquée.

Aucune donnée individuelle, aucun montant privé ni secret fournisseur n’est fourni aux vues. Ben apparaît uniquement comme opérateur autorisé, conformément au brief. Les exemples de catalogue utilisent le placeholder étiqueté ; aucune photographie ou image documentaire réelle n’est incluse. Aucun token nouveau n’a été ajouté.

Les tests concernent les exports et des fixtures locales. Les appels, autorisations, seuils, écritures d’audit et transactions du vrai backend restent à implémenter ou vérifier dans leur lane. Ce livrable ne déploie aucun changement et ne valide pas la qualité des modèles. Les données de lancement et le budget effectif restent ceux du serveur.
