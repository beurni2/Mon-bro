# Simplification, part 1 · Publishing a request on two pages

`app/st2-simple-publish`, the app lane. ADR-067, FQ106.

The founder, 23 December 2026: "Keep today's flow, and also make sure that the buyer's app and their espace pro is not overly design and are very simple and easily understandable". The review of both (seven parts, the most confusing first) put publishing a request first: up to five pages (results, « Un modèle précis ou toutes marques ? », the composer, the zones, the preview), with 170 words on the first and one question asked where most buyers have no answer.

## What a buyer sees now

1. **Results (B05).** One line per product: its title, the brand or « Toutes marques », how many shops of Mes zones have it. A touch chooses it. The family's page no longer stands in between: « Choisir un modèle précis », on the next page, opens it for whoever wants one model.
2. **« Que cherches-tu ? » (B06).** The product; what the catalog must know to match it, if anything; the quantity; new or used; the total budget, « Ton budget reste privé. ». Everything else waits behind « Ajouter une précision »: the category's other questions, the warranty, a similar product, the description, a photo. Once there are some, one line says which.
3. **« Vérifie ta recherche » (B07).** What shops will read, the zones, how many shops can answer, the budget apart, the expiry, « Publier ma recherche ». « Ajouter une zone » opens Mes zones and the city's others, then comes back.

A guest signs in between 2 and 3, as before.

## What doesn't change

- The commands, their keys and retries (T54), the checks, the draft on the phone, the photo's upload, the count (T65, T73), the contact warning (T14), and what goes to the server: the same body, field for field, but for FQ106.
- **T8.** The budget is in `POST /v1/intents` alone, apart from what shops read.
- **T14.** The check page shows every word and photo shops will read. A question left unanswered has no line: shops read nothing of it. A warranty not asked has none either; a shop's page still writes « Garantie minimale : Non précisée » for it, which asks nothing, and part 2 takes that line off.
- **T17.** Mes zones are listed apart from the zones added to this request.
- **T71.** A catalog photo keeps its label. With none, no empty frame is drawn on these pages.
- **Spec §4.** The category's required attributes are asked before going on; the warranty and alternatives keep their defaults (none asked; accepted with the buyer's agreement), and the check page says the second, because a shop acts on it.

## FQ106 · No description written

Spec §4 and the contract want a description (one character at least). When the buyer writes none, the request goes with the catalog's product title as its text: nothing personal, nothing invented, already at the top of the check page. An edit of such a request opens with an empty field, and sends the title of the product it names (a new one, or a newer version). The shop's page shows no « Description de l'acheteur » for it: the title already heads the page.

## Screens

| State | Before | Now |
|---|---|---|
| `B05-resultats` and its variants | cards with an empty photo frame, a second page for a family | one line per product |
| `B06-etape-1` | 170 words, 19 touch targets | the product, quantity, condition, budget, « Ajouter une précision » |
| `B06-precisions` (new), with `B06-precisions-ajoutees` | in the page | the optional part opened, and the line that says it once closed |
| `B06-montant-invalide`, `B06-quantite-modifiee`, `B06-photo-*`, `B06-taille-a-choisir`, `B06-modele`, `B06-invite`, `B06-brouillon-enregistre` | as the page | the same states on the shorter page |
| `B07-apercu-boutique` | 140 words | what shops read, zones, count, budget, expiry |
| `B07-zones-*`, `B07-ajouter-des-zones` | a step of its own, with the count | one page, opened from the check, with « Valider » |
| `B07-comptage*`, `B07-zone-fermee`, `B07-aucune-boutique` | on the zones' page | on the check page |
| `B07-coordonnees-detectees` | the warning, then the budget, count and expiry again | the warning and the text; « Modifier ma description » opens the precisions |
| B08 / « Modifie ta recherche » | the long form | the same short form |

« Vérifie tes modifications » and the shop's side keep their pages for now: parts 2 and 3.

## Tests

The rules first, in `tests/terms.test.ts` and `tests/edit-rules.test.ts` (FQ106, the line under a title, the precisions' line), then `tests/compose.test.tsx`, `tests/publish.test.tsx`, `tests/find.test.tsx`, `tests/guided.test.tsx` and `tests/edit.test.tsx` on the new path. Every command, key, privacy and draft test stays, its assertions unchanged; only the way to a page changes.

## Review

A fresh subagent read the branch before its first commit (privacy, commands, navigation, rules, accessibility, words, tests): 2 must-fix, 4 should-fix, 5 nits. Fixed:

- the zones opened over a stopped check page came back to its live « Réessayer », which could publish before the new count was read: the stop goes with the zones, and « Réessayer » shows only once a count is read (`tests/publish.test.tsx` "a stop goes with the zones opened after it…");
- « Choisir un modèle précis » dropped the answers given for the family: the model keeps those it still asks for (`tests/compose.test.tsx` "Choisir un modèle précis comes back with the model…");
- ways back that named something behind « Ajouter une précision » opened it closed: the lapsed photo, « Modifier mes exigences » when something was asked, and the edit's contact warning now open it;
- « Ajouter une précision » says it opens to a screen reader;
- a guest's « Revenir à la première page » after sign-in went to Accueil: it opens the first page;
- a shop read the product's title as « Description de l'acheteur »; an edit could keep a renamed product's old title; a photo landing while a chosen model was read was lost; words left over from the old pages.

Not changed: two values of a phone's memory would read « 8 Go · 128 Go » with no names if the catalog ever put both on a card. No category of the seed does today; the category's schema decides what a card shows (cat §2.1).
