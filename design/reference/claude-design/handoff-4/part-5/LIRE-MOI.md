# Mon Bro — Design handoff 4, partie 5

27 états acheteur : réservations, retrait, reçu, avis et préférences Stage 1. Contenu de référence : mercredi 2 décembre 2026 à Ouagadougou ; jeudi 3 décembre pour la remise, le reçu et les états qui suivent cette remise.

## Lire la livraison

Ouvrir `index.html` après extraction du ZIP. Les 27 cadres sont dans l’ordre exact du brief et portent ses titres. Chaque cadre a son PNG à 2×, son HTML modifiable et sa page dans le PDF principal. Les titres complets figurent aussi dans les métadonnées PNG, les titres HTML, les signets PDF et le manifeste. Les fichiers portent le numéro F01–F27 et le slug du brief.

La largeur est de 390 points et la hauteur d’au moins 844 points. Les cadres longs rendent le contenu défilant en entier, sans réduire les caractères. Le dock est placé après ce contenu pour rendre le dernier champ visible dans l’export ; dans le build, le contenu garde le dégagement nécessaire au-dessus du dock. La ligne Retour Android est une annotation de handoff, à laisser hors du produit. Il n’y a pas de barre d’état du téléphone.

Quatre références complètent les cadres, sans ajouter de page à leur PDF principal :

| Référence | Ce qu’elle montre |
| --- | --- |
| V01 · B23 / Nouveau code / Confirmé | La réponse après la confirmation de F07, avec le seul nouveau code et le message qui invalide l’ancien. |
| V02 · B24 / Frais / Libellé long | La même unique charge de 5 000 F CFA, avec un libellé de test sur deux lignes. Le total reste 130 000 F CFA. |
| V03 · B22 / Réservations hors ligne / Aucune lecture | Le cas sans liste conservée, avec l’erreur et Réessayer, sans date de fraîcheur inventée. |
| V04 · B03 / Service indisponible | L’échec de service alors que le téléphone n’est pas nécessairement hors ligne. |

Ces références ont chacune un PNG 2×, un HTML et un PDF d’une page dans leurs dossiers séparés. V02 est un composant, pas un écran de 844 points. V01 permet de vérifier le résultat demandé « puis, une fois répondu » sans afficher simultanément deux codes dans une même interface.

## Question 1 — Frais déjà compris dans le total

**Le montant principal reste Payé au comptoir · 130 000 F CFA. Juste dessous : « Frais déjà inclus dans ce montant. »** Le détail vient ensuite, dans la même carte forest : Payé en ligne · 0 F CFA, Frais · Installation · 5 000 F CFA, Reste à payer · 0 F CFA.

La phrase d’inclusion est une proposition de texte d’application pour le fondateur, séparée des chaînes existantes dans `copy-decisions.json`. Elle évite de faire passer la ligne de frais pour une somme encore à ajouter ou encore due. Le total de la fixture est 125 000 F CFA de produit plus 5 000 F CFA d’installation, déjà payé au comptoir. Il n’existe aucune deuxième charge dans cet exemple.

La ligne de frais est une grille à deux colonnes : le libellé à gauche, le montant aligné à droite et insécable. Le texte de gauche peut continuer sur plusieurs lignes ; jamais de points de suspension ni de hauteur fixe qui coupe une condition commerciale. V02 montre « Frais · Installation et réglage du téléviseur » sur deux lignes mesurées, en conservant la colonne des montants. Il s’agit d’une variante du même unique frais, pas d’une nouvelle charge cumulée. Si le libellé de l’offre commence déjà par Frais, son préfixe n’est pas doublé.

Les termes proviennent de la version de l’offre réservée. F11 a la garantie de 12 mois demandée dans le brief, immédiatement après Quantité. Les autres reçus reprennent la garantie de 6 mois de la fixture sans frais. Le libellé long n’est pas utilisé pour changer le montant ou la garantie. La mention Full HD est reprise de la capture du reçu comme caractéristique du contrat marchand, pas ajoutée au catalogue par supposition.

La capture de build source indique un autre exemple à 132 000 F CFA avec deux charges. Le présent brief prévaut : F11 utilise 130 000 F CFA et une seule installation à 5 000 F CFA.

## Question 2 — Dire où l’avis sera public

**Dans le formulaire, après le commentaire et immédiatement avant Publier mon avis, une carte d’information dit :**

> **Ton avis sera public**
>
> Tes cinq notes, ton commentaire et le badge « Achat vérifié », avec le mois de ton achat, seront visibles sur la fiche de cette boutique. Ton nom ne sera pas affiché. La boutique pourra ajouter une seule réponse.

