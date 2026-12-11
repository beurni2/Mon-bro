# Mon Bro — Design handoff 3, partie 2

Version catalogue · Espace Pro · 38 écrans et états

## Contenu du pack

- `Mon_Bro_Handoff_3_Part_2_Catalog.pdf` contient les 38 états, dans l’ordre exact du nouveau brief. Le texte est sélectionnable et les titres sont repris dans les signets.
- `png/frames/` contient un PNG à 2× par état. Le titre exact est aussi conservé dans les métadonnées du PNG.
- `editable/` contient les compositions HTML/CSS avec du texte modifiable. Les deux états de recherche du catalogue ont une sélection locale interactive. Les autres actions représentent les états à implémenter.
- `fonts/` contient Source Sans 3 Regular, Semibold, Bold et la licence OFL.
- `index.html` ouvre la liste des écrans et leurs liens. `notes.html` reprend ce document.
- `manifest.json`, `source-manifest.json`, `fixtures.json` et `qa-summary.json` précisent les dimensions, les sources, les exemples et les contrôles réalisés.

Chaque composition mesure 390 points de large et au moins 844 points de haut. Les écrans longs se parcourent verticalement. F37 et F38 agrandissent le texte à 200 % sans réduire les caractères pour les faire tenir.

## Deux décisions de conception

### Code de retrait

Un seul champ natif reçoit les six chiffres, saisis ou collés ensemble. Les chiffres restent visibles, y compris les zéros initiaux. Un collage comme `00 00 27` devient `000027`. Le clavier demandé est numérique et la longueur est limitée à six chiffres. La validation métier reste côté serveur.

Les états « Code invalide » et « Mauvaise boutique » ont le même contenu et le même rendu. Ils ne montrent ni référence de commande, ni produit, ni montant, ni information sur un acheteur. La recherche alternative porte uniquement sur les réservations de la boutique active.

### Vente et remboursement

Dans F32, une référence commune, « Réservation R-3218 », précède deux cartes distinctes. La première affiche « Vente · Remise confirmée » et permet de consulter le reçu. La seconde affiche « Remboursement · À examiner », le montant demandé et le montant effectivement retourné. L’ouverture d’un dossier ne transforme pas la vente en remboursement et ne masque pas la remise enregistrée.

L’exemple concerne un règlement au comptoir. Il ne présente aucun remboursement mobile money comme exécuté. Le rôle Caisse consulte le dossier, sans disposer d’un bouton qui autoriserait un remboursement.

## Catalogue et inscription par boutique

Le type de boutique sert uniquement à parcourir les premières catégories. F04 montre deux choix faits par le commerçant. Aucun produit n’est inscrit et aucune demande n’est ouverte par ce choix.

Dans le navigateur F05/F38, tous les produits sont décochés au premier lancement sans sélection sauvegardée. L’export montre le résultat de deux choix volontaires : le TCL sur la première page et le polo M sur la seconde. Le compteur distingue le total conservé et les choix de la page visible. Les cases, le changement de page et la restauration après rechargement fonctionnent dans le HTML.

La sélection est conservée dans le stockage local du navigateur de cet exemple, avec une clé propre à Maison Awa · Gounghin. Une reprise sur un autre appareil n’est pas simulée. L’implémentation devra réconcilier les identifiants avec le catalogue et l’autorisation de la boutique avant toute inscription. La présence d’un choix sur le téléphone ne prouve jamais une inscription côté serveur.

F06 ne demande ni prix ni quantité de stock. La disponibilité peut rester inconnue. F07 permet de vérifier la variante, l’état et la boutique avant l’enregistrement. F08 illustre une réponse partielle : le TCL est confirmé par le serveur, tandis que le polo M attend encore une confirmation. Une seule action vérifie et reprend l’opération initiale. En production, elle doit réutiliser sa clé d’idempotence et vérifier l’état réel avant de renvoyer les éléments non confirmés.

Seule la confirmation du serveur permet d’afficher « enregistré ». F09 montre les deux confirmations reçues. Aucun choix n’est automatiquement inscrit parce qu’il figure dans le catalogue.

Les produits actifs et compatibles peuvent apporter des demandes. Une disponibilité inconnue ne signifie pas « en stock » et doit être confirmée avant l’offre. Un produit indisponible, en pause ou en attente de revue ne reçoit aucune nouvelle demande.

