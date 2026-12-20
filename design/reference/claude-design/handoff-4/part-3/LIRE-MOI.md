# Mon Bro — Design handoff 4, partie 3

39 états de Trouve-moi ça pour l’acheteur. Référence de contenu : mercredi 2 décembre 2026, Ouagadougou. Les heures de conversation et de dernière actualisation appartiennent aux scènes ultérieures de cette même journée.

## Ouvrir la livraison

Ouvrir `index.html` après extraction du ZIP. Chaque état donne accès à son HTML modifiable, à son PNG 2× et à sa page PDF. Le PDF conserve le texte et incorpore les polices. Les fichiers HTML conservent les champs, les choix et quelques comportements locaux pour examiner les états.

Les 39 cadres suivent exactement l’ordre et les titres du brief. Leur largeur est de 390 points et leur hauteur minimale de 844 points. Les formulaires longs sont exportés entièrement : leur hauteur dans le manifeste représente le contenu défilant, pas un agrandissement de la typographie. Les PNG font exactement deux fois les dimensions du manifeste. Les titres complets sont dans les métadonnées PNG, les titres HTML, les signets PDF et le manifeste. Les fichiers portent le numéro de cadre et le slug du brief.

Le pied « Retour Android » est une annotation de handoff, à laisser hors du produit. Dans l’application, le dock reste au bord inférieur du viewport ; le contenu a le dégagement nécessaire pour ne pas passer dessous. Le rendu complet place le dock après le dernier champ pour que tout soit vérifiable. Aucun cadre ne dessine de barre d’état du téléphone.

## Décision proposée 1 — Recherche visible et limite de 20

**Afficher « Rechercher »**, à droite du champ B05. Le bouton et la touche de recherche du clavier lancent le même envoi ; ils sont neutralisés ensemble pendant la lecture. Écrire ne lance rien. Le champ garde les mots, y compris après une erreur. À texte long, le champ conserve le texte complet et se parcourt horizontalement ; il ne réduit pas la taille des caractères.

Le code actuel `buyerSearchQuery` appelle `GET /v1/catalog/entries` avec `q` et `limit : 20`, puis ne retourne que `items`. Il ne transmet pas de curseur au prochain appel. Ne pas dessiner un bouton qui prétend charger une suite déjà disponible.

**Avec la lecture actuelle, à 20 entrées afficher : « 20 résultats affichés. Précise ta recherche pour affiner. »** Ce texte ne prétend ni qu’il existe d’autres résultats, ni que le catalogue n’en contient que 20. En dessous de 20, aucune alerte de limite. Les fixtures de F01 n’ont que la famille et ses deux modèles : ne pas inventer 17 produits pour illustrer le cas.

Pour la suite, le composant proposé « Charger plus de résultats » apparaît seulement avec un `next_cursor` ou `has_more` fiable. Une requête par appui, déduplication, entrées ajoutées sans doublon, position conservée. Pas de défilement infini. Un échec de la page suivante conserve les résultats déjà lus et propose de réessayer cette page. L’absence de suite retire le bouton. Le contrat API et l’adaptateur mobile doivent exposer cette information avant activation.

`review-patterns.html` montre la limite actuelle et cette extension. « Rechercher », le texte de limite et « Charger plus de résultats » sont des propositions de copie pour le fondateur, pas des chaînes déjà présentes dans `buyer.json`.

## Décision proposée 2 — Deux icônes

Les propositions sont dans `proposed-icons/` : `Mon_Bro_Proposed_Refresh.svg` et `Mon_Bro_Proposed_Message.svg`, avec leurs PNG 48 × 48. Leur statut reste **proposé, à valider par le fondateur**. Elles ne remplacent pas un master.

Elles reprennent la construction des composants précédents : grille 24 × 24, trait 1,8, extrémités et angles arrondis, sans remplissage, couleur forest existante. Le trait suit les autres pictogrammes ; le fichier SVG reste vectoriel. Un emplacement tactile est toujours d’au moins 48 × 48, même si le pictogramme n’en occupe que 22 à 24.

