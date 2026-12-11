# Mon Bro — Design handoff 3, partie 3

Version catalogue · Founder Studio et vitrine publique · 41 états

## Lire et modifier

Ouvrir `index.html` pour accéder aux 41 états dans l’ordre du brief. Chaque entrée mène au PNG à 2×, à la composition HTML modifiable et à sa page PDF. Le PDF conserve du texte sélectionnable et des signets avec les titres exacts.

Les 37 états Studio mesurent 1280 × 800 points. Les quatre états W03 mesurent 390 points de large et au moins 844 points de haut ; les pages longues défilent. Les polices Source Sans 3 Regular, Semibold et Bold et leur licence OFL sont fournies dans `fonts/`.

Les HTML représentent des états de conception. La copie d’une référence masquée et les listes de filtres sont des contrôles natifs locaux. Les actions métier et les écritures d’audit ne sont pas connectées à un serveur.

## Sources et portée

Le nouveau brief de la partie 3 fixe les états et leur ordre. Les deux spécifications de décembre priment sur les règles anciennes de catalogue, de photographie et d’accès aux demandes. Les composants et les valeurs de marque des handoffs 0 à 2 restent les références visuelles. Les anciennes parties du handoff 3 ne sont pas utilisées.

Les huit empreintes des documents et tokens ont été revérifiées sur la branche principale du dépôt lié. Elles correspondent aux copies consultées. Les versions et URL sont enregistrées dans `source-manifest.json`.

Les trois états redessinés ne remplacent pas les exports antérieurs :

| Nouvel état | Référence antérieure |
| --- | --- |
| F29 · S02 / Variantes manquantes | F50 du handoff 1, redessiné pour propositions et suggestions privées |
| F30 · S02 / Proposition | F33 du handoff 2, redessiné pour le catalogue officiel et le consentement par boutique |
| F31 · S02 / Décision enregistrée | Nouvel état construit avec les composants existants |

La date des exemples reste le mercredi 2 décembre 2026 à Ouagadougou. Les références de dossier, d’image et de version sont des identifiants illustratifs. Les états sont des variantes de travail, pas une seule chronologie continue de tous les dossiers.

## Comptes et accès de support

Les résultats ne montrent que la référence client masquée `CL-••27` et un téléphone masqué. Le bouton de copie utilise cette même référence masquée. Un numéro complet n’est jamais reconstruit.

F03 demande le dossier et le motif avant l’ouverture du compte. F04 conserve le dossier, le motif, l’opérateur et l’heure d’ouverture en tête du contenu. Le compte reste masqué. Aucun plafond privé, note personnelle ni code de retrait n’est présent dans les vues Studio.

La récupération d’un numéro perdu ou réattribué distingue la révocation des anciennes sessions de la restitution du compte et de l’historique des paiements. Des preuves supplémentaires restent nécessaires. F06 n’annonce que la révocation effectivement enregistrée et conserve les autres accès protégés.

### Suppression et durée de conservation

La spécification principale ne fixe aucune durée numérique de conservation. F05 ne crée donc pas de date arbitraire. Il explique les données à retirer, les pièces à conserver pour les obligations et les litiges, et leur conservation jusqu’à clôture des obligations et échéance applicable.

La demande peut être enregistrée avec un motif. La suppression définitive reste indisponible tant que l’échéance n’est pas établie. Avant l’implémentation de cette action, une politique approuvée doit fournir, par catégorie de données, la date ou le critère calculable, la base de conservation et les droits d’accès. L’écran doit ensuite montrer les échéances propres au compte.

## Avis et modération des demandes

Les avis conservent cinq notes distinctes : respect du prix, conformité du produit, disponibilité, service et retrait. Le badge « Achat vérifié » est accompagné du mois, sans date de jour, référence d’achat, montant ni nom d’auteur. La réponse de la boutique est conservée.

F08 permet de garder ou masquer un avis avec un motif. La boutique peut le signaler mais ne peut pas le supprimer elle-même. L’avis masqué reste dans le dossier de modération.

Les demandes S05 ne portent aucun téléphone et affichent l’acheteur par référence masquée uniquement. Le motif de signalement est une allégation à examiner, pas un jugement automatique sur l’acheteur.

Avant confirmation, F10 liste la personne et la boutique concernées, le résultat, la prise d’effet, le motif et les effets sur l’offre et sa conversation. L’exemple comporte une offre Maison Awa et une conversation, sans réservation déjà créée pour cette demande. Le polo R-3218 du comptoir de la partie 2 n’est pas réattribué à la télévision.

La suspension bloque les nouveaux engagements. Les offres envoyées, fils et réservations déjà faits conservent les accès nécessaires aux obligations existantes. F11 enregistre les conséquences par élément, l’opérateur, l’heure et le motif. Aucun historique financier n’est réécrit.