Ce texte est proposé pour validation du fondateur ; il est un template de l’application, jamais une phrase d’un modèle. Il reste présent aussi quand un champ est refusé ou que le téléphone est hors connexion. Il n’est pas caché derrière une case ou un lien. Le bouton Publier demande toujours un appui explicite.

Le formulaire ne demande aucun nom public. Le corps d’envoi contient les cinq notes et le commentaire, pas le prénom du compte. Le badge public porte le mois de l’achat, ici Décembre 2026. Dans les vues privées F15 et F16, la date exacte de l’avis est une information de l’auteur, en dehors de la carte de contenu public. Une seule réponse de la boutique peut suivre ; sa date du 3 décembre à 17:30 est celle demandée.

Le numéro dans un commentaire public est refusé par le serveur. F13 conserve le texte et les cinq notes, associe l’erreur au champ et lui donne le focus. Le nom de l’auteur n’est pas exposé pour aider à corriger. Cette règle diffère volontairement des avertissements souples sur les coordonnées dans les conversations privées des parties précédentes.

## Réservations B22

F01 est lu après la création : À retirer, produit exact, montant dû uniquement au retrait, carte de la boutique, échéance et référence R-4102. Le code ne figure nulle part dans cet écran. Voir mon retrait ouvre B23, sans lire ou afficher un code dans la carte B22. Annuler ma réservation ouvre la confirmation F02 ; cet appui seul n’annule rien. F02 nomme le retour de l’article à la disponibilité de la boutique, avec deux décisions explicites. Après envoi, les décisions concurrentes attendent la réponse.

F03 représente une réponse de réservation perdue. Réessayer conserve le corps, la clé et la version d’origine ; il ne déclenche pas une deuxième réservation. Aucun numéro de réservation n’est présenté comme reçu du serveur tant que cette création n’est pas confirmée. F04 est identique pour une réservation absente ou appartenant à quelqu’un d’autre : aucune donnée du produit ou du montant n’est divulguée.

F05 se place après la remise du 3 décembre. La liste ne contient plus rien à retirer ; l’historique montre l’expirée R-3105 du 28 novembre, une ancienne annulée R-3218 et la retirée R-4102. R-3218 et son annulation reprennent la fixture antérieure de handoff 3. Les trois cartes n’affichent aucun montant. Leurs photos sont des placeholders exacts, jamais un code ou une image réelle.

F06 affiche les cartes de résumé conservées avec leur date de dernière lecture. Le code de retrait ne fait pas partie de ce résumé ni du stockage de liste. Sans carte conservée, V03 affiche seulement la lecture impossible et Réessayer. L’ouverture du retrait depuis une liste hors connexion ne dispense pas B23 de vérifier l’autorisation, la fraîcheur et la validité du code.

## Code de retrait B23

F07 part du moment où l’acheteur a déjà vérifié le produit et le montant. La mention Produit et montant vérifiés remplace la demande initiale de vérification ; elle ne montre pas une case décochée à côté d’un code déjà visible. Le code est six chiffres synthétiques, dans sa propre zone B23, avec l’échéance inchangée du 3 décembre à 14 h.

Obtenir un nouveau code est demandé sous le code actuellement valable. Garder mon code ferme cette confirmation sans mutation. Remplacer mon code envoie une seule opération, masque immédiatement l’ancienne valeur et tient les décisions concurrentes. La réponse confirmée V01 affiche uniquement la nouvelle valeur et « Ton nouveau code est affiché. L’ancien ne fonctionne plus. ». Le remplacement ne prolonge pas la réservation.

F08 ne contient aucun ancien code, y compris dans un élément caché ou un attribut de valeur. Il ne fabrique pas une nouvelle valeur après un délai. Le résultat doit être relu et validé ; la reprise du remplacement conserve sa clé originale. Une simple lecture du code courant ne doit pas lancer une rotation supplémentaire. L’ancienne capture qui laissait la valeur visible n’a pas été reproduite.

F09 et F10 n’ont pas de code ni de contrôle pour en obtenir un. Une réservation annulée n’autorise pas l’interface à réafficher une valeur détenue précédemment en mémoire. Le message de F10 reste neutre pour une réservation absente ou étrangère à l’acheteur.

Les valeurs du paquet sont fictives et servent à dessiner B23. Dans le build, le code réel reste en mémoire pendant cette vue, sans stockage de liste, de reçu, de notification, de logs ou de presse-papiers. Les protections natives de la vue de code et de son aperçu dans le sélecteur d’apps restent celles du build existant ; exporter une maquette ne les implémente pas. Les événements du prototype ne journalisent pas les chiffres.

## Reçu et avis B24

