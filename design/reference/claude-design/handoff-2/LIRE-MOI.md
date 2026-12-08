# Mon Bro — Design handoff 2

54 états dans l’ordre du brief. Le dossier contient les PNG en résolution double, le PDF avec son texte natif, les fontes Source Sans 3 et les maquettes HTML modifiables. Les signets du PDF et le manifeste reprennent les titres exacts.

Ouvrez `index.html` après décompression pour accéder à chaque état. Les vues mobiles partent de 390 × 844 points. Les variantes étroites font 320 points. Les pages longues sont exportées sur toute leur hauteur, comme permis dans le brief. Les 27 vues Studio de bureau font 1 280 × 800 points. La ligne « Retour Android » annote le retour système et sa destination.

## 1. L’entrée Espace Pro dans Moi

L’entrée conserve la même position pour tous les comptes connectés, sous **Mes préférences** et au-dessus de **Me déconnecter**. La carte porte le titre **Espace Pro**, la ligne « Crée ou gère ton activité. » et l’action **Accéder à Espace Pro**.

| Situation du compte | Destination après l’action |
| --- | --- |
| Première entreprise à créer | M01 / Entreprise, puis première boutique. |
| Dossier d’inscription déjà commencé | Reprise du dossier et de ses éléments enregistrés. |
| Accès à une entreprise et à une boutique | Accueil Pro de la dernière boutique autorisée, avec contrôle du rôle actif. |
| Invitation en attente pour le numéro vérifié | M21 / Invitation reçue avant l’ouverture des activités accordées. |

Le libellé de l’entrée fonctionne avant comme après la création d’une entreprise. Les permissions de la boutique déterminent les activités disponibles une fois dans Espace Pro.

Le Moi d’une visite sans compte présente la connexion et les zones temporaires sur ce téléphone. La connexion conserve ces choix publics. Le compte connecté affiche le numéro masqué, avec seulement les deux derniers chiffres lisibles.

## 2. Les tab bars à 200 %

Les libellés suivent la taille de texte demandée. Le rôle compact de 12 points devient 24 points à 200 %.

- **Acheteur, quatre destinations** — deux colonnes sur deux rangées, dans l’ordre Accueil, Recherches, Bons plans, Moi.
- **Espace Pro, cinq destinations** — trois destinations sur la première rangée, deux sur la seconde, dans l’ordre Accueil, Demandes, Offres, Ventes, Boutique.

L’icône, le texte, la graisse et le repère de destination active se conservent. Chaque zone interactive mesure au moins 48 points. Le contenu peut défiler au-dessus de la navigation. Les états 48 et 49 montrent les deux compositions sur des pages longues, avec leurs libellés agrandis.

## 3. Les chiffres des codes Studio

Retenir les **chiffres visibles** pour les six cellules Studio, conformément au comportement actuel du build. La saisie, la correction, le collage et le remplissage automatique portent sur une seule valeur logique. Les destinations de téléphone restent masquées sur les étapes de code.

Les exemples de Studio utilisent **000027**, explicitement fictif. L’état B02 / Code / Indisponible reprend la présentation masquée de handoff 1 pour le code acheteur.

La séquence Studio reste numéro, code SMS, puis application d’authentification. Le compte qui doit configurer son second facteur passe par l’enrôlement après le téléphone vérifié. La validation du code de l’application termine cette configuration. Un code incorrect ou expiré garde le message de handoff 1 près du champ. Un compte bloqué présente le déblocage par un administrateur comme étape nécessaire.

### Enrôlement de démonstration

Le QR est un véritable motif de QR vectoriel, portant le texte « MON BRO - QR DE DEMONSTRATION - AUCUN COMPTE ». La clé affichée consiste en groupes **DEMO**. Ce QR et cette clé illustrent la mise en page de l’enrôlement et ne configurent aucun compte.

L’écran porte les deux textes demandés, « À ajouter avant le 2 décembre à 08:50. » et « La clé ne s’affiche qu’une fois. Ne la copiez nulle part ailleurs. ». En produit, le serveur fournit la clé et l’échéance de la configuration en cours. Les exports de maquette utilisent exclusivement les données de démonstration indiquées.

## États vides, erreurs et accès

- B01 utilise « Bon retour sur Mon Bro ! », sans inférer le genre.
- B02 conserve le numéro après un défaut de connexion. Le délai de limitation et le renvoi viennent du serveur.
- Quand le serveur indique un délai, le panneau affiche « Trop d’essais. Réessaie dans 00:42. ». En l’absence de délai, il affiche « Trop d’essais. Réessaie plus tard. ». Le deuxième texte est une variante du même panneau.
- Le code saisi reste dans le formulaire ouvert pendant l’indisponibilité du service. La reprise après interruption conserve le numéro et remet le champ de code en attente de saisie.
- B08 présente l’emplacement des futures recherches. Les listes vides de B15 conservent l’action **Créer un Plan d’achat**.
- L’accès au stock refusé explique le rôle requis et le droit que le propriétaire peut accorder.
- L’invitation indique Maison Awa, Gounghin, le rôle Caisse, les trois activités accordées et une fin d’accès **Sans date de fin**. L’accès commence après l’acceptation par le compte du numéro invité vérifié.
- Les files Studio distinguent **Aucun dossier à traiter** de **Aucun résultat pour ces filtres**, avec l’actualisation ou l’effacement des filtres adaptés.

