# Stage 2A, slice 6 (web): Studio's states from handoff 4's frames

Written on 20 December 2026 by the web thread, from `docs/plans/stage-2a-web.md`, slice 6, and `docs/design/handoff-4/check.md`. Branch `web/st2a-frames`, from `main` at `9b4d823` (the app lane's PR #236, after this lane's PR #234).

## The parts

Handoff 4 brought 120 web states `received 4`: part 2's 20 (Stage 2A: S01's budget line, S02's vocabulary and indexing, S13, S14's AI pages), part 7's 59 (S02's catalog) and part 8's 41 (S01, S04, S05, W03). One review can't hold them all, so slice 6 goes in parts, each its own PR from `main`:

| Part | Branch | What | Frames |
|---|---|---|---|
| 6.1 | `web/st2a-frames` (this plan) | Studio's navigation: each destination's pages as tabs above the title, a page selector on a narrow screen, the rail's seven destinations alone | part 2's notes ("Place des nouvelles pages") and every frame of parts 2, 7 and 8 |
| 6.2a | `web/st2a-frames-ai` | Part 2's S01 budget line and S14's AI pages: 7 states | part 2's F01 to F10 |
| 6.2b | `web/st2a-frames-s13` | Part 2's S13: 6 states | part 2's F11 to F17 |
| 6.2c | `web/st2a-frames-vocab` | Part 2's S02 vocabulary and indexing: 8 states (7 named when the plan was written) | part 2's F18 to F27 |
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

## 6.2b: S13's pages

