# Mon Bro — Design handoff 4, partie 1

Stage 2A · Trouve-moi ça, transcription vocale et Espace Pro · 34 états

## Fichiers et dimensions

`index.html` donne accès aux 34 cadres dans l’ordre exact du brief, au PDF, aux PNG à 2× et aux compositions HTML modifiables. Les titres sont repris dans les signets du PDF et les métadonnées PNG. Les textes du PDF restent sélectionnables.

Les cadres mesurent 390 points de large, sauf F30 à 320 points. Leur hauteur minimale est 844 points ; les compositions longues défilent. F31 à F34 utilisent du texte à 200 %, sans réduction pour le faire tenir. Source Sans 3 Regular, Semibold et Bold et la licence OFL sont incluses.

Les HTML proposent des interactions locales pour examiner les contrôles. Ils n’accèdent ni au microphone, ni à un serveur, ni à un modèle. Ils ne conservent rien dans le stockage du navigateur. Les chronomètres sont figés à la valeur du cadre ; les fonctions de démonstration permettent d’avancer leur temps sans attendre. Le produit réel doit utiliser les délais serveur et l’horloge du recorder.

## Réponses aux trois questions de conception

### 1. Confirmer une valeur

Chaque proposition porte une étiquette en pointillé « à confirmer » et son origine. Le bouton explicite « Confirmer » appartient à cette valeur. Toucher la carte ou la faire défiler ne confirme rien.

Après confirmation, l’étiquette devient « ✓ Confirmé » et le contrôle de confirmation devient inactif. Une valeur modifiée et validée porte « Saisi par toi » ou « Saisi par vous », puis « ✓ Saisie validée ». Une suppression reste visible, barrée et étiquetée « Retiré », avec la possibilité de rétablir la proposition. Ces états restent compréhensibles sans couleur.

« Continuer » reste indisponible tant qu’une valeur est en attente. Retirer le produit impose aussi de choisir une identité du catalogue. Les autres valeurs retirées ne sont pas réintroduites automatiquement ; B06 demandera les informations nécessaires au formulaire. Une modification de produit passe par des choix de catalogue, jamais par la création d’une identité libre.

F03 montre toutes les valeurs initiales en attente. F07 illustre aussi un écran avec une valeur confirmée et un budget saisi par la personne. Les contrôles HTML permettent de comparer ces états sur chaque ligne. `review-patterns.html` présente des variantes de composants hors des 34 cadres demandés.

La même présentation sert à l’offre du commerçant. L’envoi y exige en plus une confirmation fraîche du stock et la saisie des frais. Une valeur proposée ne devient pas un engagement commercial par la seule réception de l’analyse.

### 2. Microphone et enregistrement

Le microphone occupe une cible indépendante à droite du champ, alignée en haut lorsque les mots occupent plusieurs lignes. Le champ reste accessible sur sa largeur restante. Le nom accessible est « Dicter ta recherche » côté acheteur et « Dicter votre recherche » dans Mes produits.

La vue d’enregistrement remplace les autres actions par le temps restant et un seul bouton, « Arrêter ». Aucun niveau ni forme d’onde n’est affiché. Cette vue reste stable avec la réduction des animations. Le retour Android abandonne la prise et la supprime.

Dans le produit, le lecteur d’écran annonce le démarrage avant l’enregistrement, puis reste silencieux. Seuls le seuil de 10 secondes et l’arrêt sont annoncés. Le temps visuel n’est pas une zone annoncée à chaque seconde. L’arrêt automatique à 30 secondes suit le même chemin que le bouton.

### 3. Consentement

Le choix retenu est un écran dédié, conformément au défaut FQ96. Les lignes de divulgation tiennent ensemble, peuvent défiler avec le texte agrandi et laissent deux décisions explicites, « Accepter et enregistrer » et « Écrire plutôt ».

L’autorisation du téléphone vient d’abord. Le consentement est ensuite enregistré pour le compte, côté acheteur et dans Espace Pro, avec la version de la divulgation. Une nouvelle version redemande l’accord. Une feuille superposée n’est pas retenue dans ce livrable.

