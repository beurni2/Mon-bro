# Mon Bro — Design handoff 4, partie 4

45 états de Recherches pour l’acheteur : liste, historique, détail et conversations, gestion de la recherche, modifications et suggestions de produits. Référence de contenu : mercredi 2 décembre 2026, Ouagadougou. Les scènes d’expiration et de réouverture sont des projections de ce cycle de vie, pas une modification de la date de référence.

## Fichiers et lecture

Après extraction, ouvrir `index.html`. Chaque état donne accès à son PNG complet à 2×, à son HTML modifiable et à sa page du PDF. Les 45 cadres gardent exactement les titres et l’ordre du brief. Les titres sont aussi inscrits dans les métadonnées PNG, les titres HTML, les signets PDF et le manifeste. Le nom de fichier conserve le numéro F01–F45 et le slug fourni.

Les cadres mesurent 390 points de large et au moins 844 points de haut. Les formulaires longs sont rendus entièrement : les dimensions du manifeste décrivent le contenu défilant, pas une taille de texte réduite. Le dock est dessiné à la suite du contenu pour permettre sa revue complète ; dans le build, il reste au bas du viewport avec le dégagement nécessaire sous le dernier champ. La ligne « Retour Android » est une annotation de handoff, hors du produit. Aucun cadre n’a de barre d’état du téléphone.

Le PDF conserve du texte sélectionnable avec Source Sans 3 incorporée. Les fontes Regular, Semibold et Bold et leur licence OFL sont incluses. Les images du catalogue sont des placeholders portant « exacte » ou « représentative ». Une photo privée de référence reste un placeholder distinct sans adresse ni aperçu. Aucune photographie réelle, stock ou générée n’a été utilisée.

## Question de conception — Conversations et offres

**Placer Conversations immédiatement sous le bloc des offres et son bouton Comparer les offres, avant l’expiration, les zones et les commandes de gestion.** Les conversations sont un bloc propre de la recherche, jamais une sous-liste d’une offre. Ce placement fonctionne aussi pour une boutique qui écrit avant sa première offre.

Le bloc des offres dit « 2 offres reçues » et ouvre la comparaison. Une carte de conversation dit le nom de la boutique et sa zone, puis « Dernier message le … ». La liste est classée par dernier message décroissant ; les fils sans message viennent ensuite. Une conversation fermée porte son statut en mots devant l’information de dernier message. La carte entière ouvre le fil existant par son identifiant de conversation ; elle n’a pas besoin d’une offre à ouvrir.

F08 montre Maison Awa · Gounghin à 12:45, Wend Électronique · Pissy à 11:05 en lecture seule, puis Boutique A · Gounghin sans message. Ces deux dernières cartes complètent les états requis avec les boutiques autorisées du brief ; elles remplacent les noms hors fixture des anciennes captures (« Boutique Awa », « Kiosque Ténin »).

Le build actuel donne un dernier message, pas un compteur de messages non lus sur cette lecture. Le cadre n’invente donc ni « nouveau message » ni compteur rouge. Si un état de lecture vérifié est ajouté, les composants de la partie 3 peuvent porter séparément « 1 nouveau message » et « 1 nouvelle offre ». Ne jamais additionner les deux en « réponses ». Cette variante est décrite dans les composants de revue, à activer seulement avec les données serveur nécessaires.

## Liste, historique et données conservées

F01–F04 et F45 sont des pages d’onglet : Recherches est leur titre propre, sans faux en-tête avec flèche de retour. La navigation basse garde Recherches sélectionné. Les chips En cours et Historique ont une sélection écrite et cochée ; la carte d’une recherche ouvre son détail, pas directement une offre.

F02 montre les quatre statuts demandés. Les titres sont limités aux produits du brief et aux anciennes recherches synthétiques du même univers : le ventilateur et les trois identités de téléviseur. Les dates passées et leurs comptes sont des données de maquette, pas de nouveaux produits ou de nouvelles règles. La liste courante n’a qu’une recherche publiée, celle du scénario ; aucune deuxième recherche n’a été inventée pour remplir l’espace.

F04 dessine une liste déjà lue et conservée par ses champs de résumé autorisés. F05 dessine un détail gardé en mémoire pendant la session, avec le budget encore présent uniquement dans cette mémoire. La liste persistée ne doit pas inclure ce budget, le texte d’une offre privée ou les messages. Le panneau indique la dernière actualisation ; les commandes qui modifient la recherche sont indisponibles hors connexion. La consultation d’offres déjà gardées reste un chemin de lecture, sans réservation.

Les variantes sans donnée conservée sont dans `review-patterns.html` : « Connecte-toi à Internet pour voir tes recherches. » pour la liste, « Ta suggestion s’affichera quand le réseau reviendra. » pour la suggestion. Ne pas laisser entendre qu’un détail existe localement après relance si seule sa carte de résumé a été conservée.

F06 utilise exactement le même message pour une recherche absente ou qui n’appartient pas à l’acheteur. Il ne révèle ni identité, ni produit, ni boutique, ni montant. F10 ne révèle aucune raison de retrait par Mon Bro. F11 conserve le produit et les offres historiques mais prévient qu’aucune nouvelle boutique ne recevra cette identité archivée.

