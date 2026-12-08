# Mon Bro — Design handoff 1

61 états, dans l’ordre du brief. Les fichiers PNG portent une résolution double. Le PDF regroupe les mêmes états avec du texte natif et des signets qui reprennent les titres exacts. Les sources HTML, leur CSS et les fontes Source Sans 3 permettent de modifier les maquettes.

## Consulter les écrans

Décompressez le dossier et ouvrez `index.html`. Chaque ligne ouvre une maquette HTML, son PNG ou la page correspondante du PDF.

Les écrans mobiles partent d’une largeur de 390 points et d’une hauteur de 844 points. Les variantes étroites font 320 points. Les pages plus longues sont exportées sur toute leur hauteur pour laisser lire les champs, leurs messages et les actions. Les onze états Studio mesurent 1 280 × 800 points. Les variantes « 200 % » doublent le texte et laissent le contenu se réorganiser. Sur M02, la navigation Pro se répartit sur deux rangées pour garder ses cinq libellés lisibles.

La ligne « Retour Android » est une annotation du handoff. Elle indique la destination du retour système pour l’état représenté. Les confirmations de sortie conservent le travail jusqu’à la décision de la personne.

## 1. Studio et le second facteur

Le parcours comprend trois étapes successives.

1. Saisir le numéro avec l’indicatif +226 visible.
2. Vérifier le code envoyé au téléphone. La destination est masquée sur cette étape.
3. Vérifier le code actuel à six chiffres de l’application d’authentification.

« S01 / Connexion » montre la troisième étape après la validation du téléphone. Le panneau de téléphone validé indique la destination masquée et permet de modifier le numéro. Un code d’authentification erroné ou périmé affiche « Code incorrect ou expiré. Saisissez le code actuel de votre application. » au plus près du champ. Le formulaire conserve la destination et invite à saisir le code actuel. La session Studio s’ouvre après la validation des deux facteurs. Le lien d’aide conduit à une récupération avec les vérifications requises.

Le formulaire B02 corrige la feuille 10b de handoff 0. Son numéro apparaît en clair pendant la saisie, avec « +226 · Burkina Faso » explicitement libellé. La destination est masquée sur les écrans de code. Le code segmenté est une seule saisie logique qui accepte les six chiffres collés à la fois.

Le délai de renvoi montré à 00:42 est un instant de démonstration du compteur fourni par le serveur. En reprise, le client actualise ce délai et la validité de la vérification. La reprise restitue le numéro et la destination conservée. Le champ du code attend une nouvelle saisie. Les échecs conservent un message générique.

## 2. Approbation et Plans d’offre

M02 utilise deux panneaux distincts, chacun avec son titre, son état, sa conséquence et son pictogramme.

| Panneau | Ce qu’il décide |
| --- | --- |
| Vérification de la boutique | État du dossier commercial, activités autorisées, corrections, restriction ou refus motivé. |
| Plans d’offre | Identité de règlement approuvée par le partenaire, préparation opérationnelle et activation du service. |

« M02 / Plans d’offre en attente » montre une boutique approuvée qui peut répondre aux recherches et confirmer les Prix du Jour. Le panneau suivant présente les vérifications pour les Plans d’offre. L’action de création est bloquée avec son motif à proximité. Le profil de règlement est la prochaine étape proposée.

Dans « M02 / Approuvée », l’éligibilité propre aux Plans d’offre est validée et l’ouverture du service reste explicitement dépendante de son activation. La restriction d’une activité précise et son motif sont exposés dans les états Restreinte et Décision. Les commandes déjà engagées et les dossiers de service restent accessibles selon les droits.

S14 indique les participations payantes désactivées dans tous les environnements hors dev. Le dev utilise le partenaire simulé. Le panneau liste les preuves attendues, la portée d’une modification, son effet et le motif obligatoire.

## Préférences, liens et boutiques