La confirmation groupée F10 montre l’action « Mettre en pause » choisie parmi pause, retrait et reconfirmation. Elle distingue l’arrêt des nouvelles demandes et offres de la conservation des offres, réservations et engagements existants. L’historique conservé n’ouvre pas l’accès à de nouvelles données d’une demande devenue inéligible.

## Proposition d’un produit manquant

Les téléviseurs Hisense et TCL et les polos S et M constituent le catalogue publié au début de cet exemple. Le polo L est proposé, puis publié après revue. Cette succession permet de représenter une absence réelle du catalogue sans inventer un autre produit.

F12 propose les variantes S et M comme références proches, avec leur photo officielle étiquetée. Elles ne remplacent pas automatiquement la taille L. La photo de référence jointe reste une preuve privée réservée à l’équipe catalogue. Elle n’est jamais convertie en image publique.

La case « Enregistrer dans cette boutique si le produit est approuvé tel que décrit » est décochée dans le HTML initial. Le PNG et le PDF montrent l’état après consentement explicite. L’envoi de la proposition ne vaut pas inscription. F13 et F14 le rappellent pendant la revue et la demande de précision.

F15 représente l’approbation sans changement matériel. Le produit, l’état, la boutique et le consentement correspondent encore ; l’inscription est confirmée une seule fois. L’application doit revalider ces éléments et les droits du commerçant à l’approbation.

Les autres issues de F15 suivent les règles suivantes, sans inscription implicite :

| Issue | Comportement à implémenter |
| --- | --- |
| Identité approuvée, état vendu ou boutique différents | Présenter le produit approuvé et demander un nouveau choix explicite. |
| Fusion avec un produit existant équivalent | Réutiliser l’identité publiée, conserver le lien avec la proposition et éviter une double inscription. |
| Fusion avec différence matérielle | Demander confirmation avant d’inscrire la référence de destination. |
| Refus | Montrer le motif et permettre une proposition corrigée en conservant l’historique. Aucun accès aux demandes. |
| Consentement retiré ou droits devenus insuffisants | Ne pas inscrire automatiquement le produit. |

L’approbation occupe le frame demandé. L’issue de refus n’a pas été ajoutée à côté, faute de place à 390 points ; elle reste spécifiée ici.

## Demandes et offres privées

L’accès est fondé sur les produits effectivement inscrits à la boutique, actifs, compatibles et autorisés. Une catégorie ou un type de boutique ne donne jamais accès aux demandes. L’éligibilité doit être vérifiée à chaque lecture et avant l’envoi d’une offre.

F16 associe la demande à son produit inscrit correspondant. F17 sépare la famille demandée, accompagnée d’une photo « représentative », du modèle TCL inscrit, accompagné d’une photo « exacte ». La description et la photo de référence de l’acheteur restent limitées au contexte autorisé de cette recherche.

Le budget, le nom, le numéro de téléphone de l’acheteur et les offres concurrentes ne figurent dans aucun écran Pro. La conversation identifie l’acheteur par la référence de recherche.

La résolution n’est pas exigée et aucune garantie minimale n’a été précisée. Ces absences ne deviennent pas des caractéristiques inventées du TCL. Smart TV, Wi-Fi, 43 pouces, état neuf et quantité demandée restent explicites.

Quand une demande change, l’ancienne offre est suspendue. F18 et F26 montrent une demande version 2 passée à deux articles, avec le brouillon précédent conservé et une reconfirmation sans modification désactivée. Le commerçant doit réviser la quantité et confirmer le stock avant un nouvel envoi.

La version d’une demande et celle d’une offre sont des identifiants distincts. F24 représente une offre version 2 acceptée pour la demande version 1, à un article. Les variantes d’état du pack ne constituent pas toutes une seule chronologie continue.

F21 utilise la même phrase si l’acheteur a clos la demande ou si la boutique n’y est plus éligible : « Cette demande n’est plus disponible pour votre boutique. » Aucun motif ni nouveau contenu de la demande n’est révélé. L’offre propre à la boutique reste consultable. Une demande sans réponse disparaît simplement de sa liste.

F22 demande une confirmation du stock réel avant l’offre. Le stock illustré est de 50 unités physiques, 5 réservées hors plan et 30 allouées au Plan d’offre, laissant 15 unités libres. Il s’agit d’un affichage des données d’inventaire existantes, sans seconde source de stock. La photo du catalogue reste séparée des photos de l’article proposé, obligatoires pour un article d’occasion ou un défaut visible.

## Réservations, vente et comptoir