## Fermer, rouvrir, prolonger et ajouter des zones

F12 est une confirmation avant fermeture : les offres déjà reçues restent consultables, et la fermeture est définitive. Retour Android et Garder ma recherche ne ferment rien. F13 est la confirmation distincte avant de rouvrir une recherche terminée pour un autre article ; les anciennes offres doivent être confirmées de nouveau. Un achat antérieur et sa réservation gardent leur historique ; la réouverture ne les répète pas.

F14 est une réouverture après expiration, différente de F13. L’exemple est rouvert le 9 décembre à 10:05 avec une expiration donnée par le serveur au 16 décembre à 10:05. La recherche est active, sans nouvelle offre pour le moment ; les deux anciennes restent dans Historique. La réouverture ne ressuscite pas leur prix ou leur validité. F15 donne un exemple de prolongation demandée le 2 décembre à 14 h et une expiration reçue au 9 décembre à 14 h. Dans le build, les dates proviennent de la réponse serveur ; le téléphone ne calcule pas sa propre échéance à partir de son horloge.

F16 ajoute des zones à la recherche publiée. Les trois zones existantes sont cochées et fixes ; seul Ouaga 2000, zone ouverte restante de la ville du scénario, peut être ajouté. Aucun comptage de boutiques n’est lancé à partir de Mes zones dans ce parcours. Ajouter ces zones reste indisponible sans sélection supplémentaire. F17 confirme la liste des quatre zones retournée par le serveur ; Mes zones demeure Gounghin, Pissy et Patte d’Oie.

F18 laisse la recherche expirée telle qu’elle était quand aucune boutique ne peut répondre. Il ne dessine aucune nouvelle échéance ni réussite supposée. F19 relit la recherche changée, ici à la version 2 avec quantité 2, et annonce une information plutôt qu’une erreur. Une commande fondée sur l’ancienne version n’est pas automatiquement appliquée à la nouvelle.

F20 distingue un résultat inconnu d’un refus certain. Les anciennes données portent leur date de dernière lecture. Les autres commandes qui changeraient la recherche attendent ; Réessayer réutilise la même opération, la même clé et la même version. La fixture prend une prolongation dont le résultat est inconnu. Une nouvelle lecture qui montre un changement remplace ce panneau par l’état F19, sans réappliquer aveuglément l’action.

## Modifier une recherche publiée

F21 reprend le formulaire de B06 et ses valeurs publiées, sous Modifier ma recherche. Les valeurs fixées par l’identité du produit restent en lecture seule. Le budget total est dans son bloc privé, en dehors de la description lue par les boutiques. Une modification de quantité ne multiplie pas automatiquement ce montant. Le bouton de revue est tenu tant que rien n’a changé ; il se réactive pour une saisie valide. F22 protège la sortie : continuer garde les modifications à l’écran, abandonner conserve la recherche publiée intacte.

F23 est un changement de description seulement. Les coordonnées saisies volontairement déclenchent l’avertissement exact, sans refuser d’enregistrer. Le numéro est le texte synthétique de la maquette, jamais le numéro injecté depuis le compte. La description reste lisible avant l’appui explicite ; le budget n’en fait pas partie.

F24 dessine un changement matériel de quantité, de 1 à 2. Ce qui change montre les deux valeurs, puis l’ensemble des conditions que les boutiques liront. Le budget de 150 000 F CFA est expressément un total pour 2 articles, pas un prix unitaire ou une estimation d’offre. Aucun montant marchand n’a été inventé pour cette nouvelle quantité. Les offres antérieures ne peuvent pas être réservées avant confirmation de leur boutique.

F25 baisse seulement le plafond privé, de 150 000 à 120 000 F CFA. La demande garde sa version et les offres ne changent pas commercialement. Une offre au-dessus du nouveau plafond cesse d’être affichée à l’acheteur ; la boutique n’apprend ni le plafond ni ce filtrage. Le cadre de revue ne montre pas ces offres masquées. Le résultat de sauvegarde correspondant peut dire « Les offres reçues restent valables. » ; la variante se trouve dans les composants de revue.

F26 dessine le résultat matériel : Version 2, deux offres en attente de nouvelle confirmation, sans ajouter un troisième compte d’offre retirée à cette fixture qui ne comporte que deux réponses. Les comptes viennent de la réponse serveur.

F27 conserve le patch et la clé de la sauvegarde au résultat inconnu. Il ne réactive pas Enregistrer les modifications ou une édition concurrente. F28 et F29 sont des refus connus : aucune modification enregistrée, retour à la recherche pour relire ou rouvrir. Le chemin vers l’ancien formulaire n’est pas actif. F30 interdit la modification d’une recherche qui n’est plus en cours.

F31 montre un exemple de critère sans boutique éligible : résolution 4K obligatoire. Les modèles du scénario n’énoncent pas cette résolution ; une information inconnue ne prouve pas que la condition est satisfaite. Le retour aux critères garde l’édition, sans modifier la recherche publiée. F32 tient l’enregistrement quand la nouvelle photo n’est plus disponible ; revenir au formulaire permet de l’ajouter de nouveau ou de la retirer avant une nouvelle revue.

