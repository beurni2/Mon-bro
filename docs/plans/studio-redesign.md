# Founder Studio's redesign (web lane)

Written on 23 December 2026 by the web thread, on `web/st2a-redesign-plan`, from `main` at `bdf4513`.

**The ask.** The founder, on 23 December 2026 at 01:25 UTC: "i think the founder studio web app is overly designed and very confusing. this is a new redesign to it", with "Founder Studio redesign specification" V1.0 (`docs/mon-bro-studio-redesign-spec-v1.md`, cited "studio §5.1"). At 01:27 UTC, on a decision card: "Build from the specification". How it ranks, and why there's no design handoff and no switch between two menus: ADR-066.

**What it must do.** Someone who opens Studio for the first time can answer three questions: what needs me, what is this, what can I safely do next (studio §1).

**The map.** `docs/plans/studio-redesign-map.md` gives every page and every state its new place, its roles, its slice and its test.

## 1. What confuses today

From today's pages, side by side with the specification:
- The menu has six destinations and a list of what isn't available, and the work waits in four of them. The opening page mixes queues, market figures, roles and a panel about paid joins.
- Each page repeats where it is three times (the crumb, the menu, the tabs) and carries two badges before its title.
- Every block is a bordered card, so nothing stands out: a fact, a warning and a decision weigh the same.
- A case shows all its forms at once, open and empty, beside the record they're about.
- Filters are rows of chips, one row per filter, above most queues.

## 2. What stays exactly as it is

