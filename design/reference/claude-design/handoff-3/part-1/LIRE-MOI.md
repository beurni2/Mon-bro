# Mon Bro — Design handoff 3, partie 1 — Catalogue

63 états acheteur dans l’ordre exact du nouveau brief. Cette livraison remplace l’ancienne partie 1 du handoff 3. Les anciennes parties 1 et 2 ne servent pas de référence de conception. Les composants et la continuité visuelle viennent des handoffs 0, 1 et 2 et des masters de marque fournis.

## Contenu

Chaque état possède un PNG à 2×, une page PDF avec texte natif sélectionnable et une source HTML modifiable. Le PDF compte exactement 63 pages, sans couverture ajoutée. Les signets PDF, les titres HTML, les métadonnées des PNG et `manifest.json` conservent les noms du brief.

Les cadres mesurent 390 points de large et au moins 844 points de haut. Le contenu complet reste visible sur des pages plus longues. F62 mesure 320 points de large. F60, F61 et F63 présentent le texte à 200 %. Les fontes Source Sans 3 Regular, Semibold et Bold et la licence OFL sont incluses.

Après extraction du ZIP, ouvrir `index.html` pour accéder aux cadres, PNG, sources HTML, pages PDF et notes. Les spécifications utilisées et leurs empreintes sont dans `sources/` et `source-manifest.json`. Le brief est conservé dans `brief.txt`.

## Autorité des sources

Le nouveau brief est appliqué en premier. Les spécifications Catalogue V1 et AI Shopping Intelligence V1.1 de décembre gouvernent les identités de produit, la photographie, les inscriptions par boutique et les destinataires d’une recherche. Les règles de paiement, de stock, de réservation et de retrait du V1 continuent de s’appliquer. Les invariants et décisions du dépôt ont été relus pour cette livraison.

B06 conserve la structure du rendu de la page 9 du PDF UI/UX, avec le produit choisi en tête et le budget privé à proximité de son champ. Il ne conserve ni sélection libre de catégorie, ni champ libre qui remplacerait l’identité catalogue. La description personnelle de Ben reste un champ distinct. B23 reprend l’ordre du rendu de la page 11, montant, boutique, retrait et accès au code.

## D1 — Le code de retrait

Le code est masqué à l’ouverture de B23. Ben vérifie d’abord le produit et les 125 000 F CFA, coche la confirmation, puis choisit « Afficher mon code ». Le bouton reste désactivé avant cette vérification.

F44, F62 et F63 sont exportés après la confirmation afin de montrer le code et son expiration. Leurs sources HTML s’ouvrent avant confirmation et permettent d’essayer la case et le bouton. Le code fictif est 000027. Il n’est jamais enregistré dans le stockage local de cette maquette.

Ben peut le garder affiché pendant l’attente, y compris si la connexion tombe après son affichage, tant que B23 reste ouvert et que le retrait n’a pas expiré. Le code est gardé en mémoire seulement. Quitter B23 efface cet affichage. Une réouverture hors connexion correspond à F48, avec les détails de la dernière actualisation et aucun code. Le commerçant valide toujours la remise auprès du serveur.

Une expiration, une contestation ou une remise connue retire la possibilité d’utiliser le code. Les sources HTML illustrent l’affichage et sa confirmation. Elles ne valident aucun retrait réel et ne simulent pas un serveur de remise.

## D2 — Les offres et les messages dans Recherches

F21 sépare trois informations. « 2 offres » est le nombre total. « 1 nouvelle offre », avec une étiquette, concerne Wend Électronique · Pissy. « 1 nouveau message », avec une bulle, concerne Maison Awa · Gounghin. Les liens « Comparer les 2 offres » et « Ouvrir le nouveau message » ont des destinations distinctes. Lire un message ne change pas le nombre d’offres.

## Le produit avant la recherche

F02 montre uniquement la famille et les modèles du catalogue. Aucune boutique n’est un résultat, aucun tarif de vente n’est affiché, et aucune opportunité d’un autre parcours n’est proposée. Le nombre de boutiques est un agrégat d’inscriptions de produits compatibles dans les zones choisies. Il ne garantit ni stock ni prix.

F03 place les deux modèles côte à côte avec leur marque et leur résolution. La famille permet de garder toutes les marques avec écran 43 pouces, Smart TV et Wi-Fi exigés. Les fixtures ne donnent aucune résolution de modèle. Les deux fiches indiquent donc « Non renseignée ». Aucune résolution Full HD ou 4K n’est inventée.

F06 porte le produit de catalogue, puis les caractéristiques. L’écran est fixé à 43 pouces par la famille. Smart TV et Wi-Fi sont obligatoires. « Je ne sais pas » pour la résolution reste une préférence sans filtre obligatoire. Le récit ne fixe aucune durée minimale de garantie. Le champ et l’aperçu montrent donc « Non précisée ». Chaque boutique indique sa garantie dans son offre.

Ben accepte les alternatives avec son accord avant de réserver. Sa propre description est conservée. Le budget est un total pour toute la quantité. F08 passe à 2 articles sans changer les 150 000 F CFA. Aucune voix ni microphone n’est dessiné et aucun champ de note privée n’est ajouté.

