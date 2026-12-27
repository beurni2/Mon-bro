# Handoff 8 — réponses et décisions

## Les quatre questions

1. **Lire les plans sans cartes.** Chaque produit occupe une ligne de liste étendue, séparée du suivant par un trait. Le prix collectif provisoire et le maximum ont chacun leur libellé et leur montant ; le maximum a le même poids que les autres informations essentielles. Une ligne distincte donne le paiement aujourd’hui, une autre le nombre de paiements confirmés, puis vient l’échéance. Les trois plans sont présentés par date de clôture croissante, comme proposé dans le brief ; cet ordre reste à confirmer par le fondateur.
2. **Comprendre le prix du ventilateur.** Le montant le plus visible est explicitement appelé « Prix collectif provisoire ». La ligne « Encore 3… » nomme le prochain montant atteignable. Les quatre paliers sont alignés, avec « Maximum », « Actuel » et « Objectif » écrits en toutes lettres. Le jaune attire l’œil sur le montant provisoire ; le sens n’en dépend pas. Il s’agit d’une proposition de lisibilité, à vérifier avec des acheteurs qui lisent peu.
3. **Faire du maximum une promesse explicite.** La case non cochée est directement associée à la phrase à la première personne, avec le maximum de 15 000 F CFA en gras. « les conditions du plan » est souligné pour signaler le lien. Les deux soldes au retrait sont présentés sur des lignes de même poids ; le bouton reste désactivé et la raison est affichée juste au-dessus. En construction, rendre le lien des conditions séparément utilisable sans cocher la case et récapituler la promesse dans les technologies d’assistance. Le maximum est le total de l’achat, acompte compris.
4. **Voir les paliers sans attendre une erreur.** Les quatre seuils et leurs quatre prix forment deux colonnes régulières : de haut en bas, les acheteurs augmentent et les prix diminuent. Les en-têtes « Acheteurs » et « Prix » ont été ajoutés pour identifier les champs. Ils sont les seuls mots supplémentaires proposés pour cette page et sont soumis au fondateur, conformément au brief. Le dessin ne démontre pas à lui seul que tous les commerçants comprendront la règle : tester auprès d’eux. À l’implémentation, annoncer les règles aux lecteurs d’écran et vérifier explicitement l’ordre des seuils et des prix, sans corriger silencieusement les valeurs.

## Différences et arbitrages

- **Annulation d’une participation financée.** La spécification UI demande une étape de revue séparée. Le brief demande une confirmation dans le pied de la page, sans la recouvrir : B20 / Annuler ma participation suit le brief. Son action principale remplace temporairement le partage pour conserver un seul bouton vert plein.
- **Photos.** La spécification UI précédente demande des photos réelles du produit de la boutique. Le brief de ce handoff demande une photo de catalogue approuvée et « Photo représentative » si elle ne représente pas l’article exact. Les maquettes affichent seulement l’emplacement « Pas de photo » ; ne pas inventer de photo ni de label dans cet état. L’application devra afficher le label quand une photo représentative est réellement présente.
- **Modification du plan.** Le brief impose « Une fois publié, ce plan ne se modifie plus ». Cette limite est plus stricte que les possibilités de modification avant engagement décrites dans les spécifications précédentes. M13 suit le brief ; aligner cette règle dans les autres documents et services.
- **Contenu supplémentaire visible.** M13 / Paliers et paiement ajoute uniquement les en-têtes de colonnes « Acheteurs » et « Prix » pour permettre l’identification des champs ; accord du fondateur à obtenir. Les titres d’état sont placés en dehors des écrans.
- **Prix du Jour sur l’accueil.** À la demande du brief, les montants et la mention « confirmé aujourd’hui à 08:40 » reproduisent l’image de référence. Le brief ne fournit pas les événements de confirmation du jeudi 3 décembre. Ne pas déduire d’une maquette qu’un prix est encore valide : l’application doit lire la dernière confirmation effective et adapter ou masquer le prix expiré.
- **Échéance de fixation.** « Prix fixé le 4 décembre, au plus tard à 18:10 » est le texte demandé pour la maquette. Sa garantie opérationnelle doit être vérifiée avec le fonctionnement réel de la clôture et du prestataire avant mise en service.
- **Code et reçu.** Les exemples 123456 et A-3218 sur M17 illustrent respectivement un code de retrait et un numéro de reçu, comme dans l’image de référence ; ce ne sont pas des numéros de téléphone. La page n’expose aucun nom de client. « numéro se terminant par 42 » sur M13 est le seul détail de compte demandé.

## Notes de construction

- Seuls les paiements confirmés par le partenaire comptent. Les paiements en cours ne s’ajoutent pas au nombre confirmé. Les totaux et remboursements restent distincts ; une demande de remboursement ne suffit pas à le qualifier de remboursé.
- Garder l’emplacement de la ligne « Simulation — aucun argent réel » réservé lorsque le mode réel est activé et que la ligne disparaît, afin de ne pas déplacer le reste. L’état de simulation vient de la configuration réelle ; il ne doit pas être déduit du dessin. M13 / Produit et stock fait l’exception demandée, sans ligne.
- Les SVG et PNG sont des maquettes statiques. Navigation, partage, lien des conditions, cases, champs, états désactivés, défilement, cible tactile minimale de 48 points, focus, annonce vocale, validation et opérations financières restent à construire et à tester.
- La date, l’heure et les montants sont des données de scénario. Sur B04 et B15, les valeurs différentes du ventilateur correspondent à deux états distincts : avant et après confirmation de l’acompte.
- La réservation d’espace par les trois paiements en cours de M14 explique les trois places libres sur 30 : 24 confirmées + 3 en cours + 3 libres. Les trois paiements en cours ne comptent pas pour le palier.

## Sources

- Image de l’application et brief fournis dans la conversation.
- Dépôt `beurni2/Mon-bro` : spécifications `docs/mon-bro-uiux-spec-v1.md`, `docs/mon-bro-build-spec-v1.md`, `docs/mon-bro-brand-guide-v1.md`, tokens `design/reference/brand/tokens/mon_bro.json` et feuille de composants `design/reference/claude-design/handoff-0/editable/style.css`.
- Les polices et le générateur de base de Handoff 7 ont été réutilisés ; les 17 états ont été construits pour ce brief.
