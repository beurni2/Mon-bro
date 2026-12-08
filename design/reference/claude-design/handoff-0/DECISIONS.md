# Mon Bro — Design handoff 0

23 écrans corrigés et 22 feuilles couvrant les 14 familles de composants. Les écrans B, M, S et W correspondent respectivement à l’application acheteur, à l’Espace Pro, au Founder Studio et au web public.

## Consulter et modifier

Décompressez le dossier, puis ouvrez `index.html`. Chaque entrée donne accès à la maquette HTML modifiable, à son PNG en résolution double et à la page correspondante du PDF. Les signets du PDF reprennent les titres du brief. L’index et les maquettes fonctionnent hors connexion.

Les largeurs sont exprimées en points logiques. Un écran mobile standard de 390 points donne un PNG de 780 pixels de large. Les pages longues montrent le contenu déroulant en entier avec la barre d’action en bas. Sur téléphone, l’action reste accessible au-dessus de la zone système et le dernier élément peut défiler au-dessus de la barre. Studio S10 mesure 1 280 × 800 points, soit 2 560 × 1 600 pixels.

Les trois fontes Source Sans 3 livrées dans `fonts/` couvrent les graisses Regular, Semibold et Bold. Installez-les pour modifier le texte du PDF dans un éditeur vectoriel compatible. Pour corriger plusieurs écrans, modifiez les sources dans `editable/` et leur feuille de style commune. Les seules lettres dessinées en contours appartiennent à la signature de marque fournie.

## Noms des expériences

Le brief révisé du 7 décembre impose « Plan d’achat », « Plan d’offre » et « Prix du Jour » avec leurs majuscules, y compris en milieu de phrase et au pluriel. Cette règle s’applique aux titres, badges, boutons, libellés de composants et notes du présent handoff.

## 1. Comment distinguer une information, un paiement et un prix provisoire ?

| Cas | Traitement et lecture | Exemple |
| --- | --- | --- |
| Fourchette de Prix du Jour | Surface claire, montant en encre, nombre de boutiques et unité de comparaison | B11 affiche 14 000–15 000 F pour trois boutiques vendant la même référence. |
| Notice géographique | Surface claire, bord de contrôle, pictogramme de localisation et titre qui nomme la restriction | B34 affiche « Hors de tes zones pour ce plan » et propose d’ajouter la zone de retrait. |
| Paiement ou remboursement en cours | Surface claire, état écrit, pictogramme de suivi et action de consultation | B19 demande d’attendre la confirmation. B21 sépare le prix final de la somme à rembourser. |
| Dossier à vérifier | Badge neutre et panneau d’instruction avec la preuve disponible | S10 distingue le retour attendu du retour confirmé. |
| Succès ou échec | Coche et état écrit pour un succès confirmé. Bord critique et message explicite pour un échec confirmé. | Les variantes de la famille 07 précisent la conséquence et l’action autorisée. |
| Plan d’offre et progression | Pastille jaune pour le palier actuel, doublée du libellé « Actuel ». Teinte jaune douce pour le plan ou sa progression. | B16 fixe le prix provisoire à 13 500 F lorsque 17 paiements sont confirmés. |

La participation payée entre dans le compteur après confirmation du prestataire. L’ouverture d’un suivi de paiement ou de remboursement relit son état. Une réponse incertaine conserve le suivi de l’instruction existante.

## 2. Quel libellé pour le compteur ?

Retenir **« paiements confirmés »** pour les Plans d’offre avec acompte comme pour ceux payés intégralement. Le compteur représente les participations individuelles confirmées. Un nouvel essai pour la même participation conserve une seule place. Identifier le mode et le montant sur les lignes « Acompte obligatoire » ou « Paiement intégral » et « À payer maintenant ».

Les vues illustrent des moments distincts de la même campagne. À 17/30, le ventilateur vaut provisoirement 13 500 F. Trois paiements supplémentaires ouvrent le palier de 12 000 F. À 24/30, six paiements supplémentaires ouvrent celui de 10 000 F. Pour un paiement intégral de 15 000 F avec prix final de 10 000 F, le retrait coûte 0 F et la différence à rembourser est de 5 000 F. L’état « Remboursement confirmé » exige la preuve du prestataire.