## Géographie, catalogue et preuves

### Géographie

Le périmètre de démonstration contient une localité, Ouagadougou, quatre zones et six boutiques. Gounghin compte deux boutiques, Pissy deux, Patte d’Oie une et Ouaga 2000 une.

Les aperçus d’activation et de désactivation indiquent quatre zones actives concernées, six boutiques et zéro opportunité publiée pour le scénario Stage 1. Les états Active et Inactive sont des alternatives de scénario. Les aperçus exposent des comptes et leur effet. L’historique porte le nom de l’opérateur, son rôle, l’heure, le changement et le motif.

Un aperçu expiré ou rendu périmé par un changement de données demande un nouvel aperçu. La décision ne peut être appliquée qu’après cette actualisation. Une action inverse part aussi d’un nouvel aperçu. La désactivation conserve les enregistrements et le service des transactions existantes.

### Catalogue et stock engagé

Les propositions suivent les décisions prévues dans le dépôt. Elles peuvent être ajoutées au catalogue, rattachées à une référence existante ou refusées avec un motif visible de la boutique.

La cible de fusion se choisit avant l’aperçu. La fusion bloquée reprend le stock de télévision de build §09, avec 50 unités physiques, 5 réservations ordinaires, 30 unités **Alloué au Plan d’offre** et 15 libres. La fusion attend la résolution des unités engagées. Après une fusion permise, les identifiants et libellés historiques restent rattachés aux prix, offres et transactions.

### Documents protégés et conflits

Le motif de consultation précède la préparation du lien. Le lien prêt est accompagné de son échéance et d’une action **Ouvrir hors de Studio**. Le document est représenté par son nom et un composant de fichier. Son contenu s’ouvre dans une fenêtre extérieure à Studio. À expiration, la nouvelle demande repasse par la confirmation du motif.

Un conflit de version demande de recharger le dossier avant de décider. Le motif déjà saisi reste disponible pour lecture. La confirmation est bloquée sur l’aperçu périmé.

### Interrupteurs et administration

L’aperçu d’un interrupteur décrit la portée, les comptes concernés et l’effet, puis mène au motif et à la confirmation. L’historique propose une prévisualisation du retour en arrière. Les participations payantes hors dev portent l’état **Désactivées**.

Le rôle Support voit un refus explicite sur l’écran réservé à l’administration, avec un retour aux dossiers. Le pied du rail y affiche **Ben · Support**. Les autres rails Studio affichent **Ben · Administration**.

## Typographie française

Le texte visible applique les séparateurs du brief.

| Usage | Caractère |
| --- | --- |
| Avant F, !, ?, les deux-points et le point-virgule | Espace insécable U+00A0. |
| Entre les groupes de trois chiffres | Espace fine insécable U+202 F. |
| Entre F et CFA | Espace insécable U+00A0. |
| Heure entière et h | Espace insécable U+00A0, par exemple 18 h. |
| Heure avec minutes | Forme 08:40, avec les chiffres réunis. |

L’exemple monétaire devient **15 000 F CFA**. Les horaires d’ouverture emploient **8 h** et **18 h**. Les noms Plan d’achat, Plan d’offre et Prix du Jour gardent leurs majuscules. La composition réutilise les couleurs et les composants des handoffs précédents. Les trois fontes Regular, Semibold et Bold et leur licence SIL OFL sont dans `fonts/`.

## Données de maquette et contrôles

Le jour du scénario est le mercredi 2 décembre 2026 à Ouagadougou. Les numéros 00 00 00 27 et les destinations masquées sont fictifs. L’invitation utilise une autre terminaison fictive, 42. Les délais 00:42, l’expiration de lien à 09:10, les motifs de revue et les valeurs de files illustrent les états. Les états d’accès, d’activation, de refus et de fusion représentent des alternatives.

Le dossier reprend le dépôt [beurni2/Mon-bro](https://github.com/beurni2/Mon-bro). Les chemins et versions des sources sont répertoriés dans `source-manifest.json`. Les fichiers de marque et les composants des handoffs 0 et 1 fournissent la base visuelle.

Le manifeste associe chaque titre à son PNG, sa source HTML, sa page PDF, ses dimensions, son échelle de texte et son retour Android. Les contrôles portent sur les 54 titres et leur ordre, le texte natif, les fontes, les PNG à 2×, les cibles de 48 points, le débordement horizontal, la saisie des codes et la ponctuation.