F28 montre une réservation active, une réservation expirée et zéro confirmation en attente. Chaque ligne existante conserve son échéance et son montant. Aucun délai de cinq minutes propre aux paiements de plans n’est appliqué à la réservation ordinaire.

F29 montre une libération déjà enregistrée après expiration. L’unité revient au stock libre une seule fois. Aucun bouton ne permet à la boutique d’annuler avant l’échéance.

Le reçu enregistré indique l’heure, la boutique et un identifiant interne de personnel, « CA-27 · Caisse ». Le nom de l’acheteur ne sert jamais à identifier ce membre du personnel.

Après une remise dont la réponse réseau est incertaine, F36 affiche exactement « Remise non confirmée. Vérifiez la vente avant de recommencer. » Le bouton de remise est désactivé. La prochaine action vérifie l’état serveur de la vente avant toute nouvelle tentative et réutilise l’identité de l’opération lorsque nécessaire. Une remise déjà enregistrée mène au reçu existant.

F01 et les écrans de comptoir utilisent le rôle « Caisse ». Leur navigation est limitée à Accueil, Ventes et Boutique ; aucune action de prix, de demande ou de création d’offre n’est présentée.

## Exemples conservés

| Élément | Valeur |
| --- | --- |
| Boutique active | Maison Awa · Gounghin |
| Date de référence | Mercredi 2 décembre 2026, Africa/Ouagadougou |
| Recherche | RCH-4827 · Téléviseur 43 pouces · toutes marques · neuf · quantité 1 |
| Produit de l’offre | TCL 43″ Smart TV Wi-Fi |
| Prix unitaire et total initial | 135 000 F CFA · frais obligatoires 0 F CFA |
| Garantie de l’offre | 12 mois |
| Fin de validité de l’offre | 4 décembre à 18 h |
| Fin de validité de la recherche | 9 décembre à 10 h |
| Réservation au comptoir | R-3218 · Polo en coton · taille M · quantité 1 |
| Montant au comptoir | 2 500 F CFA · déjà payé en ligne 0 F CFA |
| Échéance de la réservation active | 3 décembre à 14 h |
| Reçu de remise | A-3218 · 2 décembre à 14:10 · CA-27 · Caisse |

Les références techniques et les heures intermédiaires illustrent les états. Elles ne représentent pas des transactions réelles. L’état expiré se place explicitement le 9 décembre à 10:01. Les décisions de revue et les états de vente sont des variantes de démonstration, avec leurs dates affichées.

## Présentation et vérification

Les composants des handoffs 0 à 2 et les valeurs de marque sont repris. Aucun token supplémentaire n’est ajouté. Les ajouts sont des compositions et des sélecteurs de mise en page, sans modification des masters.

Toutes les images de produits sont des emplacements étiquetés. Les photos officielles portent toujours « exacte » ou « représentative ». Les photos d’article proposé et les preuves privées ont leurs propres blocs. Aucune photographie réelle, de stock ou générée n’est incluse.

Source Sans 3 est incorporée au PDF et fournie au pack. Les chiffres ont une chasse tabulaire. Les montants utilisent une espace fine insécable entre groupes de chiffres et une espace insécable avant F ; les ponctuations françaises et les heures suivent le brief. Le corail ne porte aucun texte courant. Les actions ont des cibles d’au moins 48 points. Le retour Android est indiqué au pied de chaque état, sans barre de statut du téléphone.

Les contrôles portent sur les 38 titres et leur ordre, les dimensions, les PNG à 2×, le texte PDF natif, les polices, le débordement horizontal, les cibles, les règles de confidentialité et les interactions locales présentes. La sélection persistée, le consentement réversible et le collage de code sont vérifiés dans Chromium. Les deux erreurs neutres du comptoir sont comparées pixel par pixel.

Ce pack est un livrable de conception avec un prototype HTML local. Les autorisations, les inscriptions, les paiements et les opérations d’inventaire restent à implémenter et tester dans l’application. Aucun code du dépôt ni aucune donnée métier n’a été modifié.

## Sources et priorité

Le nouveau brief de cette partie 2 remplace l’ancienne partie 2 du handoff 3. Les deux spécifications de décembre prévalent sur les règles anciennes de catalogue, de photographie et d’accès aux demandes. Les documents V1, les masters de marque et les handoffs 0 à 2 restent les références pour le reste.

Les sources consultées et leurs empreintes Git figurent dans `source-manifest.json`. Les compositions suivent également les étiquettes d’image de la nouvelle partie 1 catalogue. L’ancien handoff 3 n’est pas une source de cette version.