## Les nombres de boutiques

Le récit fixe trois boutiques destinataires dans les zones initiales. Pour dessiner les comptes par modèle et l’extension géographique, la livraison utilise un jeu d’inscriptions synthétiques explicite, dans `fixtures.json`. Il ne décrit aucune boutique réelle.

| Boutique | Produit inscrit dans ce jeu |
| --- | --- |
| Wend Électronique · Pissy | Hisense 43″ Smart TV Wi-Fi |
| Maison Awa · Gounghin | Hisense 43″ Smart TV Wi-Fi et TCL 43″ Smart TV Wi-Fi |
| Boutique A · Gounghin | TCL 43″ Smart TV Wi-Fi |
| Boutique Issa · Ouaga 2000 | TCL 43″ Smart TV Wi-Fi |

Les zones initiales donnent 3 boutiques uniques pour la famille, 2 pour Hisense et 2 pour TCL. Les deux comptes de modèles ne s’additionnent pas, car Maison Awa vend les deux. F14 ajoute Ouaga 2000 uniquement pour cette recherche et passe à 4 boutiques uniques. Mes zones reste Gounghin, Pissy et Patte d’Oie.

Les résolutions inconnues ne satisfont pas une exigence 4K. F16 applique cette exigence supplémentaire et obtient zéro inscription compatible. Il permet de revoir les exigences, d’ajouter des zones ou de conserver le brouillon. Il n’affiche aucune action de publication et n’envoie rien à une catégorie de commerçants.

Ces comptes sont calculés depuis les inscriptions du jeu de maquette. Ils ne constituent pas une mesure du marché réel. Les disponibilités inconnues ne sont jamais présentées comme du stock confirmé.

## Suggérer un produit manquant

F04 et F11–F12, puis F26–F28, représentent une variante de scénario avant publication de la référence TCL dans le catalogue. Le catalogue complet du parcours principal est une autre situation du même jeu. Cela permet d’utiliser uniquement les produits nommés par le brief sans inventer une troisième télévision ou une marque.

F11 envoie la suggestion à l’équipe catalogue. Sa photo est privée et réservée à cette équipe. La recherche reste un brouillon sur ce téléphone. F12 n’annonce aucune date d’ajout et ne publie rien auprès des boutiques.

F26 sépare les recherches publiées des brouillons privés. F27 permet de répondre à la question de l’équipe catalogue depuis le suivi. F28 montre le nom officiel et la photo de catalogue après ajout. Ben doit vérifier l’identité puis reprendre son brouillon et publier lui-même. L’approbation d’une suggestion ne crée aucune recherche marchande automatiquement.

## Les trois usages de photo

| Usage | Libellé et destinataires |
| --- | --- |
| Catalogue d’une famille | « Photo du catalogue », « représentative » et état manquant |
| Catalogue d’un modèle | « Photo du catalogue », « exacte » et état manquant |
| Article proposé par une boutique | « Photo de l’article proposé », dans une zone séparée |
| Référence jointe à une recherche | « Photo de référence · privée », partagée seulement avec les boutiques autorisées à répondre |
| Référence d’une suggestion | « Photo de référence · privée », réservée à l’équipe catalogue |
| Preuve d’assistance | « Photo de preuve », liée au dossier |

Les mots « exacte » et « représentative » restent identiques dans tous les cadres. Aucun fichier photographique n’est inclus. Les illustrations sont uniquement les états manquants autorisés par le brief. Les visuels catalogue ne prouvent jamais l’état physique de l’article proposé. Les photos de cet article sont dessinées séparément dans F29, F30, F34 et F61.

Les placeholders sont ceux de la conception et du jeu synthétique. Ils ne remplacent pas l’approbation des images réelles requise pour la publication en production.

## Ce que voient les boutiques

F15 isole le produit, son visuel représentatif, les exigences, préférences, état, quantité, garantie, alternatives, description, photo de référence et zones dans « Ce que les boutiques verront ». Le budget se trouve dans une carte distincte « Visible uniquement par toi », avec « Ton budget reste privé. »

Aucun nom ou téléphone de Ben n’est ajouté à cet aperçu. F17 illustre le cas explicitement demandé d’un numéro fictif saisi dans la description. L’avertissement permet de corriger le texte ou de publier tel quel. Les comptes et notifications ne publient jamais le champ de budget privé.

F19 indique que seules les boutiques de ces zones ayant enregistré un produit correspondant reçoivent la recherche. Chaque offre et conversation reste privée. Trouve-moi ça ne contient ni Prix du Jour, ni Plan d’offre, ni Plan d’achat dans ses résultats ou ses propositions.

Accueil conserve ses trois entrées. B31 est la vitrine distincte, atteinte depuis une offre, un retrait ou un lien, jamais un résultat B05. Ses informations publiques peuvent donc montrer les opportunités propres à cette vitrine, sans transformer les offres privées de Ben en prix publics.

## Versions, alternatives et historique