F33 distingue l’ancien produit archivé de F37, où c’est le nouveau choix qui a disparu avant sauvegarde. Le choix d’un autre produit se fait à l’intérieur de l’édition de cette recherche, sans créer un brouillon de nouvelle demande.

F34 et F35 reprennent les résultats et le choix de modèle sous Recherches : zones propres à la demande, aucun comptage par Mes zones, aucun microphone, aucun guidage ou bouton Garder mon brouillon. Le champ conserve la recherche envoyée à la touche du clavier. Le bouton Rechercher proposé dans la partie 3 reste une proposition séparée ; cette livraison n’en présume pas la validation.

F36 place Nouveau produit et Produit actuel en premier. Le nouveau choix Hisense est exact ; sa marque est fixée. La liberté de choix Toutes marques du formulaire précédent est retirée avec la copie prévue, plutôt que conservée comme un filtre contradictoire. Ce retrait décrit ce choix de formulaire ; il n’affirme pas qu’un attribut de télévision tel que Wi-Fi serait devenu inapplicable. Dans le build, les autres réponses retirées doivent provenir du schéma et du résultat validé de changement de produit. Ne pas déduire une résolution ou supprimer une exigence qui reste applicable. La liste complète est revue avant toute sauvegarde.

## Suggestions : un ventilateur, pas la télévision des captures

Le présent brief remplace ici la donnée des captures : la suggestion concerne Ventilateur sur pied. Les écrans n’affichent donc pas une suggestion TCL ou une marque inventée. La marque est Non précisée et les détails restent modestes : « Ventilateur sur pied. Référence à identifier. » Aucun visuel de catalogue n’est attribué à ce produit non encore identifié.

Les échanges de l’équipe, la réponse et le motif sont des textes synthétiques de fixture proposés pour cette scène, séparés dans `synthetic-copy.json`. La question demande la référence exacte, la réponse dit que l’acheteur ne la connaît pas et le motif de refus donne « Référence exacte non précisée. ». Ce motif est une décision fictive de ce dossier, pas une nouvelle règle obligeant tous les ventilateurs à avoir une référence fabricant. Les libellés, avertissements et actions de l’application reprennent les chaînes de `buyer.json`.

F38 montre la date d’envoi, les informations décrites par l’acheteur, les échanges après réponse et le brouillon qu’aucune boutique ne voit. F39 ajoute la décision datée et le motif de l’équipe, sans publier le brouillon ni lancer une demande à des boutiques. Chercher un autre produit revient au catalogue pour un choix explicite.

F40 conserve la réponse envoyée et sa version pendant le résultat inconnu. Réessayer utilise la même clé avec le même corps. F41 dessine le premier essai refusé pour délai serveur, donc « Rien n’a été envoyé. ». Le dock attend puis exige un appui volontaire. La variante d’un délai après un envoi déjà inconnu garde au contraire « Ta réponse a peut-être été envoyée… » ; elle est montrée dans les composants de revue, jamais remplacée par une affirmation que rien n’est parti.

F42 est une suggestion relue après un conflit connu : la réponse reste saisie, aucun renvoi automatique. La prochaine réponse explicite part sur la nouvelle version relue, avec une nouvelle commande ; on ne réutilise pas la clé d’un essai définitivement refusé comme s’il était encore inconnu. F43 est le message neutre identique pour une suggestion absente ou étrangère à l’acheteur. F44 garde le détail déjà lu uniquement en mémoire, sous son panneau de fraîcheur. F45 laisse les recherches publiées visibles quand la lecture des suggestions échoue ; seules les suggestions manquent, le brouillon privé reste là.

## Vérification et limites

Les cadres ont été rendus et inspectés, y compris les longs formulaires et leur fin. Le rapport `qa-summary.json` décrit les contrôles du PDF, des dimensions PNG, des polices, du texte, des cibles de 48 points et des scénarios locaux : zones fixes, sauvegarde différée, publication inchangée pendant l’édition, budget séparé du contenu marchand, clé/version des reprises et délai sans envoi automatique. Les sources et les 45 captures de référence ont été contrôlées par leurs SHA de blob Git.

Les contrôles des HTML sont locaux : ils enregistrent des intentions de revue en mémoire et n’appellent aucun service. Ils ne publient rien, ne paient rien, ne changent aucun compte et ne persistent aucune donnée. Les clés lisibles du prototype sont des symboles de revue, pas un générateur de clés de production. Le backend demeure responsable de l’autorisation, de l’idempotence, de la version, de l’éligibilité et du temps serveur. Aucun code du dépôt ou endpoint réel n’a été modifié ou testé par cette livraison.

Les masters et les tokens de marque n’ont pas changé. Aucun nouveau token ni nouvelle icône n’a été ajouté. Les propositions d’icônes de la partie 3 restent séparées ; les boutons Réessayer de cette partie restent textuels.