Les mots de divulgation restent une proposition de texte à revoir avec le conseil avant lancement. Ils ne promettent pas la suppression de la copie éventuelle du prestataire. Les lignes sont indépendantes afin que le produit puisse remplacer la rédaction approuvée sans changer le parcours.

## Valeurs de la fixture

Le mercredi 2 décembre 2026 à 10 h à Ouagadougou, les mots de Ben sont « une télé 43 pouces smart avec le wifi, pas plus de 150 000 ». Ils ne sont envoyés qu’à la touche de recherche. La dictée utilise les mêmes mots, sans la virgule dans le texte transcrit.

Les sept propositions de F03 sont le produit famille, la taille avec son unité, le choix toutes marques, Smart TV obligatoire, Wi-Fi obligatoire, la quantité 1 et le budget total de 150 000 F CFA. La quantité et le choix de marque ne sont pas explicitement dits ; leur origine indique une valeur proposée. La condition n’est pas devinée dans B05. Ben la choisira dans B06.

Le budget est dans un bloc distinct « Visible uniquement par toi », avec « Ton budget reste privé. » Il concerne la quantité entière et ne se multiplie pas automatiquement quand une quantité change. Le même texte brut ne doit jamais remplir la description de B06, qui sera lue par les boutiques.

Les zones restent Gounghin, Pissy et Patte d’Oie. Les comptes de trois boutiques pour la famille et deux par modèle reprennent les fixtures de la partie 1 catalogue. Ils ne s’additionnent pas. Aucune réponse de guidage ne modifie les zones.

Dans Espace Pro, Wend Électronique · Pissy cherche « télé hisense 43 smart ». La liste ne coche rien et ne choisit ni état ni disponibilité. La famille est un moyen de parcourir les modèles : sa case « Parcourir cette famille » ouvre les modèles sans compter comme produit à inscrire. Seule une variante précise sélectionnée peut rejoindre le parcours « Enregistrer mes produits ». Le guidage n’inscrit rien.

Maison Awa · Gounghin décrit son offre TCL, neuve, à 135 000 F CFA, garantie 12 mois, valide jusqu’au 4 décembre à 18 h. Ces valeurs restent à confirmer. Les frais et la note à l’acheteur sont vides. Le stock illustré reprend 50 unités physiques, 5 réservées et 30 déjà allouées, soit 15 libres ; la case de disponibilité repart décochée.

Aucun écran Pro ne contient le budget de Ben, son nom, son téléphone ou l’offre d’une autre boutique. M06 n’a aucun microphone. L’explication du Wi-Fi reprend exactement « Le téléviseur se connecte à un réseau sans fil. », fournie par le brief comme texte approuvé du catalogue.

## Fonctionnement et reprise

Un message possède sa propre identité et sa version attendue. La reprise après un échec réutilise cette identité ; un double appui ne crée pas deux analyses. La saisie seule ne déclenche rien. Une réponse après annulation, départ ou nouvelle saisie ne doit pas être rendue.

F02 et F08 ont le même contenu : le retour lit la session et retrouve sa question sans nouvelle analyse. Les réponses déjà confirmées ne sont pas remplacées par un résultat tardif. Une session expirée repart des mots du brouillon et des valeurs confirmées.

Les propositions, réponses du service, transcriptions et enregistrements ne rejoignent pas un cache persistant. Le brouillon conserve seulement les éléments permis par le plan Stage 2A : mots autorisés, identité/version de session et valeurs confirmées. Le texte transcrit n’est pas copié dans une description que les commerces liront.

F09 représente une limitation temporaire de 42 secondes fixée par le serveur, sans allowance quotidienne. Aucun envoi ne part pendant le délai. Les raisons internes d’indisponibilité ne sont jamais révélées : les variantes guidage désactivé, budget technique ou service indisponible partagent leur phrase neutre et le formulaire manuel.