F30 est une variante où Ben avait demandé l’Hisense exact en autorisant les alternatives. Maison Awa a enregistré les deux modèles dans les fixtures. Son TCL est proposé comme autre produit, avec « Alternative », le changement de marque nommé et l’accord explicite de Ben. Les montants, boutique et garantie restent ceux du TCL fourni par le brief.

F31 montre d’abord la nouvelle demande de 2 articles. Les offres précédentes restent pour 1 article et portent « À reconfirmer ». Elles ne peuvent pas être réservées.

F32 retire le TCL de la comparaison de la recherche devenue 4K obligatoire. L’ancienne offre reste dans l’historique. Le message est exactement « Cette offre n’est plus disponible pour ta recherche modifiée. » Aucune raison de retrait n’est exposée. Les actions de l’offre sont désactivées. Une résolution inconnue n’a pas été convertie en affirmation technique.

F33 et F40 utilisent 135 000 F CFA comme nouveau montant d’une offre Hisense pour illustrer une modification, avec l’ancien 125 000 F CFA visible. Ce sont des variantes de test. Le parcours principal reste à 125 000 F CFA. Une nouvelle vérification est nécessaire avant réservation.

## Dates, retrait et support

La recherche principale commence le 2 décembre 2026 à 10 h et expire le 9 décembre à 10 h. Les offres expirent le 4 décembre à 18 h. La réservation est faite le 2 décembre à 14 h et se termine le 3 décembre à 14 h. F01 est le lendemain à 9 h. F44 est à 11 h. Dans le parcours réussi, la remise a lieu le 3 décembre à 12 h et l’avis à 12:10.

La règle générale garde au moins 24 heures. Si l’échéance tombe pendant une fermeture, elle est reportée à la fin de la prochaine période d’ouverture. Une réservation faite avant une suspension conserve son retrait jusqu’à son échéance et son accès au support.

F25 rouvre la recherche pour un autre article le 9 décembre à 10:05, avec expiration au 16 décembre à 10:05. Les anciens engagements ne sont pas réutilisés. F58 est une variante du dimanche 6 décembre, avec prochaine ouverture le lundi 7 décembre à 8 h. Les prix du 2 décembre ne sont plus actuels à cette date.

Le reçu distingue le paiement au comptoir, 125 000 F CFA, et 0 F CFA en ligne. Les cinq évaluations restent séparées. Un achat ne reçoit qu’un avis. Le dossier d’assistance est une variante où aucun article n’a été remis et aucun paiement reçu. Sa résolution annule la réservation, invalide le code et ne crée aucun remboursement fictif.

Les états d’annulation, de refus, de changement ou de contestation représentent des branches de scénario. Ils ne décrivent pas tous le même déroulement successif.

## Vitrines et données non fournies

Maison Awa · Gounghin conserve les détails publics de F42, ses horaires et sa catégorie. Le Prix du Jour public du riz à 14 500 F CFA reprend le handoff 0. Le tarif TCL privé de Ben n’est jamais exposé sur la vitrine. Maison Awa · Pissy n’hérite ni prix, ni stock réservable, ni avis de Gounghin.

Les avis publics affichent les cinq notes, « Achat vérifié », le mois et une seule réponse de la boutique. Aucun nom d’acheteur, prix d’achat ou référence de reçu n’y apparaît.

F59 dessine la fiche inactive. La carte restreinte supplémentaire ne tient pas à côté dans les 390 points. Pour l’intégration, elle conserve « Boutique vérifiée » et « Certaines activités de la boutique sont restreintes par l’équipe Mon Bro. », conformément au brief. Une fiche réelle affiche son seul état actuel.

Les horaires lundi–samedi de 8 h à 18 h et dimanche fermé reprennent la structure de F42 du handoff 1. « Pissy · rue du marché » est l’adresse illustrative du rendu B23, affectée à la boutique du récit. Les sources ne donnent aucun repère plus précis pour Maison Awa. Les fiches indiquent « Repère non renseigné. » Les messages, commentaires, notes d’avis, horaires d’événements secondaires et identifiants sont des exemples de présentation. Les données validées de chaque boutique devront les remplacer dans le produit.

## Vérification et portée

La livraison contrôle les 63 titres et leur ordre, les PNG à 2×, le texte natif et les fontes du PDF, les chiffres tabulaires, les espaces typographiques, les dimensions, les cibles tactiles de 48 points et les débordements horizontaux. Elle vérifie la séparation des résultats B05, les comptes de boutiques, le budget hors aperçu marchand, l’absence de publication dans les cas sans produit ou sans boutique, la confidentialité des suggestions, la distinction des photos et la révélation du code.

Les tokens de marque sont inchangés. Aucun token supplémentaire n’est créé. Les nouvelles règles CSS composent les modèles côte à côte, les libellés photo, les états de suggestion, les échanges et l’affichage du code avec les valeurs existantes.

Il s’agit d’un handoff de conception et de sources HTML locales. Aucun dépôt n’est modifié, aucun fournisseur AI n’est appelé et aucune recherche, réservation, publication ou transaction réelle n’est exécutée.