### États vides comparés

Dans F07, F09 et F29, les composants « Aucun dossier à traiter » et « Aucun résultat pour ces filtres » sont dessinés côte à côte pour comparaison, comme demandé. Dans F16, le catalogue vide est distingué d’une recherche sans résultat. Ces panneaux alternatifs ne doivent pas être affichés avec une liste remplie dans le produit réel.

## Vitrine publique W03

La vitrine utilise Boutique A · Gounghin, dont le plan de ventilateur possède des termes complets dans les fixtures. Ce choix permet de montrer un Plan d’offre public sans transformer l’offre privée TCL de Maison Awa en offre publique.

| Élément public | Valeur de la fixture |
| --- | --- |
| Boutique | Boutique A · Gounghin · Ouagadougou |
| Horaires | Lundi–samedi, 8 h–18 h ; dimanche fermé |
| Plan actif | Ventilateur sur pied · neuf |
| Prix collectif provisoire | 13 500 F CFA |
| Maximum / objectif | 15 000 F CFA / 10 000 F CFA |
| À payer maintenant | 3 000 F CFA |
| Progression | 17/30 paiements confirmés |
| Clôture | 4 décembre à 18 h |
| Prix du Jour | Riz parfumé · Marque du Marché · sac de 25 kg · 14 000 F CFA |
| Confirmation du prix | 2 décembre à 08:40 |
| Avis public | Achat vérifié · novembre 2026 |

Le prix a moins de 24 heures à la date affichée. Le produit réel doit filtrer les devis selon l’heure serveur, l’état de disponibilité et la boutique ; un prix expiré disparaît du bloc courant. Aucun prix n’est déduit d’une offre privée.

Les fixtures ne fournissent pas d’adresse de rue ni de repère pour Boutique A. Le cadre affiche Gounghin · Ouagadougou et indique honnêtement que l’adresse détaillée et le repère ne sont pas renseignés. Aucun lieu précis n’est inventé.

La page reste sans compte, inscription, redirection vers l’application, QR de partage ou image de partage. Les visuels sont des emplacements légers. Le seul lien de plan mène à sa page publique, sans participation automatique.

F13 montre la boutique fermée ou suspendue, dont la page reste publiée mais sans opportunité. Le texte est exactement « Boutique indisponible » et « La boutique n’accueille pas d’acheteurs sur Mon Bro pour le moment. »

La variante restreinte ne tient pas à côté à 390 points. Elle conserve le même en-tête et « Boutique vérifiée », puis affiche « Certaines activités de la boutique sont restreintes par l’équipe Mon Bro. » Seules les activités encore autorisées peuvent rester visibles. Cette restriction est distincte de la fermeture totale illustrée.

F14 est identique pour un lien inconnu et un lien privé : « Page introuvable » et « Cette page n’existe pas ou n’est plus disponible. » Aucun indice ne révèle qu’une ressource privée existe. F15 montre séparément l’absence de prix récent, de plan actif et d’avis.

## Identité du catalogue et versions

La famille Téléviseur 43 pouces et les variantes Hisense et TCL restent séparées. La famille porte une image représentative ; les variantes montrent l’étiquette exacte. Un produit générique vendable doit avoir ses attributs précis approuvés avant inscription. La sélection d’une famille large d’électronique ne constitue jamais une inscription de variante.

La référence fabricant et la résolution des téléviseurs ne sont pas fournies par les fixtures. Elles restent non renseignées ; aucune référence, résolution, garantie ou équivalence n’est inventée. Les identifiants stables illustratifs `CAT-TV43`, `CAT-H43` et `CAT-T43` servent au handoff, sans prétendre être les identifiants du serveur.

Les champs qui déterminent l’identité rappellent qu’un autre modèle, conditionnement ou attribut distinctif exige une autre entrée. Une correction d’alias conserve l’identité et produit une nouvelle version. Le schéma de catégorie est lui aussi versionné, avec type, unité, caractère requis et règle de comparaison.

F19 bloque la publication tant que les erreurs de champs, le doublon potentiel et l’image ne sont pas résolus. Un doublon ouvre la référence et le parcours de fusion ; aucune similarité ne fusionne les entrées automatiquement.

F20 représente le cas où ces contrôles ont été résolus. Les deux cartes mobiles sont des aperçus, pas la preuve d’une nouvelle inscription de boutique. Le motif précède la publication. F21 indique l’auteur, l’heure, le changement et la disponibilité immédiate pour l’inscription des boutiques.

F22 archive sans supprimer les références. Il distingue l’arrêt des nouvelles inscriptions, demandes et découvertes de la conservation des versions convenues et des litiges. Les deux boutiques indiquées reprennent le compte de la fixture TCL de la partie 1. Une fusion garde son propre parcours, sa prévisualisation et son contrôle de version.