Les personnes invitées gardent la recherche tapée actuelle, sans session de guidage et sans microphone. Cette variante n’ajoute pas un cadre au brief ; elle est rappelée dans les composants de revue.

## Voix et accord du compte

La voix de ce stage est la transcription cloud. La reconnaissance embarquée attend le stage prévu par le plan. La voix existe sur le champ de recherche B05 et dans la recherche Mes produits. Elle n’existe ni dans la description de B06 ni dans M06.

Avant une première prise : autorisation du téléphone, divulgation, accord, puis enregistrement. La prise dure au maximum 30 secondes. La transcription est modifiable et n’est transmise au guidage qu’après « Continuer ». Les nombres, unités, marques et références proposés demandent ensuite confirmation.

Un appel ou un passage en arrière-plan abandonne la prise. Une parole peu claire n’est pas transformée en demande supposée. Une indisponibilité hors connexion empêche tout enregistrement et tout envoi. La saisie reste possible.

« Annuler » pendant une transcription arrête l’attente de l’application ; cela ne promet pas de rappeler un fichier déjà transmis au prestataire. Mon Bro efface sa propre copie après traitement et dans les 24 heures après échec. Les règles de sa copie locale suivent le plan, notamment au départ de l’écran, à la déconnexion et au redémarrage.

F18 conserve le bouton « Réessayer » du brief. Son implémentation doit d’abord vérifier ou reprendre l’opération serveur existante. Si aucune reprise n’est possible et que la copie a été supprimée, elle demande une nouvelle prise explicitement ; elle ne restaure pas un ancien fichier et ne lance pas seule le microphone.

F20 montre l’accord donné le 2 décembre à 10:05 pour les deux modes du compte. Retirer l’accord ne rappelle rien de déjà envoyé. Le HTML montre l’état sans accord après retrait ; le prochain enregistrement doit demander à nouveau. La variante n’est pas dessinée côte à côte à 390 points.

## Rédaction et composants à valider

`copy-proposals.json` rassemble les nouvelles formulations proposées, notamment la question de résolution, la question du commerçant, les actions de paramètres et d’accord, et la divulgation. Les expressions imposées par le brief sont conservées. La question de catégorie « un portable » est présentée dans `review-patterns.html` avec « Téléphone » et « Ordinateur portable » ; elle reprend le même composant que F02, sans constituer une question simultanée dans le même parcours.

« Je ne sais pas » et « Passer cette préférence » gardent une résolution non choisie et facultative. Elles ne créent aucun filtre obligatoire. Les valeurs HD, Full HD et 4K sont des options du schéma, sans prétendre décrire une caractéristique inconnue d’un téléviseur de la fixture.

Les valeurs de marque et les masters sont repris. Aucun token nouveau n’est ajouté. Tous les visuels produits sont les emplacements étiquetés « exacte » ou « représentative ». Aucune photo, forme d’onde réelle ni voix n’est incluse.

## Vérification et limites du livrable

Les contrôles portent sur les titres et leur ordre, les identifiants du brief et de l’inventaire, les dimensions, les PNG à 2×, le texte PDF natif, les polices, les chiffres tabulaires, les cibles de 48 points et le débordement horizontal. La typographie française et les heures sont vérifiées, y compris les grands caractères.

Les interactions locales vérifiées comprennent confirmation, correction, retrait et rétablissement ; blocage des valeurs requises ; confidentialité de l’offre ; stock et frais ; préférence inconnue ; retry dédupliqué ; délai technique ; arrêt à 30 secondes et annonces limitées ; accord retiré ; transcription envoyée seulement sur action ; sélection commerçant initialement vide. Aucun appel réseau, accès au micro ou stockage navigateur n’est utilisé.

Ces contrôles ne valident pas l’enregistrement natif sur téléphone, le fournisseur, les effacements réels, le serveur ni les autorisations en production. Les limites et décisions de lancement du dépôt restent applicables. Aucun code du dépôt, fichier de marque ou ancien handoff n’a été modifié. Les dix sources et leurs empreintes de la branche principale sont dans `source-manifest.json`.