La flèche circulaire sert à « Réessayer » et à « Renvoyer cette photo ». La bulle sert à « Poser une question privée ». Les libellés restent visibles ; les icônes sont décoratives quand elles les accompagnent. Ne pas utiliser la flèche de retour pour signifier un renvoi réseau, ni la cloche pour une conversation. Aucun jeton n’a été ajouté ; les masters et les tokens de marque sont inchangés.

## B05 — Catalogue et invités

F01 conserve les zones de visite du scénario et les mêmes identités de catalogue. Il n’affiche aucun nombre de boutiques et ne déclenche aucune lecture de comptage pour un invité. F02 propose seulement de garder le brouillon ; la suggestion demande un compte. Aucun des quatre états B05 ne porte de microphone, de guidage ou de résultat commercial. Les photos sont les placeholders du catalogue ; le type « exacte » ou « représentative » reste toujours écrit.

## B06 — Composer et suggérer

F05 place la marque en premier. Les quatre informations connues du modèle sont des valeurs en lecture seule, avec un cadenas et « Fixée par le produit ». Les attributs non énoncés restent des préférences ; aucune résolution n’est déduite. Les conditions de la fixture sont Neuf, D’occasion et Peu importe ; un vrai modèle affiche seulement les conditions permises par sa version publiée.

F06 emploie la famille de la preuve de build, « Téléviseur Smart TV Wi-Fi », qui ne précise pas la taille. Ce cas distinct évite de poser une taille manquante pour une identité qui s’appellerait déjà « Téléviseur 43 pouces ». La taille obligatoire est demandée avant les autres attributs. Pas de « Je ne sais pas » dans ce champ. L’erreur est associée au champ et le focus lui revient. Le choix obligatoire utilise le même principe et la copie « Choisis une réponse pour continuer. », montrée dans les variantes de composants.

F07 et F08 n’ont aucune image distante, URL ou prévisualisation de la photo privée de l’acheteur : seulement le placeholder identifié. La photo de référence est séparée du catalogue et réservée aux boutiques autorisées. La vérification de cette photo ne ferme pas le passage aux zones. F09 ne propose pas d’envoi de photo à un invité.

F13 souligne uniquement le champ contenant le numéro synthétique de la preuve. C’est un avertissement et « Envoyer tel quel » reste disponible. La suggestion est lue par l’équipe catalogue, pas envoyée aux boutiques. F14 associe l’erreur au champ de marque refusé, qui reçoit le focus.

F15 conserve le corps et la clé de la suggestion dont le résultat est inconnu. Les champs sont provisoirement en lecture seule et « Réessayer » réutilise cet envoi ; la correction redevient possible après résolution ou comme nouveau brouillon distinct. F16 dit que rien n’est parti hors connexion. F17 ne propose aucun bouton de renvoi supplémentaire : le dock est indisponible pendant le délai, puis un nouvel appui explicite est requis.

## B07 — Zones, comptage et publication

F18 n’offre que les zones ouvertes de la ville, hors Mes zones. Les zones par défaut sont lisibles, incluses, et ne se modifient pas ici. Ouaga 2000 s’ajoute à cette seule recherche. La variante de liste vide reprend la chaîne exacte du brief. Tout changement invalide l’ancien comptage et tient l’aperçu jusqu’à une nouvelle lecture.

F19 garde l’aperçu fermé pendant le comptage. F20 compte le délai du serveur ; à zéro, il relit le nombre **une fois**. Cette relance ne publie rien et n’ouvre pas l’aperçu avant une réponse valide. F21 conserve la zone fermée pour permettre de la retirer, puis relit le comptage. Aucune préférence permanente ne change.

F22 dessine le cas hors connexion : le draft est conservé et la publication n’a pas eu lieu. Le cas d’un refus connu, « La publication n’a pas abouti », figure dans les variantes. F23 dit explicitement que le résultat de l’envoi est inconnu : seul le renvoi du même corps avec la même clé est proposé. Ne pas relancer une création avec une autre clé. F24 n’effectue aucun envoi à la fin du délai ; il réactive seulement le dock pour un appui volontaire.

Les champs que verront les boutiques sont dans leur bloc propre. Le budget total privé est dessiné en dehors de ce bloc, avec « Visible uniquement par toi » et « Ton budget reste privé. ». Il n’appartient jamais au payload de prévisualisation boutique.

