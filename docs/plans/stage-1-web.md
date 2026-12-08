# Stage 1 (web): Founder Studio's markets, catalog, verification and controls

Branch `web/st1-plan`, from `main` at `dd5b9f2`. Lane: web. Written on 8 December 2026 by the web thread, after the founder passed Gate 0 ("Gate 0 passed you can start stage 1", 20:06 UTC, cited by the coordinator). The stage's index is `docs/plans/stage-1.md`, which the api lane is writing. The app lane writes Stage 1's design handoff (handoff 2) for all three lanes: its brief (`docs/design/handoff-2/brief.md`, on `app/st1-plan` at `c2047b2`, items 20 to 41) already names the Studio states this plan builds without a frame, and this plan uses its names (section 6).

## 1. Goal

`docs/MILESTONES.md`, Stage 1, web: "Studio: overview and geography, with a preview of the affected branches before a zone changes (S01); catalog review and merges with history (S02); merchant verification (S03); permissions and switches, in their first form (S14)."

Sources:
- spec §2 (localities and zones; affected buyers offered replacement zones), §18 (merchants, branches, verification, campaign eligibility apart), §19 (Founder Studio: the market and catalog queue, verification and enforcement, business controls), §22 (empty states), §24 (irreversible actions confirmed in plain words), §26 (snapshots), §32 (Studio roles, restricted evidence, reasoned audit);
- ux §01 (Studio's destinations; "A deep link opens the record with its parent queue available. Hide actions outside the operator's role"), §02 (Studio at 960 points and wider), §19 (queues and casework: the record and evidence panel, filters kept on Back, the consequential-action review, the two empty states, the last refresh), §27 (S01, S02, S03, S14);
- the frames F48 to F56 of handoff 1 (`design/reference/screens/`, section 4) and `design/reference/INVENTORY.md`;
- the contract (`packages/contracts/src/operations/studio.ts`, `schemas/studio.ts`), on `main` with the mock's fixtures.

Invariants: T1, T4, T6, T7, T9, T13, T14, T17, T21, T44, T47, T48, T49, T50, T51, T52, T54, T59, T60.

## 2. Where it starts

- **Studio on `main`:** the sign-in with its second factor and the overview (F46, F47), sealed cookies (ADR-033), the standalone server; deployed to https://monbro-studio-dev.fly.dev on every merge to `main`. The rail links Marchés to the overview and lists Catalogue, Boutiques, Demandes et offres, Finances, Litiges and Paramètres under "Pas encore disponibles". The overview signs out a session it refuses (401, or 403 with no Studio role left).
- **The contract on `main`** already holds every Stage 1 Studio operation, so the web lane isn't blocked (`docs/MILESTONES.md`, "Lanes": build against the mock first):

| Screen | Operations | Roles |
|---|---|---|
| S01 | `listStudioLocalities`, `listGeographyChanges` | admin, support |
| S01 | `previewGeographyChange`; `applyGeographyChange` (Idempotency-Key; STATE_CONFLICT when the preview expired or the geography moved on) | admin |
| S02 | `listStudioCatalogProposals`; `decideCatalogProposal` (accept, match, reject; Idempotency-Key; STATE_CONFLICT once decided); `previewVariantMerge` (STATE_CONFLICT while the duplicate has units reserved or pooled); `mergeVariants` (Idempotency-Key; STATE_CONFLICT for a stale preview or for units reserved or pooled since) | admin |
| S02, S03 | `searchVariants` (active variants only), `listCategories`: both public, for finding a variant and naming categories | any |
| S03 | `listStudioVerifications`, `getStudioVerification` | admin, support |
| S03 | `createDocumentReadUrl` (a reason, audited; no Idempotency-Key); `decideVerification` (approve, request information, restrict, reject; Idempotency-Key and `If-Match`; STATE_CONFLICT when not waiting, VERSION_CONFLICT when changed) | admin |
| S14 | `listFeatureSwitches`, `previewFeatureSwitch`, `applyFeatureSwitch` (Idempotency-Key; STATE_CONFLICT for a stale preview, and for paid joins turned on outside `dev`, T44), `listFeatureSwitchChanges`, `listStudioStaff` | admin |

- **What the contract doesn't have** (asked of the api lane in section 7): a read route for one catalog proposal; a cause on STATE_CONFLICT; names for merchant and branch switch scopes; the environment's name; restricting an approved merchant and receiving an appeal (spec §19, "Verification and enforcement").
- **api's Stage 1 routes** aren't built yet. Each slice is checked on the mock first and on `dev` once the api lane has deployed its routes (section 3, "Ends when").

## 3. The slices, in order

| # | Branch | Screens | Waits for |
|---|---|---|---|
| 1 | `web/st1-studio-geography` | S01: Marchés' geography (localities and zones), the preview, the change with its reason, the history; the overview's "Le marché" panel linking to it; the shared pieces below | this plan |
| 2 | `web/st1-studio-catalog` | S02: the proposals' queue, a proposal decided, the merge chosen, previewed and made; Catalogue becomes a link, and the overview's proposals tile links to it | slice 1 |
| 3 | `web/st1-studio-verification` | S03: the verification queue, the record with its documents, the correction request, the decision; Boutiques becomes a link, and the overview's verifications tile links to it | slice 1 |
| 4 | `web/st1-studio-controls` | S14: Droits (read-only), Interrupteurs (every switch, its preview and change), the switches' history; Paramètres becomes a link; the overview's paid-joins line | slice 1; the scope names (section 7, api item 3) |

Each slice is one branch and one PR from `main`, reviewed by a fresh subagent and approved by the founder in the web thread. Slices 2 to 4 don't depend on each other; they run in this order to keep one PR open at a time. A destination becomes a link only in the slice that builds its page, never before (T49).

**Ends when:** the slice's states are built, snapshotted and checked on the mock (tests, smoke tests, the `web` workflow's screenshots beside their frames), `ci` is green, and the review is answered. A slice merges on that evidence, labelled "on the mock". Once the api lane's routes for it are on `dev`, the web lane checks the screen against `dev` and records it in the journal; Gate A needs that check, since "it passed on the mock" isn't done for a screen that needs `dev` (CLAUDE.md, "Honesty"). The `dev` check:
- reads every page and makes previews, which change nothing;
- makes a write (a geography change, a switch, a merge, a decision) only after claiming `dev` through the coordinator, since other lanes test against its data, and only where the change can be undone or the api lane has seeded a record for it; a geography change or switch is switched back afterwards;
- never turns paid joins on (CLAUDE.md, "Ask me first");
- covers the administrator's view, through the founder's sign-in (the steps go in the PR); the support view is checked on the mock and by the api lane's privacy matrix, unless the api lane grants a `dev` test number the support role through `ops`.