Le reçu est lu depuis la remise confirmée. Payé au comptoir, Payé en ligne et Reste à payer sont distincts. Les cinq critères sont Respect du prix, Conformité du produit, Disponibilité, Service et Retrait. F12 reprend la fixture existante : 5, 5, 4, 5, 4. Chaque choix a une case forest remplie, un bord de 3 points et la phrase Ta note : N sur 5. Les autres cases restent lisibles ; la couleur n’est jamais le seul indicateur. Chaque case a une emprise d’au moins 48 points et un contrôle radio natif nommé.

F14 conserve exactement les notes et le commentaire de l’envoi non confirmé. Le bouton Publier mon avis renvoie la même commande ; les champs attendent la résolution pour éviter de changer le corps tout en réutilisant sa clé. F15 reste lisible par son auteur mais dit explicitement qu’il n’est plus public. F16 montre la réponse unique de la boutique. F17 remplace complètement le formulaire par Aucun avis ne peut être donné pour cet achat, sans révéler l’ancienne affiliation professionnelle qui explique l’inéligibilité de cette fixture.

F18–F22 distinguent chargement, absence de première lecture hors connexion, reçu lu puis connexion perdue, échec de lecture et reçu indisponible. Un reçu non encore lu n’est pas reconstruit à partir d’un ancien panier ou d’une liste. F20 conserve le reçu en mémoire et les choix de formulaire, mais aucune publication ne part hors connexion ; le motif apparaît auprès du bouton tenu. La date de fraîcheur est le 3 décembre à 12:05.

## Préférences Stage 1

F23 garde les choix déjà faits mais n’invente pas une liste de zones ouvertes quand sa lecture échoue. Enregistrer mes zones attend la reconnexion. V04 dit Service indisponible sans affirmer que le téléphone est hors ligne.

F24 ouvre l’éditeur dans la carte Mes zones, avec Ouagadougou, la recherche, les cases, le compte et Modification en cours. La fixture ajoute Ouaga 2000 aux trois zones enregistrées : quatre choix sont en préparation, mais les préférences sauvées restent trois tant que la sauvegarde n’est pas confirmée. Revenir aux trois choix d’origine retire l’indicateur de changement. Les nouvelles préférences s’appliquent aux prochaines recherches, sans modifier celles déjà publiées.

F25 utilise Pissy, conformément au brief, plutôt qu’Ouaga 2000 dans l’ancienne capture. Les deux autres zones restent actives. Le prochain enregistrement transmet les zones actives et retire la référence archivée, même sans autre édition ; aucune fausse modification manuelle n’est annoncée si le changement vient du catalogue. La sauvegarde conserve le contrôle de version. Si aucune zone ouverte ne restait, le build suivrait son parcours de profil incomplet ; ce n’est pas la fixture de ce cadre.

F26 est une vue d’invité : aucune fiche de compte, aucun prénom ni numéro, aucune requête serveur. Enregistrer mes zones garde les choix sur le téléphone pour la découverte et revient à Moi. F27 est la vue de compte hors connexion : date de dernière lecture, Réessayer et enregistrement tenu avec le motif demandé. Si une liste de zones n’a jamais été lue, l’éditeur ouvert hors connexion affiche l’échec de lecture plutôt que des options fabriquées.

Les cartes Notifications et Confidentialité du tout premier handoff ne sont pas réintroduites ici : l’INVENTORY courant les laisse de côté en Stage 1 tant que leurs routes n’existent pas. La livraison conserve les composants et la marque, en suivant les comportements construits actuels.

## Validation et limites

Source Sans 3 Regular, Semibold et Bold, avec leur licence OFL, sont incluses. Les chiffres sont tabulaires ; les espaces demandées U+00A0 et U+202 F sont appliquées. Les masters et les tokens de marque sont inchangés. Aucun nouveau token, pictogramme ou photographie n’a été ajouté.

Le rapport `qa-summary.json` couvre les dimensions PNG 2×, les titres et l’ordre, le texte PDF et les fontes incorporées, les débordements et cibles, les messages exacts, les trois familles de reprise sans double action, les notes publiques, le code masqué et les zones. Le libellé long de V02 est contrôlé à deux lignes. Les documents sources et les 27 captures ont leurs SHA de blob Git dans le registre.

Les contrôles HTML sont une maquette locale : ils enregistrent des intentions en mémoire, sans appel réseau, stockage persistant, paiement, réservation, publication ou changement de compte réel. Le callback de code n’accepte qu’un résultat de fixture explicitement confirmé et autorisé pour B23 ; il n’est jamais lancé automatiquement. Le backend reste responsable de l’identité, des autorisations, de l’idempotence, des versions, du temps serveur et des calculs du reçu. Aucun code du dépôt n’a été modifié ni aucun test d’intégration mobile/API exécuté dans cette livraison.
