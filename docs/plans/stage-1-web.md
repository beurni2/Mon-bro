# Stage 1 (web): Founder Studio's markets, catalog, verification and controls

Branch `web/st1-plan`, from `main` at `dd5b9f2`. Lane: web. Written on 8 December 2026 by the web thread, after the founder passed Gate 0 ("Gate 0 passed you can start stage 1", 20:06 UTC). The stage's index is `docs/plans/stage-1.md` (api lane); the app lane writes Stage 1's design handoff (handoff 2) for all three lanes, and this plan lists the web lane's states for it (section 6).

## 1. Goal

`docs/MILESTONES.md`, Stage 1, web: "Studio: overview and geography, with a preview of the affected branches before a zone changes (S01); catalog review and merges with history (S02); merchant verification (S03); permissions and switches, in their first form (S14)."

Sources:
- spec §2 (localities and zones), §18 (merchants, branches, verification, campaign eligibility apart), §19 (Founder Studio: the market and catalog queue, verification and enforcement, business controls), §26 (snapshots), §32 (Studio roles, restricted evidence, reasoned audit);
- ux §01 (Studio's destinations; "Hide actions outside the operator's role"), §02 (Studio at 960 points and wider), §19 (queues and casework: the record and evidence panel, filters kept on Back, the consequential-action review, the two empty states, the last refresh), §27 (S01, S02, S03, S14);
- the frames F48 to F56 of handoff 1 (`design/reference/screens/`, section 4) and `design/reference/INVENTORY.md`;
- the contract (`packages/contracts/src/operations/studio.ts`, `schemas/studio.ts`), already on `main` with the mock's fixtures.

Invariants: T1, T6, T7, T9, T13, T14, T17, T21, T44, T47, T48, T49, T50, T54, T59.

## 2. Where it starts

- **Studio on `main`:** the sign-in with its second factor and the overview (F46, F47), sealed cookies (ADR-033), the standalone server; deployed to https://monbro-studio-dev.fly.dev on every merge to `main`. The rail lists Catalogue, Boutiques, Demandes et offres, Finances, Litiges and Paramètres under "Pas encore disponibles".
- **The contract on `main`** already holds every Stage 1 Studio operation, so the web lane isn't blocked (`docs/MILESTONES.md`, "Lanes": build against the mock first):

| Screen | Operations | Roles |
|---|---|---|
| S01 | `listStudioLocalities`, `listGeographyChanges` | admin, support |
| S01 | `previewGeographyChange`, `applyGeographyChange` (Idempotency-Key; STATE_CONFLICT when the preview expired or the geography moved on) | admin |
| S02 | `listStudioCatalogProposals`, `decideCatalogProposal` (accept, match, reject; Idempotency-Key), `previewVariantMerge`, `mergeVariants` (Idempotency-Key; STATE_CONFLICT while the duplicate has units reserved or pooled); `searchVariants` (public) to find a variant | admin |
| S03 | `listStudioVerifications`, `getStudioVerification` | admin, support |
| S03 | `createDocumentReadUrl` (a reason, audited; no Idempotency-Key), `decideVerification` (approve, request information, restrict, reject; Idempotency-Key and `If-Match`; STATE_CONFLICT when not waiting) | admin |
| S14 | `listFeatureSwitches`, `previewFeatureSwitch`, `applyFeatureSwitch` (Idempotency-Key; paid joins outside `dev` STATE_CONFLICT, T44), `listFeatureSwitchChanges`, `listStudioStaff` | admin |

- **api's Stage 1 routes** aren't built yet. Each slice is checked on the mock first and on `dev` once the api lane has deployed its routes (section 3, "Ends when").

## 3. The slices, in order

| # | Branch | Screens | Waits for |
|---|---|---|---|
| 1 | `web/st1-studio-geography` | S01: the rail's Stage 1 destinations; Marchés' geography (localities and zones), the preview, the change with its reason, the history; the overview's queue tiles linking to S02 and S03; the shared pieces below | this plan |
| 2 | `web/st1-studio-catalog` | S02: the proposals' queue, a proposal examined and decided, the merge previewed and made | slice 1 |
| 3 | `web/st1-studio-verification` | S03: the verification queue, the record with its documents, the correction request, the decision | slice 1 |
| 4 | `web/st1-studio-controls` | S14: Droits (read-only), Interrupteurs (every switch, its preview and change), the switches' history | slice 1; the scope names (section 7, api item 2) |

Each slice is one branch and one PR from `main`, reviewed by a fresh subagent and approved by the founder in the web thread. Slices 2 to 4 don't depend on each other and run in this order only to keep one PR open at a time.

**Ends when:** the slice's states are built, snapshotted and checked on the mock (tests, smoke tests, the `web` workflow's screenshots beside their frames), `ci` is green, and the review is answered. A slice merges on that evidence, labelled "on the mock". Once the api lane's routes for it are on `dev`, the web lane checks the screen against `dev` (Studio's pages answer, the refusals and the role hiding behave as on the mock, with the founder signing in where a session is needed, as for Gate 0) and records it in the journal; Gate A needs that check, since "it passed on the mock" isn't done for a screen that needs `dev` (CLAUDE.md, "Honesty").