- **Who may do what** (T6) and **what each answer holds** (T8, T9, T13, T14). No page asks the API for more than today, and the leak checks run on every page as before. One answer should hold less: section 6, 1.
- **Every action:** its preview, its reason, its version check, its one key per body, and what Studio says when no answer came (T54; studio §15 describes what's built).
- **The words** of notices, reasons, refusals and consequences. A new word comes from the specification, or is listed in its slice's pull request.
- **Every state** of the inventory, with its name, fixture and test.
- **The sign-in** as PR #289 rebuilds it, approved by the founder's card at 00:42 UTC on 23 December and waiting for its merge; slice 1 starts from it. Its side panel was looked at once more in slice 8: it keeps Studio's name alone, since "Étape n sur 3" already says the step.

## 3. The new Studio

**Since 24 December 2026 (ADR-073, `docs/plans/studio-plain-words.md`):** « Catégories et attributs » is « Catégories », « Recherche et indexation » is « Recherches » without Indexation, and « IA et opérations » is « Technique », which holds Indexation too. The table below keeps the names the redesign was built with.

**Six areas** (studio §3.1), each shown only to the roles that can read something in it:

| Area | Its pages | What isn't there yet |
|---|---|---|
| **À traiter** | the work list, where Studio opens | plan reports (Stage 7), finance exceptions (Stage 4) |
| **Catalogue** | Propositions · Produits · Catégories et attributs · Types de boutique · Photothèque · Recherche et indexation | imports, in no stage yet: "Imports et indexation" would announce them, so the tab is named for what it holds |
| **Boutiques** | the shops' verification files | every shop's list, and a shop's own record (section 6) |
| **Assistance** | Dossiers · Signalements (Demandes, Avis, Messages) · Comptes | Plans (Stage 7), Activité du marché (Stages 3 and 6) |
| **Finances** | none | all of it (Stage 4). The area isn't in the menu until then |
| **Réglages**, below a rule | Localités et zones · Équipe et accès · Fonctions · IA et opérations | notifications, business settings and reports (Stages 5 and 8) |

Nothing announces what isn't built: "Pas encore disponibles" goes. An area opens on the first of its pages the operator's roles can read (studio §6.1), so support, which reads only the searches without results in Catalogue, lands there and is never refused.

**One frame** (studio §4.2, §4.3):
- At 1024 points and wider: a light menu, 224 wide, always there; a 64-point header with the environment, who is signed in with their role, and "Se déconnecter"; the page with 32 points around it, at most 1440 wide.
- From 768 to 1023: the same menu, narrower, its words kept; a record in one column.
- Below 768: the wordmark, the environment and "Menu", which opens the areas over the page.
- The page the operator is on is marked by its weight, a bar and the forest colour, never by colour alone (T49).

**One page order** (studio §4.1): the way back or the area's pages, the title, one line when it's needed, the search and filters on one row, the content, then the actions. Sections are told apart by space and a thin rule. A border is kept for a field, a button and a message that needs an answer.

**Three kinds of page:**
- **A list:** one table, with "Dernière actualisation" above it; on a phone, each row stacks with its labels. One link per row, "Examiner" or "Ouvrir". One row of labelled choices with "Afficher", and "Effacer les filtres" when one is set. An empty queue and a filter that finds nothing say different things.
- **A record:** its name, status and reference; its facts as labelled pairs; its history last; and beside it, on a wide screen, only the actions this operator can take now. A form opens when its action is chosen, one at a time.
- **A decision:** what it does, to what, who reads it, the reason, then one button that names it.

**Coming back** (studio §3.3): a record's way back returns to the list as it was, with its filters, its page and its scroll.

**Colour and type.** The brand's tokens only: the page on the surface tone, the menu on cream, forest for the selected area and the one main action. The brand's own type sizes (ADR-066, 3).

## 4. Choices the specification leaves open

| Question | Choice | Why |
|---|---|---|
| Where the overview's market figures go (open localities, closed ones, active branches) | Réglages → Localités et zones, the page they count | studio §3.2: figures move to the area they belong to. The finance role can't open that page, so it stops seeing these three counts until its own area exists (Stage 4) |
| The overview's line about paid joins | Réglages → Fonctions, whose switch it reads | the same |
| The AI budget's warning | the one banner À traiter may carry, for the roles that read the budget | studio §5.1 allows one; FQ98 makes Studio the only place the founder learns it |
| Local vocabulary, searches without results, catalogue and demand | with Indexation, behind Catalogue's sixth tab, which opens on a short list of the four | studio §6.4 groups them; seven or nine tabs would bring the confusion back |
| Models, budget and usage of the AI | behind Réglages → IA et opérations, the same way | studio §10.4 |
| Reported requests, reviews and messages | one tab, Signalements, with a choice of type; three lists, not one | the API has three queues with their own states; a merged list would need a new read |
| Pictograms in the menu | none | À traiter and Assistance have none, and none may be drawn (T50) |
| The oldest item's age in a queue | not shown | the API doesn't give it; studio §5.1 makes it optional |
| Tabs on a phone | the current page's name, which opens the list of the area's pages | six tabs would fill a third of a small screen |

## 5. The slices

Each is one pull request from `main`, with a fresh review, its tests, its screenshots at 1280, 390, 320 and 390 with text at 200 %, and the founder's approval. A state rebuilt in its slice reads `built` in the inventory, with the section of the redesign it follows (`docs/DESIGN-HANDOFF.md`). The slices follow PR #289's merge.

| Slice | Branch | What | Done when |
|---|---|---|---|
| 0 | `web/st2a-redesign-plan` | This plan, the map, the specification as a source, ADR-066, FQ105 | merged |
| 1 | `web/st2a-redesign-shell` | The menu, the header, the page order and the base styles on every page; À traiter; every address moved, the old ones leading to the new; the two short lists (Recherche et indexation, IA et opérations), so no role loses a page on the way (9 states, 6 of them the sign-in's, checked in the new frame and otherwise unchanged) | every old address opens the same record with its filters; each role reaches every page it can open today; every page reads in the new frame |
| 2 | `web/st2a-redesign-cases` | The list, record, choice-of-action and way-back parts; the cases' list, a case, the reported messages' list, a reported message (18 states) | a note, a message to the buyer and a decision can't be confused (studio §18, 9, 10, 12) |
| 3 | `web/st2a-redesign-proposals` | Propositions and one proposal or suggestion, to its decision; the shops' files and one shop's (39 states) | studio §18, 4 and 6, and 8 but for the notification's status |
| | | **The founder looks at the menu and the five screens on `dev`.** What they change goes into the parts before anything else moves | the founder's word: "its all good", 16:22 UTC on 23 December 2026 |
| 4 | `web/st2a-redesign-products` | Produits: the list, a family, a variant, their editors, publication, archiving, merging (32 states) | studio §18, 5 |
| | `web/st2a-redesign-shops` | Boutiques lists every shop, and one shop has a page of its own (studio §7.1, §7.3), on the reads section 6, 2 asked for (2 new states) | a shop is found by its name, its state and its zone; the switches read the new list |
| 5a | `web/st2a-redesign-catalog` | Categories, shop types, photos (28 states) | |
| 5b | `web/st2a-redesign-search` | Recherche et indexation: vocabulary, indexing, searches without results, catalogue and demand (18 states) | |
| 6 | `web/st2a-redesign-assistance` | Accounts, reported reviews, reported requests (29 states) | studio §18, 11 and 13 |
| 7 | `web/st2a-redesign-settings` | Localities, team, functions, AI (28 states) | studio §18, 20 |
| 8 | `web/st2a-redesign-close` | The whole of Studio, in order: the specification's scenarios (section 7); every page at four sizes and from the keyboard; its weight; one way out of every form, a loading page with the shape of what comes, one refusal; a send cut on its way, Studio deployed again meanwhile, and a page that can't be shown (3 new states); the sign-in's panel; the old styles removed; the map and the inventory reconciled | no state without a page, no style without a use |

Slices 2 to 7 can meet a page of a later slice in the new frame with its old inside: it works, and it looks half moved until its turn.

## 6. What the redesign needs from the other lanes

From the **api** lane, after its AI evaluation. It agreed at 03:32 UTC on 23 December 2026, in three pull requests: 1 and 4 together, then 2, whose shapes it sends before it builds, then 3. Until each lands, the slices are built on today's answers:
1. **The work list's queues by role.** `getStudioOverview` gives every role all six counts, and Studio hides those it can't list. Studio §18's scenario 1 asks that the count not leave the API: only the queues the operator may list. On `dev` since the api lane's PR #303 (11:59 UTC on 23 December 2026).
2. **Every shop, and one shop's own record:** its branches, addresses, hours, activities, registered products, team and public page (studio §7.1, §7.3). Today Studio reads verification files (`listStudioVerifications`, `getStudioVerification`), and administration finds a merchant by name for the switches (`listStudioMerchants`), without a status or a record. Then a slice of its own. Until `web/st2a-redesign-shops`, Boutiques held the files and said so. On `dev` since the api lane's PR #305 (14:14 UTC on 23 December 2026): `listStudioShops`, `getStudioShop` and `listStudioBranchProducts`, for administration and support. `web/st2a-redesign-shops` reads them, for the switches too: Studio calls neither `listStudioMerchants` nor `listStudioVerifications` any more, and a shop's page reads `getStudioVerification` for the evidence. "Voir la page publique" needs the site's address in Studio's own settings, `MONBRO_SITE_URL` in `infra/studio/fly.toml`: the api lane adds it with its `api/st2-reservation-dates`; until then the page says "En ligne" with no link.
3. **Whether a shop was told of a decision** (studio §7.2, scenario 8): queued, sent or failed. No answer holds it. Until then Studio says what the shop reads, not that it received it. The api lane's answer (07:39 UTC on 23 December 2026): the API sends shops no notification before Stage 5 (`docs/MILESTONES.md`: push, its attempts recorded, T46), so a state today would describe a delivery that doesn't exist. The field comes with that push, and Studio keeps these words until then: they are scenario 8's true state.
4. **The place of a list's page.** The support cases' cursor carries the last case's own place, so a page still follows it once that case has moved in the list.

For the **app** lane: Studio's frames leave handoffs 5 and 6, which it's preparing (ADR-066, 4). The web lane's drafts for them asked for these, which the slices build instead:
- For handoff 5, 13 frames: the vocabulary's states that were `new` in the inventory (empty, a new term incomplete, a phrase to clarify, no answer, created, changed, changed meanwhile, retired) and S13's test adapter: slices 5 and 7.
- For handoff 6, 17 frames of Stage 3: a pack followed in Le Prix du Jour (S02: not followed, follow, incomplete definition, followed, stop, recorded, the followed packs' list) and the checks of sampled prices (S05 / Prix du jour: the day's checks, none, one check, a different price, a price held, a price withdrawn, a price changed meanwhile, the checks recorded): Stage 3's own slices, in the new Studio. Its three frames of W03 stay in handoff 6.

## 7. The specification's scenarios (studio §18)

Read once more in order on the finished pages, in slice 8 (24 December 2026). The specs are in `apps/studio/e2e/`; what the API refuses is the api lane's, in `tests/src/privacy/` and `services/api`.

| | What must hold | Where it's proved |
|---|---|---|
| 1 | Each role reaches its queues, and no other queue or count | `overview.spec.ts` (administration, support, finances), `navigation.spec.ts` ("each role sees only the areas and the pages it may read"), `src/roles.test.ts` against the contract. The API sends no count a role can't list (section 6, 1) |
| 2 | Nothing to handle, and nothing for these filters, say different things; the time shown is the data's; what couldn't be read is said | Each list's "vide" and "aucun résultat" (`cases`, `messages`, `reviews`, `moderation`, `submissions`, `entries`, `shops`, `photos`, `vocabulary`), and the "vide" of the lists with no filter that hides (`indexing`, `ai-usage`, `shop-types`); `overview.spec.ts` for the time, kept when the API stops answering; `shops.spec.ts` for a list whose zones can't be read |
| 3 | At 1280, 390, 320 and text at 200 %: readable, from the keyboard, nothing cut | `whole.spec.ts`: all 63 pages, at the four sizes, with each folded part open, and those inside it: nothing cut, each control 48 points high and wide. At 1280 and 320, from the keyboard alone: every control reached once, in the order the page holds them, in view, with its focus drawn. A test fails if a page of Studio is missing from its list |
| 4 | A proposal matched to the published product, registered only with the shop's consent and once | `decisions.spec.ts`, `submissions.spec.ts` ("sent used and without asking to be registered"); once, by its key (T54, `resend.spec.ts`) |
| 5 | A shop's picture never becomes the product's official photo by itself; a check that fails stops the publication and says so | `proposal-editor.spec.ts` ("no image"), `photos.spec.ts`, `entries.spec.ts` ("a failed check stops the publication") |
| 6 | No draft, archived or other model approved as the product; nothing merged by a likeness | `proposal-editor.spec.ts`, `decisions.spec.ts`; a merge is asked for by a person, after its preview (`catalog.spec.ts`) |
| 7 | An import's dry run | Not built: no import exists |
| 8 | A shop's decision names its branch, who decided and why, and touches no other branch | `verification.spec.ts`, `shops.spec.ts`: a file covers the branches it lists, one or two, and the check before each decision names every one of them. That no other branch changes is the API's to hold, and is tested there. But for the notification's status, which no answer holds before Stage 5 (section 6, 3) |
| 9 | An internal note and a message to the buyer can't be confused | `cases.spec.ts` ("a note goes with the case's version and its own key, and the buyer never reads it") |
| 10 | A case Studio opened has no message to the buyer; a decided one shows its outcome; an appeal shows the decision it contests | `cases.spec.ts` ("a case Studio opened", "recours") |
| 11 | An account search is masked, for a case and a reason, for a limited time, limited in number, and never one's own | `support.spec.ts`; the limit of 20 searches in 10 minutes is `tests/src/support/accounts.test.ts`'s, and what the answer leaves out is `tests/src/privacy/`'s |
| 12 | A reported message shows that message and its report alone | `messages.spec.ts` ("the message as it was, never the thread") |
| 13 | A reported request without the buyer's name, phone or budget; its removal asks a reason and a confirmation | `moderation.spec.ts` |
| 14 | Support can't decide by calling the API itself, nor by an address or a changed role | `tests/src/privacy/matrix*.test.ts`; in Studio, "support" and "a role the API refuses" in each decision's spec |
| 15 | Two operators on one record: the second reads what stands, and loses nothing typed | "changé entre-temps" and "déjà décidé" in `cases`, `messages`, `reviews`, `moderation`, `decisions`, `editor`, `schemas`, `shop-types`, `vocabulary-terms` |
| 16 | A send with no answer, sent again, is one decision | The same specs, "sans réponse". A command has a key: the same words send the same one, also when the connection drops between the browser and Studio. A change with no key (a category's draft, a product's, a word, a shop type) names the version it was read at, and its record is read before it's sent again: `connection.spec.ts` has a word already saved, the unit tests of each the rest. `resend.spec.ts` cuts the connection under 34 forms, all but the photo's, and sends each again in two ways: with no answer, then with a refusal. The page says each time that the first send may have been recorded, never that nothing was done. The photo's own page does it itself (`photos.spec.ts`). Each form's way out: `ways-out.spec.ts`, the 11 with a page of their own |
| 17, 18, 19 | Refunds, exceptional releases, a campaign's close | Stages 4 and 6, when payments and campaigns exist |
| 20 | A function turned off stops new activity, not what exists | `switches.spec.ts` and `geography.spec.ts` say it before each change; what stops is the api lane's test |
| 21 | No private data in events or logs | Studio sends no page event and writes no log of its own. What an answer adds beyond what a page shows never reaches the browser: planted values in the specs that read private records, and `operator-ids-check.ts` reads every answer of a run |
| 22 | Each old address opens the same record; the way back finds the list as it was | `navigation.spec.ts` ("every address Studio had leads to its new one"), `cases.spec.ts`, `entries.spec.ts` |
| 23 | The keyboard, the labels, text at 200 %, focus after a step, 48-point controls, no state by colour alone | `whole.spec.ts`, and axe on each state (`accessible()` in `helpers.ts`). Each state has its words beside its colour (`status.tsx`, the badges); that no colour says something alone was read on the screenshots, no test holds it. **Not tried:** a screen reader, which needs a person |
| 24 | The buyer's own flow | Not built: the founder keeps today's flow (FQ105, answered on 23 December 2026) |

## 8. What the specification asks that is done otherwise

| It asks | What's done |
|---|---|
| Task timings and observations before starting (studio §19, phase 0) | No one but the founder uses Studio yet, on `dev`. The observation is theirs. For the five main screens, slices 1 to 3 record before and after: the page's height at 1280, and how many controls, borders and words it opens on |
| A test with a second operator, "when available" (phase 1) | None yet. The founder looked after slice 3, on 23 December 2026: "its all good" |
| Performance budgets, slow networks and small devices (studio §16) | Measured in slice 8 on the finished pages, seven of them, at 400 kbit/s with 400 ms of delay and a processor four times slower: a page reads in 1.5 s, and every button answers within 6.7 s on a first visit, 1.4 s at most on the next. A first visit downloads about 275 KB at most, 200 of them the scripts every page shares, kept by the browser. `whole.spec.ts` holds every page to a budget, compressed: 12 KB of page (the heaviest has 8.4), 8 of styles, 50 of type, 220 of scripts. Not measured: the pictures a page shows, whose sizes are the storage's, and a real small phone |
| Proposals filtered by category and by a text (studio §6.2) | By state and by who sent them: `listStudioCatalogSubmissions` takes nothing else, and filtering only the page shown would hide what's on the next ones. The category stays on each proposal. To ask of the api lane if the list grows long |
| A capability matrix (studio §20) | The map's section 1, which `apps/studio/src/roles.test.ts` keeps true against the contract |
| A design file (studio §20) | None: the screenshots of each slice, by state, at the four sizes (ADR-066, 4) |
| A navigation switch, `/studio` before each address, 26/32 and 20/28 type | ADR-066, 3, 5 and 6 |

## 9. Out of it

- The buyer rule of studio §1: the founder keeps today's flow (FQ105, 01:53 UTC on 23 December 2026).
- Anything the specification describes that doesn't exist: section 3's last column.
- `apps/site`, Espace Pro and the app.
- New reads, new roles, new dependencies.
