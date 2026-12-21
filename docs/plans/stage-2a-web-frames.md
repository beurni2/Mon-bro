# Stage 2A, slice 6 (web): Studio's states from handoff 4's frames

Written on 20 December 2026 by the web thread, from `docs/plans/stage-2a-web.md`, slice 6, and `docs/design/handoff-4/check.md`. Branch `web/st2a-frames`, from `main` at `9b4d823` (the app lane's PR #236, after this lane's PR #234).

## The parts

Handoff 4 brought 120 web states `received 4`: part 2's 20 (Stage 2A: S01's budget line, S02's vocabulary and indexing, S13, S14's AI pages), part 7's 59 (S02's catalog) and part 8's 41 (S01, S04, S05, W03). One review can't hold them all, so slice 6 goes in parts, each its own PR from `main`:

| Part | Branch | What | Frames |
|---|---|---|---|
| 6.1 | `web/st2a-frames` (this plan) | Studio's navigation: each destination's pages as tabs above the title, a page selector on a narrow screen, the rail's seven destinations alone | part 2's notes ("Place des nouvelles pages") and every frame of parts 2, 7 and 8 |
| 6.2a | `web/st2a-frames-ai` | Part 2's S01 budget line and S14's AI pages: 7 states | part 2's F01 to F10 |
| 6.2b | named when it starts | Part 2's S13: 6 states | part 2's F11 to F17 |
| 6.2c | named when it starts | Part 2's S02 vocabulary and indexing: 7 states | part 2's F18 to F27 |
| 6.3a, 6.3b | named when each starts | Part 7's 59 S02 states, in two halves | part 7 |
| 6.4 | named when it starts | Part 8's 41 states: S01, S04, S05 and W03 | part 8 |

## Rules for every part

- **A state's own frame governs it.** A frame drawing another state's element (part 2's F01 draws the whole overview around S01's budget line) leaves that element to its own frame.
- **Studio's words stay where it has them** (T47): where a frame writes other words for the same thing (part 2's tab "IA" for the page titled "Usage IA"), Studio's stay. New words only for new elements, each listed in the PR for the founder (handoff 4's D6).
- **Nothing the contract doesn't give,** and nothing the frames' fixtures planted that the API never sends.

## 6.1: Studio's navigation

Part 2's notes (`LIRE-MOI.md`, "Place des nouvelles pages") answer the brief's question on where S13's and S14's pages sit: the rail keeps ux §01's seven destinations, and a destination with several pages gives them as its own navigation, a row of tabs under "Founder Studio · <destination>" and above the title (parts 2, 7 and 8), a page selector on a narrow screen (part 2's F19, F24, F09 and part 8's 390 frames: "Rubriques de Litiges"). Studio has had these pages as links under the rail's Marchés and Paramètres, and as chips under the title in Catalogue and Litiges. 6.1 makes them one thing:

| Destination | Its pages, in this order | Shown to |
|---|---|---|
| Marchés | Vue d’ensemble, Géographie, Usage IA, Recherches sans résultat, Catalogue et demande | each page to the roles that may call the operation it reads (`src/roles.ts`), as the rail did |
| Catalogue | Propositions, Familles et variantes, Schémas de catégorie, Types de boutique, Photothèque, Vocabulaire, Indexation | the same; `CatalogSections` showed its first five to every viewer |
| Litiges | Comptes acheteurs, Dossiers, Avis signalés, Messages signalés | the same; `SupportSections` showed all four to every viewer |
| Paramètres | Interrupteurs, Accès de l’équipe, Modèles et consignes, Budget IA (part 2's order) | the same |

Boutiques and Demandes et offres have one page each: no tabs, as part 8's S05 frames draw.

- **One model** (`apps/studio/src/destinations.ts`): each destination's pages, the operation each page reads (a role that may call it sees the page), and which page an address belongs to (a job's page belongs to Indexation, a merge to Familles et variantes, a buyer's suggestion to Propositions). The tabs read it, and the rail for Marchés' mark and Paramètres' link (the first of its pages the roles may read; none, no Paramètres).
- **The tabs** (`app/(studio)/destination-tabs.tsx`), drawn by `PageHead` on every page of a destination with more than one page shown, so a detail page keeps its place (part 7's variant editor, part 8's reported message): the current page marked (`aria-current="page"` on its own address, `"true"` on a page below it, as the rail marks its destinations), outlined as parts 7 and 8 draw it (part 2 underlines it: a difference on its rows). None on a page the viewer's roles don't read (its refusal leads back). The viewer's roles come from the layout as a promise, read where the tabs are drawn, so neither the page nor its skeleton waits for them (the rail's rule); each skeleton keeps the tabs' place with bones (`app/(studio)/tabs-bone.tsx`), so the title doesn't move when the page comes.
- **On a narrow screen**, "Rubriques de <destination>" and a select of the same pages, with "Afficher" beside it, in a navigation of the same name: a form that asks Studio's server for the page chosen (`/rubrique`, which answers only with a page of the model, as a path, so the browser stays on its own origin behind Fly's proxy), so it works before the page's scripts and never moves on its own while the operator goes through the options (WCAG 3.2.2). The frames draw the select alone: the button is a difference.
- **The rail** loses its sub-pages; Marchés opens the overview and Paramètres the first page the roles may read, as now.
- **Tests:** a unit test of the model (every page Studio has placed, so a new page fails until it is; each page's roles; Paramètres' link); `e2e/navigation.spec.ts` (the tabs, their marks, the roles, the switch at 960 points, the narrow selector at 390 with and without scripts, `/rubrique`'s answers, the skeleton), the specs that named "Pages du catalogue" or tabbed past the chips, axe; the whole suite (the rail changes).
- **Inventory:** the shell isn't a state; the rows that named the rail's sub-pages or the chips say the tabs.

## 6.2a: S01's budget line and S14's AI pages

Written on 21 December 2026, from `main` at `47c2b7e` (this lane's PR #239). Part 2 is three pages' worth of different screens, so 6.2 goes in three PRs, smallest review first. 6.2a takes F01 to F10, seven inventory states; each page's own skeleton, refusal and failure states keep their place.

| Frame | State | What changes |
|---|---|---|
| F01 | S01 / Bureau / budget IA | The warning card becomes F01's line under the title: the icon, in ink as F01 draws it at 100 %, its words, "Voir le budget IA" at the right, a rule below. No amounts: the overview's line carries the month, the threshold and the stop, nothing more. |
| F02, F03 | S14 / Interrupteurs / IA | The AI table becomes F02's (where the overview didn't answer, the effect is the switch's own word, never "En service"): Traitement, Interrupteur (a badge, "Aucun" where none is set), État effectif ("En service", "Désactivé", "Arrêté par le budget", "Désactivé · budget atteint"), Changement ("Prévisualiser", its hidden words naming the change). The scope line above it; at the stop, F02's band (lock, Studio's words, "Voir le budget IA"). Below 960 points, F03's cards of pairs. "Depuis" and the rule line go, as F02 draws. The table stays in the switches page: F02's chips stand for the market features, which keep their own frame (handoff 3's F41). |
| F04 | S14 / Interrupteurs / IA / Aperçu | F04's columns for an AI workflow: "Changement envisagé" with Environnement, Avant, Après, Prise d’effet, and the reason and the confirmation in the same card; the way back below it; at the right what stops (or starts), what stays, the budget's note (turning off only: turning on, its own words say it), the access card. What it does comes first in the page's order, read before the confirmation, and placed at the right from 960 points. The market features' preview keeps its own frame (handoff 2's F45). No "État demandé" select: Studio previews the one change chosen in the table. |
| F05, F06 | S14 / IA / Modèles et consignes | F05's tables (Rôle, Modèle, Fournisseur with its date under it; Mode, Consigne, Schéma de réponse), F06's cards, "Lecture seule" as a line, and a line while the budget stopped every call. Models as the API names them; "Version n", since the contract has no prompt ids. |
| F07 | … / Adaptateur de test | F07's strip above the tables. No cost figure: the page shows none. |
| F08, F09 | S14 / IA / Budget | F08's month card (limit at the left, spent at the right, "Part utilisée" and its bar, the setting and the new month as lines), the thresholds as a table and F09's cards, the alerts line, the highest threshold crossed after them. No threshold amounts: Studio adds and divides nothing the API doesn't give. |
| F10 | S14 / IA / Budget atteint | F10's page: the month's figures in the subtitle, the stop card, "Traitements concernés" (the four, all stopped whatever their switch), what stays, the resumption; then the thresholds' table and the alerts, which F10 drops but FQ98 keeps on S14; F08's "Voir les traitements arrêtés" at the title's right for admin (the switches' AI table). The title stays "Budget IA", the page's tab. |

- **Words:** Studio's stay (T47; "traitement" for the frames' "workflow"). The new ones, listed in the PR for the founder (D6): the table's headings and effects, the scope line, the preview's "Ce qui s’active", "Ce qui s’arrête", "Ce qui reste disponible", each workflow's stop and stay, the way back, "Environnement"; the budget's "Part utilisée · …", "État", "Franchi le", its stop's subtitle, "Voir les traitements arrêtés", "Traitements concernés", "Reprise des appels" and its note; the models' "Depuis le …" and stop line.
- **Tests:** `src/ai.test.ts` (`spendingLine` without a body); `e2e/ai.spec.ts` and `e2e/ai-switches.spec.ts` rewritten for the frames' regions, rows and links, with a new state, Modèles et consignes at the stop; the whole suite (the switches page and shared CSS change).
- **Inventory:** the seven rows `built`, with their differences.