### What every slice shares (built in slice 1)

- **Routes.** `/geographie` and `/geographie/historique` (Marchés); `/catalogue`, `/catalogue/<proposal_id>`, `/catalogue/fusion` (Catalogue); `/boutiques`, `/boutiques/<verification_id>` with its correction and decision steps (Boutiques); `/parametres/droits`, `/parametres/interrupteurs`, `/parametres/interrupteurs/historique` (Paramètres). An unknown or inaccessible id shows Studio's missing page, the same for both (T7).
- **The rail** (ux §01, FQ8's default): Marchés, Catalogue, Boutiques and Paramètres become links; Demandes et offres, Finances and Litiges stay under "Pas encore disponibles". Destinations and actions show only for the roles the contract names for their operations (each operation's `studioRoles`, read from `@monbro/contracts`, not copied), from the overview's `viewer_roles`. Hiding isn't the guard: the API answers FORBIDDEN (T6), and a page reached by its address without the role shows the refused state.
- **Queues** (ux §19): filters and sortable rows at 960 points and wider, with a record column and a narrower evidence and actions panel; narrower, the record page with the evidence below. Filters live in the address (`?statut=`), so Back keeps them. "Aucun dossier à traiter" for an empty queue, "Aucun résultat pour ces filtres" for an empty filter. The last refresh's time from the API's answer, in Ouagadougou's time (`@monbro/domain/format`).
- **The consequential-action panel** (ux §19, as F48, F49, F53 and F54 draw it): the current and new state, who is affected, the effective time, "Motif de la décision" (required: the button stays visibly unavailable until it's filled, and the server refuses it empty), the operator's access ("Administration · autorisation accordée"), "Annuler". A failure keeps what was typed.
- **Writes** go through server actions (`apps/studio/src/api.ts`). Each idempotent write carries an Idempotency-Key made when its form is rendered, so a double press or a retry after a lost answer returns the first receipt (T54); `decideVerification` sends `If-Match` with the version it read, and VERSION_CONFLICT shows "the record changed" with the record reloaded. IDEMPOTENCY_MISMATCH can't come from Studio's own forms; if it does, the refusal with its reference.
- **Previews** have no read route, so the preview's answer is rendered by the action that made it and the apply form carries its `preview_id`. The time left comes from `expires_at` and the answer's `server_time`, plus what Studio's server measured since (T1). An expired or stale preview (STATE_CONFLICT on apply) shows "preview again", keeping the reason typed.
- **Privacy** (T9, T13, T14): Studio shows only what the contract gives: phone numbers as their last two digits, no buyer named in a preview, documents by their facts until an admin asks to read one with a reason.
- **Copy** in `apps/studio/strings/studio.json` (vous or neutral; the copy lint). Statuses keep one set of words each (T48): verification statuses as the app lane's M02 states name them ("En examen", "Informations demandées", "Approuvée", "Restreinte", "Refusée"; section 7, app item 2). Operators by name, never a pronoun.
- **Checks on every state:** 1280, 390 and 320 points, 200 % text, no sideways scrolling, axe (WCAG 2.2 A and AA), keyboard order matching the visual order, and the `web` workflow's screenshots on `evidence` under `<branch>/<short-sha>/web/`.

### Slice 1: S01, geography (`web/st1-studio-geography`)

States (section 6 marks those without a frame):

| State | Frame | Built from |
|---|---|---|
| S01 / Géographie: each locality with its zones, active or not, each zone's branch count, the geography's version, the actions the role allows | none | components |
| S01 / Activer une zone | F48 | the frame |
| S01 / Désactiver | F49 | the frame (the contract's `archive_zone`) |
| S01 / Activer une localité, S01 / Désactiver une localité | none | F48 and F49 |
| S01 / Aperçu expiré: STATE_CONFLICT on apply | none | components |
| S01 / Modification enregistrée: the change made, with its version and time | none | components |
| S01 / Historique: the changes, newest first, with action, reason, operator and time | none | components |
| S01 / Bureau: the queue tiles become links to S02 and S03 | F47 | the frame |

Tests first:
- `apps/studio/src/geography.test.ts`: the action offered for each locality and zone state; the time left from `expires_at` and `server_time` on a fake clock (T1); the reason required; the Idempotency-Key kept across a retry and new for a new preview; destinations and actions per role from the contract's `studioRoles`.
- `apps/studio/e2e/geography.spec.ts` (the test front records what Studio sends): the list; preview then apply with the reason sent and the same key on a retry; STATE_CONFLICT keeping the reason; a support operator sees the list and the history without actions, and a preview's FORBIDDEN shows the refused state; the API not answering; the history.

Known differences to record in the inventory: F48 and F49 list a Plan d'achat with "Smart TV 43 pouces · Ben" and "19 sur 47" participants; buying plans arrive in Stage 3, and the contract's Impact gives counts (branches, buyers whose Mes zones it touches, open requests) and the first affected branches by name, without naming a buyer. The build follows the contract.

### Slice 2: S02, catalog (`web/st1-studio-catalog`)

| State | Frame | Built from |
|---|---|---|
| S02 / Propositions: the queue, filtered by the contract's statuses | none | F50's table |
| S02 / Variantes manquantes: a proposal examined, with its photos (or the missing-photo state, FQ19) and its possible duplicates | F50 | the frame |
| S02 / Accepter, S02 / Rattacher (to an existing variant, found with `searchVariants` or among the possible duplicates), S02 / Refuser (with the reason the shop will read) | none | F50 and F51's panels |
| S02 / Décision enregistrée | none | components |
| S02 / Fusion | F51 | the frame, with the contract's counts (branches, stock lines, units) |
| S02 / Fusion impossible: units reserved or pooled (STATE_CONFLICT) | none | components |
| S02 / Fusion faite: the merge with its movements; history kept (T59) | none | components |

Tests first: the decision forms' bodies (match needs a variant; reject needs a reason); the merge's checks required before it; a decided proposal (STATE_CONFLICT); the smoke tests for each state; a support operator sees no Catalogue destination (the proposals' list is admin only).

Known differences: F50 offers "Informations à demander" on a proposal, which the contract doesn't have (accept, match, reject; spec §19 asks for more information on verifications, not proposals). The build follows the contract: a refusal says what's missing, so the shop can propose again (section 7, api item 3). F51's three checks (same brand, variant and pack) are the operator's confirmations before the merge, not sent to the API.

### Slice 3: S03, verification (`web/st1-studio-verification`)

| State | Frame | Built from |
|---|---|---|
| S03 / Vérifications: the queue, filtered by status | none | F50's table |
| S03 / Dossier: the merchant, its branches, the documents' facts, the history, campaign eligibility apart (spec §18) | F52 | the frame |
| S03 / Consulter la pièce: the reason asked before a document opens | none | components |
| S03 / Pièce ouverte: the link with its expiry; S03 / Lien expiré | none | components |
| S03 / Correction demandée | F53 | the frame |
| S03 / Décision: approve with the activities, or approve with a restriction (the contract's `restrict`) | F54 | the frame |
| S03 / Refuser | none | F54 |
| S03 / Décision enregistrée; S03 / Dossier modifié (VERSION_CONFLICT or STATE_CONFLICT) | none | components |

Document reading: an admin types the reason; Studio's server asks `createDocumentReadUrl` and opens the URL in a new tab with no referrer. The URL never goes into the page before that, nor into a cookie, a log, the history or an analytics event (T14); a support operator sees the documents' facts without the action.

Tests first: the decision bodies (approve needs an activity; request information needs an item and a reason; restrict and reject a reason); `If-Match` with the version read; the smoke tests for each state, with the page's HTML and cookies searched for the read URL and for any full phone number.

Known differences: F53 has two fields ("Message à la boutique", "Motif de la décision"); the contract has one reason, "as the shop will read it". F54's "Capacité restreinte" is free text; the contract names activities (`answer_requests`, `confirm_daily_prices`, `offer_plans`), shown as choices. Restricting a merchant already approved isn't in the contract (only a verification waiting for a decision is decided).

### Slice 4: S14, permissions and switches (`web/st1-studio-controls`)

| State | Frame | Built from |
|---|---|---|
| S14 / Droits: each operator, masked (name, last two digits, roles, second factor enrolled, last sign-in), read-only, with a line saying roles are granted by the `ops` workflow | F55 | the frame, without its edit controls |
| S14 / Interrupteurs: every switch, by feature, then from the widest scope to the narrowest, with "a narrower switch can only close what a wider one opened" | F56 | the frame |
| S14 / Aperçu de l'interrupteur: the impact, the reason | none | F56's panel |
| S14 / Participations payantes bloquées: STATE_CONFLICT outside `dev` (T44) | none | F56's "Activation bloquée" |
| S14 / Historique: the switches' changes, newest first; undoing is switching back | none | components |

Known differences: F55 edits rights ("Enregistrer les droits", "Retirer l'accès"); the contract has only `listStudioStaff`, since roles are granted by `ops` for now. F56 shows two environments side by side; a Studio sees only its own environment's API, so it shows its switches, and paid joins' refusal comes from the API. F56's "Preuves requises" card has no data in the contract and is left out. The inventory's S14 / Historique row says Stage 8 for the audit trail and rollback; Stage 1 builds its first form from `listFeatureSwitchChanges`.

## 4. The frames

Handoff 1's Studio frames (`design/reference/screens/`, 2560 × 1600, checked in `docs/design/handoff-1/check.md`): F48 `S01-activer-une-zone`, F49 `S01-desactiver`, F50 `S02-variantes-manquantes`, F51 `S02-fusion`, F52 `S03-dossier`, F53 `S03-correction-demandee`, F54 `S03-decision`, F55 `S14-droits`, F56 `S14-interrupteurs`. Each slice turns its rows from "received 1" to "built", adds the rows of its states without a frame as "built from components" (T50), and adds a known-difference row for each difference in section 3.

## 5. The mock's answers

Smoke tests pick the contract's examples through `mb_mock` (`apps/studio/e2e/helpers.ts`). For states the examples don't hold (an empty queue, a support viewer, a needs-information verification, a merge refused, a switch's history at merchant scope), the test front (`apps/studio/e2e/api-front.ts`) answers from web-owned test fixtures, each checked against the contract's schema with TypeBox before it's served, so a fixture can't drift from the contract. The api lane can adopt them into `packages/contracts`' examples whenever it likes.

## 6. States without a final frame, for handoff 2

For the app lane's handoff 2, in its list's form (Studio's desktop frames at 1280 × 800):
- "S01 / Géographie": the localities and their zones, active or not, each zone's branch count, the geography's version, the actions an administrator has; a support operator's view without them.
- "S01 / Activer une localité" and "S01 / Désactiver une localité": F48 and F49 for a whole locality.
- "S01 / Aperçu expiré": a preview that can no longer be applied, keeping the reason, with "Prévisualiser à nouveau".
- "S01 / Modification enregistrée": the change made, its new version and effective time.
- "S01 / Historique": the geography's changes, newest first.
- "S02 / Propositions": the proposals' queue with its status filters and its two empty states.
- "S02 / Accepter": a proposal made into a new variant as written.
- "S02 / Rattacher": a proposal pointed at an existing variant, chosen from its possible duplicates or a catalog search.
- "S02 / Refuser": a refusal with the reason the shop will read.
- "S02 / Décision enregistrée": the decision made, back in the queue.
- "S02 / Fusion impossible": a merge refused while the duplicate has units reserved or pooled.
- "S02 / Fusion faite": the merge made, its stock movements, history kept.
- "S03 / Vérifications": the verification queue with its status filters.
- "S03 / Consulter la pièce": the reason asked before a document opens; "S03 / Pièce ouverte": the link with its expiry; "S03 / Lien expiré".
- "S03 / Refuser": a rejection with its reason.
- "S03 / Décision enregistrée": the decision made, with the status after it.
- "S03 / Dossier modifié": the record changed since it was read.
- "S14 / Aperçu de l'interrupteur": a switch's impact before it changes, at zone and branch scope.
- "S14 / Participations payantes bloquées": turning paid joins on refused outside `dev` (T44).
- "S14 / Historique": the switches' changes, newest first, and how one is undone.
- "S01 / Accès refusé": an admin-only page opened by a support operator.

Questions for the design: how a preview's remaining time and its expiry read; how the switches' scopes nest on one page; the queue rows at 390 points.

## 7. Needs from the other lanes

**api** (sent through the coordinator on 8 December 2026):
1. The routes' order: geography (S01), then catalog (S02), then verification with the documents' read URLs (S03), then switches and staff (S14).
2. **Scope names on switches:** `FeatureSwitch`, `FeatureSwitchPreview` and `FeatureSwitchChange` carry `scope_id` without a name. Studio names locality and zone switches from `listStudioLocalities`, but has no name for a merchant or branch switch. Asked: a `scope_name`, or the `MerchantRef` or `BranchRef`, before slice 4. Default meanwhile: slice 4 waits for it, as the last slice.
3. If the api lane adds a request for information on a catalog proposal (F50), S02 follows; default: none (section 3, slice 2).

**app:**
1. Handoff 2 carries section 6's Studio states.
2. One set of words per status across Espace Pro and Studio: the verification statuses as M02's states name them, and the activities' labels, agreed before slice 3.

## 8. Needs from the founder

- Paste handoff 2 into Claude Design when the app lane sends it (its Studio part is section 6).
- Approve each slice's PR by decision card in the web thread.
- Once a slice's routes are on `dev`: sign in to Studio on `dev` and try the flow, with the steps in the PR.

No new account, secret, service or ADR is expected; if one becomes necessary, it's reserved through the coordinator and asked for in its PR. No product question is open; a silent spec gets an FQ with a default in the slice's PR.

## 9. Risks

1. **The contract moves as the api lane builds.** Studio is typed from the contract's schemas, so a change fails Studio's typecheck when `main` is merged in; each slice merges `main` before its review.
2. **Frames ahead of the contract** (F50's request for information, F53's two fields, F55's edit controls, F56's two environments): the build follows the contract and lists each difference; if the founder prefers a frame, the api lane changes the contract first.
3. **Reading documents:** the URL serves the file as an attachment, so "Consulter la pièce" downloads or opens it in a new tab rather than inside Studio as F52 suggests; Studio's headers stay as they are.
4. **Roles on every page:** the rail needs the overview's `viewer_roles`; the layout reads them once per full page load. If that adds noticeable time on `dev`, the slice measures it and proposes another way in its PR.
5. **Mock before `dev`:** the routes may land after the screens, so the `dev` check (section 3, "Ends when") comes later, before Gate A.
6. **Smoke test time:** each slice adds a spec file and screenshots at four widths (ADR-032); the PR reports `web-smoke`'s duration.