Les types de boutique associent des catégories et familles uniquement pour le premier parcours du catalogue. Ils ne préinscrivent aucun produit et n’ouvrent aucune demande. L’écran l’indique près de l’aperçu commerçant.

## Images officielles et preuves privées

La photothèque décrit état, classification, droits, identité et version. F26 propose un contrôle d’identité, la source, la base de droits, le texte alternatif français et des aperçus carrés. L’approbation reste indisponible dans le cas dessiné tant que le justificatif manque. Le refus garde un motif.

Toutes les représentations visuelles sont les emplacements étiquetés du système de composants. Aucun fichier photo ni document réel n’est inclus. Une étiquette « Approuvée » sur une fiche est un état métier illustré, pas une approbation exécutée ou une licence fournie par ce livrable.

En production, une entrée publiée requiert une vraie image autorisée et approuvée selon la politique de lancement. Le fallback dessiné sert au handoff et aux pannes de chargement. Il ne dispense pas de cette condition. Les dérivés 160, 320, 640 et 1200 px ne sont pas générés à partir d’une photographie inexistante.

Une image retirée pour droits ou sécurité ne doit plus être servie, y compris à travers une ancienne URL. F27 présente le fallback et préserve l’identité et les conditions des instantanés d’offres et de plans. La référence historique de l’image demeure pour le dossier ; elle ne rend pas à nouveau le visuel retiré accessible.

Les photos de référence des propositions restent des preuves privées, accessibles dans leur dossier seulement. La création d’une entrée les laisse privées et demande séparément une image officielle autorisée.

## Propositions et inscription conditionnelle

Le groupe de polo L illustre une proposition de Maison Awa et une suggestion acheteur masquée. Le regroupement permet à Studio de comparer les identités ; il ne révèle pas les informations d’un déposant à un autre.

F30 conserve la description, la boutique, l’état vendu, la preuve privée et le consentement exact. Les variantes S et M sont proches mais matériellement différentes de L. Préparer une nouvelle variante préremplit les mots et attributs de la proposition, puis passe par les contrôles habituels de publication.

Sur approbation ou rattachement, l’inscription conditionnelle se fait une fois, dans la même transaction, seulement si le consentement, l’identité, l’état, la boutique et les droits sont encore valides. Sinon, la boutique doit choisir à nouveau. Une suggestion acheteur garde son brouillon privé jusqu’à sa revue et sa publication explicite ; Studio ne publie jamais sa recherche à sa place.

F32 représente une autre proposition TCL rattachée à l’identité TCL existante, avec un motif. F33 montre une décision arrivée avant la tentative courante : aucun écrasement, motif local conservé et rechargement requis. F34 interdit l’application d’un aperçu de fusion périmé.

## Interrupteurs et état fermé par défaut

Tous les états S14 conservent une portée explicite. Les effets sont prévisualisés, les modifications demandent un motif et les résultats affichent opérateur, heure et raison.

F36 demande un nouvel aperçu si les données ont changé. F37 distingue un état déjà en place d’une portée qu’aucun interrupteur n’ouvre. Dans ce second cas, le texte exact est affiché, aucun lien vers un historique inexistant n’est proposé et aucune modification n’est créée.

F38 refuse les participations payantes en Production. Aucun bouton ne permet de passer outre. L’environnement dev reste limité aux simulations sous les contrôles existants. Le handoff ne valide ni un partenaire ni un parcours financier.

F39 distingue l’arrêt des nouvelles publications de la conservation des données historiques. F40 groupe « Maison Awa · tout le commerce » et « Maison Awa · Gounghin » sous le commerce recherché. Une ouverture ne contourne pas l’éligibilité des produits et des zones.

F41 affiche pour chacune des quatre fonctionnalités l’absence de règle et sa fermeture partout. Aucun état ouvert n’est déduit de l’absence d’un interrupteur.

## Vérification et limites

Les 41 titres, leur ordre, les dimensions, les PNG à 2×, les textes PDF, les signets, les polices incorporées et la licence sont vérifiés. Les contrôles de mise en page incluent le bord inférieur à 800 points des contenus Studio, le débordement horizontal et les cibles d’au moins 48 points.

Les vérifications de contenu couvrent les identifiants masqués, l’absence de données privées dans les vues Studio, les états d’erreur, l’image officielle séparée des preuves, les motifs des décisions et les protections d’interrupteurs. Les montants utilisent des chiffres tabulaires ; les espaces insécables et les heures suivent le brief. Aucun token supplémentaire n’est introduit et le corail ne porte pas de texte courant.

Ces contrôles concernent les exports et leur HTML local. Les autorisations réelles, les transactions atomiques, le stockage des images, les échéances légales et les conflits concurrents doivent être implémentés et testés dans le produit. Aucun document source, ancien handoff, code du dépôt ou donnée métier n’a été modifié.