Written on 21 December 2026, from `main` at `2463af6` (this lane's PR #241). 6.2b takes F11 to F17, S13's six inventory states under Marchés; the test adapter's state (`new`, no frame) follows F11's strip; each page's skeleton, refusal and failure states keep their place.

| Frame | State | What changes |
|---|---|---|
| F11, F12 | S13 / IA / Vue d'ensemble | The period's list at the title's right from 960 points where the page's head holds 42rem (a container query, whose rem follows the text's size: at 200 % on a laptop's window it stays under the title rather than squeeze it), centred on the title and the line under it, as F11's "spread" draws it (the page head's action, shared with F10's link); otherwise under the title's lines, the whole width below 960 points (F12). F11's summary on a forest edge with no card around it. "Par mode" and "Par modèle" in F11's dense rows (figures at the secondary size, each measure's name in bold on one line), one under the other at every width: a table can't shrink below its figures, and the contract bounds neither the models (one per model used in the period) nor the modes, so side by side, as F11 draws them, they overflow or wrap figures within Studio's 72rem (the review measured both with four models, or with eight-digit token counts). A model's name breaks after its slashes and hyphens, never inside a word. The test adapter's strip on one line (its name, its requests and cost, its note), its other measures under it. Below 960 points, F12's cards as before. |
| F13 | … / Vide | F13's list icon. |
| F14, F15 | S13 / Recherches sans résultat | Each row's category first, in bold, its term under it, under F14's heading "Catégorie et terme normalisé" (FQ94's "a catalog category and a normalized product term"); below 960 points F15's cards: the category a heading's size, the term in bold, each figure a pair, the editor's button the whole width. The note on what a search creates only under rows. |
| F16 | … / Vide | F16's list icon, and no note: with no row there is no editor to open. |
| F17 | S13 / Catalogue et demande | The note on what the figures are under them, as F17 places it; the period at the title's right, F11's place (F17 draws no list, but the contract takes a period). |

- **Words:** Studio's stay (T47): "Recherches", "Dernière recherche", "Catalogue", "Ouvrir l’éditeur", the empty states' titles, the notes. New, listed in the PR for the founder (D6): F14's column heading "Catégorie et terme normalisé", since the cell now holds both.
- **Kept, as differences:** F11's two tables one under the other, not side by side (above); the period's visible label and "Afficher", so the page works without script; the test adapter's other measures (F11 leaves them out; F12 lists them); models by the names the API gives, with their role and provider; "Dernière actualisation" under the title on every page; no "Ouvrir le catalogue" on F17, whose cards each lead on; F17's "Couverture du catalogue", which the contract doesn't count.
- **Tests:** `e2e/ai-usage.spec.ts`: with four modes and three models, at 960, 1280 and 1600 points, the tables one under the other, each within its section, every figure on one line, the summary's edge and the period beside the title; at 200 % on 1280 the period under the title's lines; at 390 under them, the whole width; the strip on one line; F14's order and heading; F15's cards; no note on F16's page or a later empty one; F17's note under the figures and the period beside the title. `e2e/ai.spec.ts`: F10's link centred on the title and the line under it, which keeps to the title's column. The whole suite (the page head gains a box, `PageHead`'s query container, and its shared CSS changes).
- **Inventory:** the five `received 4` rows `built`, with their differences; the test adapter's row says its strip.

## 6.2c: S02's vocabulary and indexing

Written on 21 December 2026, from `main` at `06ccffc` (this lane's PR #244). 6.2c takes F18 to F27, S02's eight `received 4` states under Catalogue: Vocabulaire, Nouveau terme, Conflit and Terme; Indexation, its Échec and Suspendue; the entry's index status. These pages were built from the frames' drafts in slices 4 and 5 while part 2 waited for its check, so most of them already follow their frame; what changes is what the frames draw and the pages don't yet.

| Frame | State | What changes |
|---|---|---|
| F18, F19 | S02 / Vocabulaire | The search's field takes the row's width beside the kind and "Rechercher", the whole width below 960 points. Each row's "Ouvrir" fills the state's column under its badge; the columns take F18's shares. The note in one line beside its pictogram, with no title of its own (its words stay in its sentence); its pictogram, like every note's on these pages (F20, F22, F26), centred on its lines. Below 960 points F19's cards: each term its own card, its name a heading's size, its kind as a pair (the word at the left, the kind bold at the right), what it stands for as a line of its own, the button the whole width. |
| F20 | … / Nouveau terme | Already as drawn. |
| F21 | … / Conflit | "Terme non enregistré" carries F21's warning in a cream circle beside its title (`StatusPanel`'s new `icon`). |
| F22 | … / Terme | The history as a table of its own under the term's card, its title for assistive technology only; a card with its title only when there's nothing to list. |
| F23, F24 | S02 / Indexation | The three figures' lines from each card's top, as close as F23 draws them, whatever the card beside holds, in F23's tighter cards (12 points inside, 12 apart). Each job's "Ouvrir" fills the detail's column; the columns take F23's shares. Below 960 points F24's cards: each job its own card, its name a heading's size, the button the whole width. |
| F25 | … / Échec | Already as drawn. |
| F26 | … / Suspendue | Already as drawn. |
| F27 | S02 / Entrée / Indexation | What still works ("La recherche exacte et par mots-clés fonctionne pendant ce délai.") in the body's ink, as F27 writes it. The card stays where the entry's page puts it: the page around it is part 7's (slice 6.3). |

- **Words:** Studio's stay (T47): "Ouvrir" (F19's "Ouvrir le terme", F24's "Ouvrir le job"), the hints under the fields, "Rechercher", "Relancer le job" and its line, the states' chips. One title goes: the vocabulary note's "Ni version produit ni index", which F18 doesn't draw and its sentence already says. No new words.
- **Kept, as differences:** "Dernière actualisation" under the title; F19's badge with its button at the card's foot, not under the term (it shares the state's cell at 960 points, as F18 draws it); "Accès à la décision" beside each decision, where F20, F21, F22 and F25 write "Ben · Administration · à la confirmation" (Studio doesn't know the operator's name; part 8 draws the line 15 times, so 6.4 takes it up for every page at once); F21's motif in the right column and "Annuler", as F20's form; F21's time and author under the refusal; F21's "Terme non enregistré" at Studio's panel title size (a level-2 heading, 20 points), where F21 sets it at the body's; F19's kind list the whole width below 960 points, as every Studio filter row, where F19 draws it 240 points wide; F22's "Dernier enregistrement" row; F23's chips for every state the contract names ("Tous les jobs", "Suspendus", "Terminés"), each job by its entry and version rather than an id, the figures' further lines (the queue's count, the latency's window, the reindex's model and since); F25's further rows and "Retour à l’indexation"; F27's "Budget atteint · depuis le …", which the entry's status doesn't carry.
- **Tests:** `e2e/vocabulary.spec.ts`: F18's row at 960 and 1280 (the search's width, each button filling its column under its badge), F19's cards at 390 (apart, the name 20 points, the kind as a bold pair at the right, the line without a word, the button the whole width), the note without a title, F22's history alone under the term's card. `e2e/vocabulary-terms.spec.ts`: F21's warning beside the title. `e2e/indexing.spec.ts`: F23's figures from their cards' tops at 960 and 1280, each button filling its column, F24's cards at 390; F27's line not secondary. The whole suite (shared CSS: `.datatable.cards`, `StatusPanel`).
- **Inventory:** the eight rows `built`, with their differences.