Un Plan d’achat compte séparément les « acheteurs intéressés ». Rejoindre le plan de Ben ou élargir ses zones vaut uniquement pour ce plan. Dans l’exemple, 47 personnes distinctes acceptent Gounghin (38), Pissy (32), Patte d’Oie (26) ou Ouaga 2000 (19), avec des choix multiples. Une boutique d’Ouaga 2000 peut atteindre 19 personnes. Si Debby ajoute cette zone, ce nombre passe à 20 pour 47 personnes au total. L’autorisation de payer pour une offre concrète intervient ensuite.

## 3. Où placer les remboursements dans Studio ?

Ordre du menu principal : **Marchés · Catalogue · Boutiques · Demandes et offres · Finances · Litiges · Paramètres.** Le dossier présenté se trouve sous **Finances → Remboursements → RF-1028**. L’instruction de remboursement porte la référence distincte **IR-4827**. Le montant demandé, le montant effectivement retourné et la chronologie permettent de rapprocher les deux références.

« Vérifier le statut » relit l’instruction existante. Pour une action financière distincte, montrer le dossier, la personne, le montant, le motif et l’effet attendu dans le panneau de révision. Le droit associé au rôle détermine qui peut soumettre et qui peut approuver. À 390 points, le menu se replie et les montants, les preuves et les actions se suivent dans une seule colonne.

## 4. Où employer le corail ?

Le corail #E05C48 sert au petit point décoratif du badge « Plan d’achat ». Le texte reste en encre #172D25 et le fond utilise le corail doux #FBE0D6. B33 reprend ce fond pour « Prix souhaité ». Le libellé garde son sens en niveaux de gris. Toutes les couleurs de rôle proviennent du jeu de jetons fourni.

## Données de démonstration et champs à compléter

| Écran | Données et choix de dessin |
| --- | --- |
| B15 · Riz | Le prix provisoire est de 12 500 F, l’objectif de 12 000 F, le compteur de 62/75. Le maximum accepté et le paiement initial restent « À confirmer ». |
| B15 · Kit solaire | Le prix provisoire est de 75 000 F, l’objectif de 65 000 F, le compteur de 18/25. Le maximum accepté et le paiement initial restent « À confirmer ». |
| B15 · Conditions incomplètes | Les deux cartes donnent accès au détail. Avant d’ouvrir un paiement, la boutique renseigne les conditions manquantes et le système vérifie disponibilité et clôture. |
| B09 · Comparaison privée | Les modèles, prix et garanties viennent des références. Pour montrer les champs demandés, les deux offres illustrent un article en stock, des frais de 0 F et une expiration le 4 décembre à 18 h. |
| B11 et M17 · Boutiques | B11 conserve trois niveaux de prix et utilise trois boutiques de la liste autorisée dans les deux zones affichées. M17 utilise Maison Awa à Gounghin pour l’exemple de remise. |
| M08 · Huile | « Marque du Marché · bidon de 5 L » reprend la marque de démonstration autorisée pour illustrer un conditionnement complet. |
| S10 · Instruction | IR-4827 est une référence de démonstration distincte du dossier RF-1028. |

Le jour de référence est le mercredi 2 décembre 2026 à Ouagadougou. La clôture du ventilateur intervient le 4 décembre à 18 h et le retrait se déroule du 5 au 7 décembre. Les vues de résultat et de suivi montrent la suite chronologique de ce scénario.

## Points de vérification

- Sur B16, comparer le maximum, le prix provisoire, le paiement immédiat et le solde estimé. Les quatre paliers restent lisibles sur 320 points et avec du texte à 200 %.
- Sur B17, le motif de blocage se trouve à côté du consentement initialement décoché. L’action « Payer 3 000 F CFA » devient disponible une fois les conditions acceptées.
- Les champs OTP représentent une seule saisie à six chiffres. Le fichier HTML de la famille 10b accepte le collage des six chiffres en une fois et les présente en six segments masqués.
- Le PDF conserve du texte natif. Le PNG correspond à l’artboard de même titre. Les galeries utilisent le composant « Photo du produit ». Les contrôles ont une cible d’au moins 48 points et le focus utilise un décalage de 2 points.