### What every slice shares (built in slice 1)

- **Routes.** `/geographie` and `/geographie/historique` (Marchés); `/catalogue` with the proposal open beside the queue (`?proposition=<id>`), `/catalogue/fusion` (Catalogue); `/boutiques`, `/boutiques/<verification_id>` with its correction and decision steps (Boutiques); `/parametres/droits`, `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` (Paramètres). An unknown or inaccessible id shows Studio's missing page, the same for both (T7).
- **The rail** (ux §01, FQ8's default): Marchés gains Géographie beside the overview; Catalogue, Boutiques and Paramètres become links in their slices; Demandes et offres, Finances and Litiges stay under "Pas encore disponibles". Destinations and actions show only for the roles the contract gives their operations, from the overview's `viewer_roles`, read once per full page load in the layout. Studio keeps its own map from each operation it calls to its roles, and a unit test checks it against the contract's `OPERATIONS` (a test-only import, so the contract's fixtures stay out of Studio's server). Hiding isn't the guard: the API answers FORBIDDEN (T6). On the new pages, FORBIDDEN shows the refused state ("S14 / Réservé aux administrateurs") rather than signing out; if the layout can't read the roles, the rail shows the built destinations and each page's own answer decides.
- **The states every page has:** loading; the API not answering, with a way to try again; refused (FORBIDDEN); missing (T7); and for a queue or a history, empty ("Aucun dossier à traiter") apart from filtered to nothing ("Aucun résultat pour ces filtres"), the patterns of "S02 / File vide" and "S03 / File filtrée" (ux §19; spec §22).
- **Queues** (ux §19): filters and rows at 960 points and wider, with a record column and a narrower evidence and actions panel; narrower, the record page with the evidence below. The rows keep the contract's order (oldest waiting first): there's no sort parameter, so no sorting that would only sort a page. Filters and the page's cursor live in the address (`?statut=`, `?curseur=`), so Back keeps them. The last refresh's time is the answer's `Date` header (`call()` in `apps/studio/src/api.ts` returns it), shown in Ouagadougou's time with `@monbro/domain/format` (T4, T52).
- **The consequential-action panel** (ux §19, as F48, F49 and F53 draw it): the current and new state, who is affected, the effective time, the reason, the operator's access ("Administration · autorisation accordée"), "Annuler". Studio asks a reason for every change, even where the contract makes it optional (approve, accept, match), since ux §19's review lists it; the button stays visibly unavailable until it's filled. A reason the shop will read (a request for information, a restriction, a rejection, a refused proposal) is labelled as such, so an operator's internal note doesn't reach the shop. A failure keeps what was typed.
- **Writes** go through server actions (`apps/studio/src/api.ts`). Each idempotent write carries an Idempotency-Key made when its form is rendered, kept while the body stays the same, so a double press or a retry after a lost answer returns the first receipt (T54). Editing the form makes a new key (the form keeps the last body's hash beside its key); if the first attempt had gone through, the second meets STATE_CONFLICT or VERSION_CONFLICT, never a second write. IDEMPOTENCY_MISMATCH shows the refusal with its reference and a new key. `decideVerification` sends `If-Match` with the version read, and VERSION_CONFLICT shows "S03 / Conflit de version" with the record reloaded.
- **Previews** have no read route, so the action that makes a preview renders it, and the apply form carries its `preview_id`. The time left starts from `expires_at` minus the answer's `server_time` (T1); the browser then counts down with a monotonic clock from when the answer arrived (`performance.now()`), never `Date.now()` against `expires_at`. A preview that can't be applied (STATE_CONFLICT for a stale preview, or NOT_FOUND for a purged one) shows "S01 / Aperçu périmé" and its siblings, keeping the reason typed (section 7, api item 2, for the causes Studio can't tell apart).
- **Privacy** (T9, T13, T14): Studio shows only what the contract gives: phone numbers as their last two digits, no buyer named in a preview, documents by their facts until an administrator asks to read one with a reason.
- **Copy** in `apps/studio/strings/studio.json` (vous or neutral; the copy lint). One set of words per status (T47), shared with Espace Pro (section 7, app item 2). Operators by name, never a pronoun.
- **Checks on every state:** 1280, 390 and 320 points, 200 % text, no sideways scrolling, axe (WCAG 2.2 A and AA), keyboard order matching the visual order (T51), and the `web` workflow's screenshots on `evidence` under `<branch>/<short-sha>/web/`.

### Slice 1: S01, geography (`web/st1-studio-geography`)

| State | Frame | Built from |
|---|---|---|
| S01 / Localités et zones: each locality with its zones, active or not, each zone's branch count, the geography's version, the actions the role allows | handoff 2 | components |
| S01 / Activer une zone | F48 | the frame |
| S01 / Désactiver | F49 | the frame (the contract's `archive_zone`), saying affected buyers are offered replacement zones (spec §2) |
| S01 / Activer une localité, S01 / Désactiver une localité | handoff 2 | F48 and F49 |
| S01 / Aperçu périmé | handoff 2 | components |
| S01 / Changement appliqué: the change made, with its version and time | handoff 2 | components |
| S01 / Historique: the changes, newest first, with action, reason, operator and time; its empty state | handoff 2 | components |
| S14 / Réservé aux administrateurs: the refused state every admin-only page uses | handoff 2 | components |
| S01 / Bureau: "Le marché" links to the geography ("Gérer les zones") | F47 | the frame |

The overview's other deferred parts (the inventory's S01 / Bureau row): the paid-joins panel comes with slice 4; the "Demandes de récupération" tile, the cases under a tile and "À traiter en priorité" wait for their stages' queues (Stage 2 onwards). Slice 1 also renames the sign-in's refused snapshot from `S01-connexion-motif-refus` to `S01-connexion-acces-refuse`, the slug of handoff 2's "S01 / Connexion / Accès refusé", so frame and snapshot pair.

Tests first:
- `apps/studio/src/geography.test.ts`: the action offered for each locality and zone state; the time left from `expires_at` and `server_time`, with fake clocks (T1); the reason required; the Idempotency-Key kept across a retry of the same body and renewed for an edited one; the role map checked against the contract's `OPERATIONS`.
- `apps/studio/e2e/geography.spec.ts`: the list; a zone and a locality previewed, then applied, with the reason and the key sent, and the same key on a retry; STATE_CONFLICT and NOT_FOUND on apply keeping the reason; a support operator sees the list and the history without actions, and a preview's FORBIDDEN shows the refused state; the API not answering; the history, and its empty state.

Known differences: F48 and F49 list a Plan d'achat ("Smart TV 43 pouces · Ben") and "19 sur 47" participants; buying plans arrive in Stage 3, and the contract's Impact gives counts (branches, buyers whose Mes zones it touches, open requests) and the first affected branches by name, without naming a buyer. Every frame's rail ends with "Ben · Administration": the contract has no operator name for the viewer (Ben is a buyer in the fixtures), so Studio keeps the roles and "Se déconnecter" there, as on `main`.

### Slice 2: S02, catalog (`web/st1-studio-catalog`)

| State | Frame | Built from |
|---|---|---|
| S02 / Propositions: the queue, filtered by the contract's statuses (submitted, accepted, matched, rejected), with its empty states ("S02 / File vide") | F50's table | the frame's table |
| S02 / Variantes manquantes: a proposal examined: the proposed product, pack and specs, its category by name, its photos or the missing-photo state (FQ19), its possible duplicates | F50 | the frame's record column |
| S02 / Proposition: accept as a new variant, or match to an existing one (a possible duplicate, or found with `searchVariants`) | handoff 2 | F50 and F51's panels |
| S02 / Refus avec motif: the reason the shop will read | handoff 2 | F50's panel |
| S02 / Choisir la cible: from "Fusionner deux références", the duplicate and then the variant to keep, each found with `searchVariants` | handoff 2 | components |
| S02 / Fusion | F51 | the frame, with the contract's counts (branches, stock lines, units) and a plain line that a merge can't be undone (spec §24) |
| S02 / Fusion bloquée: units reserved or pooled (STATE_CONFLICT at the preview) | handoff 2 | components |
| S02 / Fusion faite: the merge with its movements; history kept (T59) | handoff 2 | components |

A decision made returns to the queue with a confirmation line, built from components without a frame of its own. The proposal opens beside the queue from the loaded page (`?proposition=<id>`); a link to a proposal that isn't on that page shows the missing state until the api lane adds a read route (section 7, api item 1), since ux §01 asks a deep link to open its record.

Tests first: the decision bodies (match needs a variant; reject a reason; every decision a reason in Studio); F51's three checks required before the merge; a decided proposal (STATE_CONFLICT); the merge refused at the preview, and at the merge after a fresh preview; the smoke tests for each state; a support operator sees no Catalogue destination (the proposals' list is admin only).

Known differences:
- F50 offers "Informations à demander" on a proposal, its only action panel; the contract decides a proposal by accept, match or reject (spec §19 asks for more information on verifications, not proposals). The build follows the contract: a refusal says what's missing, so the shop can propose again (section 7, api item 6).
- F50's chips "À compléter" and "En revue", its "À compléter" column and its rows "Variante : Non précisée" and "Conditionnement proposé : À vérifier" have no field in the contract; its search box has no text query on the proposals' list. F50 draws no photos and no possible duplicates, which the build adds from the contract.
- F51 names "Boutique concernée : Alimentation Wend · Pissy"; the contract gives counts. Its three checks (same brand, variant and pack) are the operator's confirmations, not sent to the API.

### Slice 3: S03, verification (`web/st1-studio-verification`)

| State | Frame | Built from |
|---|---|---|
| S03 / Vérifications: the queue, filtered by status, with "S03 / File filtrée" and its empty state | handoff 2 | F50's table |
| S03 / Dossier: the merchant (its phone by its last two digits), its categories by name, its branches with their public photos, the documents' facts, the history, the permitted activities, campaign eligibility apart (spec §18) | F52 | the frame |
| S03 / Motif d'ouverture: the reason asked before a document opens | handoff 2 | components |
| S03 / Document protégé: the document's link, ready, with its expiry | handoff 2 | components |
| S03 / Lien expiré | handoff 2 | components |
| S03 / Correction demandée: the items and the reason the shop will read | F53 | the frame |
| S03 / Décision: approve with the permitted activities, or approve with a restriction (the contract's `restrict`, naming the activities still permitted) | F54 | the frame |
| S03 / Refuser | handoff 2 | F54 |
| S03 / Décision enregistrée | handoff 2 | components |
| S03 / Conflit de version (VERSION_CONFLICT), and a verification decided elsewhere (STATE_CONFLICT) | handoff 2 | components |

Reading a document: an administrator types the reason; Studio's server asks `createDocumentReadUrl` and the page shows the link (`target="_blank"`, `rel="noopener noreferrer"`) with its expiry, which the administrator opens; the file comes as an attachment. The URL isn't in the page before that answer, appears only in that link, and never goes into a cookie, a log, the history or an analytics event (T14). A support operator sees the documents' facts without the action.

Tests first: the decision bodies (approve needs an activity; request information an item and a reason; restrict and reject a reason); `If-Match` with the version read; the smoke tests for each state, with the page's HTML searched for the read URL before the read and outside its link after it, the cookies for the URL, and both for any full phone number.

Known differences:
- F52 treats "Photo de la façade" as a protected document; in the contract, branch photos are public (`Branch.photos`) and documents are identity or branch documents. Its line "L'adresse et la façade doivent être contrôlées" has no field.
- F53 has two fields ("Message à la boutique", "Motif de la décision"); the contract has one reason, "as the shop will read it", so the build has one field labelled for the shop.
- F54's "Capacité restreinte" names the capability taken away; `restrict` takes the activities still permitted (`answer_requests`, `confirm_daily_prices`, `offer_plans`), shown as choices. F54 promises the shop "pourra demander un réexamen", an appeal the contract doesn't have, so the build leaves that line out (section 7, api item 5). F54 draws no "Accès à la décision" card; the build keeps the shared panel's.
- Restricting a merchant already approved isn't in the contract: only a verification waiting for a decision is decided (section 7, api item 5).

### Slice 4: S14, permissions and switches (`web/st1-studio-controls`)

| State | Frame | Built from |
|---|---|---|
| S14 / Droits: each operator, masked (name, last two digits, roles, second factor enrolled, last sign-in), read-only, with a line saying roles are granted by the `ops` workflow | F55 | the frame's table, without its edit controls |
| S14 / Interrupteurs: every switch, by feature, then from the widest scope to the narrowest, with "a narrower switch can only close what a wider one opened" | F56 | F56's rows and lock, for every feature and scope |
| S14 / Aperçu d'un interrupteur: the impact, the reason | handoff 2 | F56's panel |
| Paid joins refused outside `dev` (T44) | F56 | F56's "Activation bloquée" |
| S14 / Historique: the switches' changes, newest first; undoing is switching back | handoff 2 | components |

New switches are made at locality and zone scope, the ones Studio can name and pick (from `listStudioLocalities`). Existing merchant and branch switches are listed, and new ones made, once the contract names their scopes and Studio can pick a merchant or branch (section 7, api item 3). Paid joins carry T44's line on every environment: only the simulated partner in `dev` takes them until the partner's evidence is recorded; Studio says "simulées" on `dev` once the API names its environment (section 7, api item 4).

Known differences: F55 edits rights ("Enregistrer les droits", "Retirer l'accès"); the contract has only `listStudioStaff`, since roles are granted by `ops` for now. F55's "Portée" column, its "Droits de Debby" checklist and its "Accès financiers" panel have no data in the contract. F56 draws only paid joins, with two environments side by side and "Environnement dev" as a scope, which isn't a `FeatureScope`; a Studio sees only its own environment's API, so it shows its own switches for every feature and scope. F56's "Preuves requises" card has no data in the contract and is left out. The inventory's S14 / Historique row moves its audit trail and rollback for switches to Stage 1, the rest staying with Stage 8.

## 4. The frames

Handoff 1's Studio frames (`design/reference/screens/`, 2560 × 1600, checked in `docs/design/handoff-1/check.md`): F48 `S01-activer-une-zone`, F49 `S01-desactiver`, F50 `S02-variantes-manquantes`, F51 `S02-fusion`, F52 `S03-dossier`, F53 `S03-correction-demandee`, F54 `S03-decision`, F55 `S14-droits`, F56 `S14-interrupteurs`. Each slice turns its frames' rows from "received 1" to "built", turns the rows the app lane added as "requested 2" for its states to "built from components" or "built from spec" (T50) until handoff 2's frames arrive, adds a row only for a state neither handoff names, and adds a known-difference row for each difference in section 3.

## 5. The mock's answers

Smoke tests pick the contract's examples through `mb_mock` (`apps/studio/e2e/helpers.ts`), which become Prism's `Prefer` header: the `empty` examples for empty queues, Prism's error examples (STATE_CONFLICT, FORBIDDEN, VERSION_CONFLICT) for refusals. For answers the examples don't hold, the test front (`apps/studio/e2e/api-front.ts`) answers from web-owned test fixtures, picked by an `example=web-<name>` token in the same `Prefer` value (`mockPrefer` in `apps/studio/src/api.ts` allows it), each checked against the contract's schema with TypeBox before it's served, so a fixture can't drift from the contract. Missing today: an inactive zone (for F48; every Ouagadougou zone in `listStudioLocalities`' example is active, and the only preview example is `archive_zone`), a locality's preview, verifications that need information, are restricted or rejected, a switch at zone scope, and a support operator's overview. The api lane can adopt them into `packages/contracts`' examples whenever it likes. The front also records each write's Idempotency-Key, `If-Match` and reason, which the tests check; it keeps nothing else of a body, as now.

## 6. States without a final frame, for handoff 2

Handoff 2's brief names 22 Studio states (items 20 to 41), and the app lane's `app/st1-plan` adds their inventory rows as "requested 2". This plan builds them under those names, agreed with the app lane on 8 December 2026:
- S01 / Localités et zones, Activer une localité, Désactiver une localité, Aperçu périmé, Changement appliqué, Historique;
- S02 / Choisir la cible, Proposition, Refus avec motif, Fusion bloquée, Fusion faite, File vide;
- S03 / File filtrée, Motif d'ouverture, Document protégé, Lien expiré, Refuser, Décision enregistrée, Conflit de version;
- S14 / Aperçu d'un interrupteur, Historique, Réservé aux administrateurs.

One correction asked of the app lane (section 7, app item 1): item 33, "S03 / Document protégé", reads "the protected document viewer", but the contract serves the document as an attachment through a short-lived link; the frame should show the link ready to open, with its expiry, after the reason.

Built from components without a frame of their own: S02's decision recorded (the queue with a confirmation line); paid joins refused outside `dev` (F56's lock).

## 7. Needs from the other lanes

**api** (the order sent through the coordinator on 8 December 2026 at 20:12 UTC; items 1 to 6 to send with this plan):
- **Order:** geography (S01), then catalog (S02), then verification with the documents' read URLs (S03), then switches and staff (S14).
1. **A read route for one catalog proposal** (`getStudioCatalogProposal`), for deep links (ux §01). Default: the proposal opens from the loaded queue page, and a link to one past it shows the missing state.
2. **The cause of a STATE_CONFLICT** (for example `param`: the preview, or the duplicate's units, or paid joins), and paid joins refused already at `previewFeatureSwitch` outside `dev`, so the operator doesn't type a reason to be refused. Default: Studio previews again after a STATE_CONFLICT on apply (a preview changes nothing): a refused preview shows the blocked state ("S02 / Fusion bloquée"), an accepted one "Aperçu périmé" with the new preview; for paid joins turned on, STATE_CONFLICT shows T44's refusal.
3. **Merchant and branch switch scopes:** a name (`scope_name`, or the `MerchantRef` or `BranchRef`) on `FeatureSwitch`, `FeatureSwitchPreview` and `FeatureSwitchChange`, and a way for Studio to pick a merchant or branch. Default: slice 4 makes new switches at locality and zone scope only.
4. **The environment's name** (for example on `getStudioOverview`), for "simulées" on `dev` (F56, T44). Default: T44's line on every environment.
5. **Enforcement and appeals** (spec §19): restricting an approved merchant, and receiving its appeal; which stage brings them. Default: Stage 1 decides verifications waiting for a decision only.
6. **A request for information on a catalog proposal** (F50), if the api lane chooses to add one. Default: none (slice 2's known differences).

**app:**
1. Handoff 2's item 33 reworded (section 6), before the founder pastes the brief.
2. One set of words per status and label across Espace Pro and Studio (T47), agreed before slices 2 and 3: the six verification statuses (M02's states name five: "En examen", "Informations demandées", "Approuvée", "Restreinte", "Refusée"; draft has none yet), the catalog proposal statuses (M07), the nine `VerificationItem` labels (M02 / Informations demandées, F53), the campaign eligibility statuses (F52, M02 / Plans d'offre en attente), and the three activities.

## 8. Needs from the founder

- Paste handoff 2 into Claude Design when the app lane sends it (its Studio part is items 20 to 41).
- Approve each slice's PR by decision card in the web thread.
- Once a slice's routes are on `dev`: sign in to Studio on `dev` and try the flow, with the steps in the PR (section 3, "Ends when"). No step turns paid joins on.

No new secret, service or ADR is expected; if one becomes necessary, it's reserved through the coordinator and asked for in its PR. A support operator's account on `dev`, if wanted for the `dev` check, is a staff grant the api lane makes through `ops` on a `dev` test number. The gaps in section 7 go to the api lane; any that is a product decision becomes an FQ with a default in the slice's PR.

## 9. Risks

1. **The contract moves as the api lane builds,** answering section 7 among other things. Studio is typed from the contract's schemas, so a change fails Studio's typecheck when `main` is merged in; each slice merges `main` before its review.
2. **Frames ahead of the contract** (F50's request for information, F53's two fields, F54's appeal, F55's edit controls, F56's two environments): the build follows the contract and lists each difference; if the founder prefers a frame, the api lane changes the contract first.
3. **Reading documents:** the URL serves the file as an attachment, so "S03 / Document protégé" is a link that downloads or opens it in a new tab, not a viewer inside Studio; Studio's headers stay as they are.
4. **Roles on every page:** the layout reads the overview's `viewer_roles` once per full page load. If that adds noticeable time on `dev`, the slice measures it and proposes another way in its PR.
5. **Mock before `dev`:** the routes may land after the screens, so the `dev` check comes later, before Gate A; writes on `dev` need a claim and an undo (section 3).
6. **Smoke test time:** each slice adds a spec file and screenshots at four widths (ADR-032); the PR reports `web-smoke`'s duration.