- Les zones habituelles de Ben sont Gounghin, Pissy et Patte d’Oie. Ouaga 2000 est un ajout propre à son plan de télévision. L’état B29 de sortie montre une nouvelle modification de ses préférences qu’il doit confirmer pour l’enregistrer.
- Une inscription conserve les choix de visite et le lien d’origine. Le retour au Plan d’offre vérifie les conditions courantes avant tout engagement.
- Les intérêts restent facultatifs. Une localité inactive propose une ville desservie ou le retour à la découverte.
- La récupération d’accès demande une preuve supplémentaire avant de retrouver les paiements historiques. La récupération aboutie ferme les anciennes sessions.
- M03 affiche Wend Électronique à Pissy comme boutique de départ et Maison Awa à Gounghin comme destination. Les rôles de démonstration diffèrent entre ces deux entreprises. Chaque boutique conserve ses brouillons et son périmètre d’accès.
- M21 illustre l’accès de Debby à une seule boutique, Maison Awa à Gounghin. Les droits de caisse, d’inventaire, de publication et de règlement se lisent séparément.

## Stock, catalogue et opérations

Le stock de télévision reprend le cas du build §09. 50 unités physiques correspondent à un pool de Plan d’offre de 30 unités, cinq réservations ordinaires et 15 unités libres. Le pool de 30 contient 24 paiements confirmés, trois places retenues et trois places disponibles. La tentative d’allouer 30 unités supplémentaires est rejetée et indique le maximum de 15 unités libres.

La fusion de références prévoit une comparaison de marque, variante et conditionnement, puis un aperçu de l’effet. Les anciens identifiants et les libellés historiques restent accessibles sur les transactions. Le dossier Studio montre les pièces protégées, les corrections demandées, le motif et la portée d’une décision.

Les états d’activation et de désactivation d’Ouaga 2000 sont des scénarios alternatifs. Leur aperçu cite Boutique Issa et le plan de télévision de Ben. Les 19 participants acceptant Ouaga 2000 appartiennent au total de 47 personnes et les choix de zones se chevauchent. L’arrêt des nouvelles activités conserve le service des engagements existants.

## Home et données commerciales

B04 conserve la structure d’Entrée de handoff 0. L’état de faible offre expose les absences de plans et de prix récents avec une action adaptée. L’état hors connexion garde les données mises en cache et affiche « Dernière actualisation · 2 décembre à 08:40 ».

La seule carte de Plan d’offre de ce handoff est le ventilateur de Boutique A à Gounghin. Elle montre 12 000 F provisoires, un maximum accepté de 15 000 F, 3 000 F à payer, l’objectif de 10 000 F, 24/30 paiements confirmés, la disponibilité relevée et la clôture du 4 décembre à 18 h. La consultation hors connexion explique la nécessité d’une connexion pour revérifier disponibilité et paiement.

## Données de démonstration

Les personnes, boutiques et références de produit proviennent des sources. Le jour de scénario est le mercredi 2 décembre 2026 à Ouagadougou.

Les numéros « 00 00 00 27 » sont explicitement fictifs. L’adresse détaillée de Maison Awa est un libellé de démonstration. Les horaires de 08:00 à 18:00 du lundi au samedi, les rôles attribués à Ben et Debby, les messages de revue, le compteur de renvoi et les petits compteurs de files illustrent les états demandés. Ces éléments servent de valeurs de maquette. Les états approuvés, refusés, restreints, activés et désactivés représentent des alternatives du scénario.

Les documents sont représentés par des composants de fichier. Les produits utilisent le composant « Photo du produit ». Les logos sont les masters fournis. Les fontes Regular, Semibold et Bold et leur licence SIL OFL sont dans `fonts/`. Le jeu de couleurs et les composants visuels de handoff 0 servent de base.

## Sources et vérification

Le dépôt source est [beurni2/Mon-bro](https://github.com/beurni2/Mon-bro). Les chemins et versions des documents et du brand sont conservés dans `source-manifest.json`.

| États | Références principales |
| --- | --- |
| B01, B02, B03 et B29 | UX §04, §15, §22, §23, §24–25 et build §02–03, §32. |
| B04 | UX §05 et B04 Entrée de handoff 0. |
| M01, M02 et M03 | UX §16, §26 et build §18, §32. |
| M07, M11, M20 et M21 | UX §16, §26 et build §09, §18. |
| S01, S02, S03 et S14 | UX §19–20, §27 et build §19, §32. |
| Largeurs étroites et texte à 200 % | UX §02–03 et §22. |

Les contrôles vérifient les dimensions, le texte natif du PDF, le chargement des trois graisses, l’absence de débordement horizontal, les cibles de 48 points, le contenu des exports et le collage des six chiffres. Le manifeste donne la largeur, la hauteur, l’échelle du texte, la page PDF et le comportement du retour Android pour chaque état.