## B09 — Offres privées et conversations

Le tri est une feuille native au-dessus de la comparaison. Ordre d’arrivée est choisi initialement ; un seul tri à la fois. La fermeture et Retour Android reviennent à la comparaison sans déplacement. Le fond est inerte pendant le dialogue ; le build enferme le focus dans la feuille et le rend au bouton d’ouverture à la fermeture.

F26 marque explicitement les données de dernière visite et leur heure. Les boutons d’ouverture sont provisoirement tenus hors connexion : la réservation exige une lecture fraîche. La fraîcheur est indiquée par des mots, pas seulement par une teinte.

F27 exige la confirmation de la déclinaison. F28 reste consultable mais n’a qu’un bouton de retour, aucune réservation ou question privée. F29 et F35 ne révèlent ni produit, ni boutique, ni montant quand le détail manque, appartient à quelqu’un d’autre ou n’est pas éligible. Le texte ne dépend pas de la cause. F30 remplace la réservation par la ligne qui dit qu’une autre offre de cette recherche est déjà réservée.

F31 garde l’historique humain et le signalement, mais aucun champ de message. F32 ne contient nulle part le texte original du message masqué, même dans le HTML ; seul le remplacement est rendu. F33 avertit sans empêcher un envoi volontaire de coordonnées. Le numéro de la fixture est celui du texte synthétique de la preuve, pas une donnée d’identité injectée depuis le compte.

F34 garde le message et la clé dont le résultat est inconnu. Les messages du serveur et le message encore en attente ne sont pas confondus ; aucune coche de livraison n’est inventée. Le renvoi ne crée pas de deuxième message.

F36 offre les cinq motifs exacts de `buyer.json`, sans présélection. Autre motif demande un commentaire ; les quatre autres l’autorisent vide. Le message reste lisible au-dessus du formulaire qui lui est rattaché. F37 remplace son action par « Message signalé » et confirme sous ce message, sans annoncer une sanction. F38 garde le motif et le commentaire ; les champs et l’annulation attendent la résolution, et « Réessayer » conserve la même clé.

F39 suit le brief courant : Maison Awa · Gounghin et Recherche RCH7-K4TX. Il corrige ici la preuve plus ancienne qui dit « Boutique Awa · Pissy ». Aucune ligne d’offre, aucun prix, aucun lien vers une offre dans ce fil. « Comparer les 2 offres » concerne la recherche, pas une offre de ce fil. Le champ écrit dans la conversation déjà ouverte ; il ne crée pas une autre conversation.

## Contrôles et limites de validation

Source Sans 3 Regular, Semibold et Bold, avec licence OFL, sont incluses. Les chiffres sont tabulaires. Les règles U+00A0 et U+202 F sont appliquées dans les HTML et dans les valeurs affichées ; aucune couleur ne porte seule un sens. Coral n’est pas utilisé pour le texte. Tous les placeholders sont construits en composants, sans photo réelle, stock ou générée.

Le rapport `qa-summary.json` porte sur les exports et les contrôles locaux : titres et ordre, dimensions, texte PDF et incorporation des polices, débordement, cibles, invités, valeurs fixes, photos privées, délais, clés de renvoi, zones et formulaires de signalement. Le dossier `src/` permet de reconstruire les cadres avec Python et Chromium ; les assets de marque ont une copie intacte dans `assets/brand/`.

Les contrôles HTML sont une maquette locale, sans appel réseau, sans persistance, sans compte, sans paiement et sans publication. Ils enregistrent des événements de revue en mémoire pour examiner les blocages et les intentions. Les garanties de déduplication, d’autorisation, de confidentialité et de délai doivent être raccordées au backend existant. Aucun code du dépôt n’a été modifié, aucune création réelle n’a été envoyée et aucun test d’intégration mobile/API n’a été exécuté dans cette livraison.

Les sources du dépôt ont été lues via le connecteur GitHub. Le registre conserve leurs chemins, leurs SHA et ceux des 39 captures du build de référence. Les spécifications de décembre, le brief présent et les chaînes actuelles priment sur les anciens cadres quand ils diffèrent.
