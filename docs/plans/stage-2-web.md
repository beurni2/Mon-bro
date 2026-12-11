# Stage 2 (web): Studio's catalog, buyer support and moderation; the public storefront

Branch `web/st2-plan`, from `main` at `c6725a9` (PR #84, the founder's catalog and AI specifications). Lane: web. Written on 11 December 2026 by the web thread, once every Stage 1 web slice had merged (the last, PR #79, as `8ccc985`). The stage's index is `docs/plans/stage-2.md`, the api lane's; the api lane's plan is `docs/plans/stage-2-api.md` and the app lane's `docs/plans/stage-2-app.md`, each revised by its lane for PR #84 (`docs/plans/ai-catalog-r1.md` section 9, step 3). Like those plans, this one is a plan only until the founder says to start Stage 2 (`docs/plans/stage-2.md`, section 5, item 2). The app lane writes handoff 3 for all three lanes; this plan uses the names sent to it (section 6).

## 1. Goal

`docs/MILESTONES.md`, Stage 2, web:
- "Studio's buyer support (S04) and request moderation (S05); the public storefront (W03)";
- "S02's catalog editor, photo library with rights, proposals queue with "needs information" and consent, and the mobile card preview (cat §3)".

Stage 2A's web part (S13's AI usage, S14's models, prompts, kill switches and budgets, S02's vocabulary and index status) comes after Gate A; section 8 sketches it, and this plan is revised for it then.

Sources:
- the catalog spec: cat §2 (families, exact variants and generic saleable entries; the lifecycle draft, review, published, archived), §3 (Studio's catalog modules; create and publish; duplicates), §4 (approved photographs, rights, exact or representative, immutable commercial identity), §6 (missing-product submissions, their seven states, consent), §11 (versions, no deletion), §13.1 (authorization), §15 (Studio's screens);
- the AI spec's Studio modules (ai §17), for what Stage 2 leaves to Stage 2A;
- spec §19 (Studio's queues: requests, accounts and support), §20 (reviews), §21 (public pages), §22 (empty states), §32 (access, privacy and recovery);
- ux §01 (Studio's destinations), §19 (queues and casework, the consequential-action review, the two empty states), §21 (public pages), §27 (S02, S04, S05, W03);
- `docs/plans/stage-2-api.md` section 3 (the Studio, support and public operations), and its catalog v2 slices once revised (`docs/plans/ai-catalog-r1.md` section 6.1).

Invariants: T1, T6, T7, T8, T9, T13, T14, T15, T16, T47, T48, T49, T50, T52, T54, T59, T64, T65, T68, T71, T72. Founder questions: FQ44 (what a public review shows), FQ48 (no buyer name for shops), FQ53 to FQ58 (catalog: generic entries, missing products, buyers' suggestions, photographs, bulk import in Stage 8, the pilot's depth), FQ65 (the new states stay in S02).

## 2. Where it starts

- **Studio on `main`** (`apps/studio`), deployed to https://monbro-studio-dev.fly.dev: S01 geography, S03 verification, S02's Stage 1 catalog (the proposals queue, accept, match or reject, variant merges), S14 (switches at every scope, the history, the team's access), each checked on `dev`: S01 by the founder opening Ouagadougou (10 December, 05:08 UTC), S03 and S02 by the founder's walk with a dossier and a proposal from the app ("i did the walk and everything is fine", 10 December, 21:24 UTC). S14's signed-in check is with the founder.
- **The site on `main`** (`apps/site`): the placeholder home, the legal and support pages (FQ28), its own not-found page; no public object page yet. Its smoke tests run against its standalone server (`apps/site/e2e/site.spec.ts`).
- **The contract** holds none of Stage 2's operations. The api lane's contract slice adds them all with the mock's examples (`docs/plans/stage-2-api.md`, slice 2), catalog v2's included, so each web slice is built on the mock first and checked on `dev` once its routes deploy. The operation names below are the api plan's working names; each slice uses the contract's.
- **What PR #84 changes for S02:** Studio now publishes the catalog (T64): families and variants in versions, category schemas, aliases, shop types, approved photographs with their rights (T71), and shops' submissions reviewed with their consent (FQ54). Stage 1's S02 keeps working until the contract replaces its operations; slice 4 replaces Stage 1's "accept as a new variant" with the editor (section 3).

## 3. The slices, in order

Each slice is one branch and one PR from `main`, through the web lane's loop (`CLAUDE.md`, "How you work"): tests first, smoke tests and snapshots on the mock, a fresh review, `ci` and `web` green, the founder's approval by card. "Needs" names the api lane's slice; until its routes are on `dev`, the slice merges labelled "on the mock" and the `dev` check follows (Stage 1's rule, `docs/plans/stage-1-web.md` section 3: reads and previews freely; a write only after claiming `dev` through the coordinator, and only where it can be undone or the api lane seeded a record for it; never paid joins).

| # | Branch | What | Needs | Done when |
|---|---|---|---|---|
| 1 | `web/st2-plan` | This plan; the web families' inventory rows for Stage 2 and handoff 3 (section 6) | | The founder's approval |
| 2 | `web/st2-studio-catalog` | **S02's catalog editor** (cat §2, §3; T64): the catalog's list with search and filters (category, state); a family's editor with its variants; a variant's editor (or a generic saleable entry's, FQ53) with the category schema's attributes and units, aliases, the approved image, its versions; the checks before publishing (probable duplicates by exact attributes, schema errors, a missing approved image); the mobile card preview; publishing a version; archiving, with what it stops and what it keeps (T59, T72). Category schemas (versioned) and shop types (navigation only, never eligibility, T65). Every write admin only (`docs/TECH-DESIGN.md` section 9), with a reason, one Idempotency-Key per body and `If-Match` on a version | api slices 2 (contract) and 2b (identity) | S02's editor states built (section 4); tests: a materially different pack or model offered as a new entry, never an edit; publishing unavailable while a check fails; a stale version read as the conflict with the form kept; a retried publish with its first key; archive's counts from the preview; the mobile preview fed only the public card's fields |
| 3 | `web/st2-studio-photos` | **The photo library** (cat §4; ADR-046; T71): an image uploaded from Studio to the signed upload URL the API issues (T15), the only Supabase call Studio makes; its state while the worker checks it; one image reviewed (square on neutral, at the app's sizes; source and rights basis; identity checked; exact or representative; French alt text), approved or rejected with a reason; a published image revoked, with the entries it showed, the replacement or the placeholder, and agreed snapshots kept (T72). Originals under review read through short-lived URLs only (T14), never cached; public derivatives from the public bucket. Studio's content security policy names the two storage hosts and nothing more | api slices 2 and 2b (the media purpose, the worker's derivatives, the hosts) | The library's states built; tests: an upload retried alone under its first key; nothing shown as approved before the API says so; a revoked image gone from every page on the next read; the CSP lets only the named hosts through (a smoke test reads the header) |
| 4 | `web/st2-studio-submissions` | **Proposals v2** (cat §6; FQ54, FQ55; T64): the queue in seven states, shops' proposals and buyers' suggestions labelled by source (a buyer never named), duplicates grouped with a count and no other shop's details; one proposal with the shop's consent, the branch and condition, its reference photos as private evidence (short-lived URLs, T14), close entries; approve through the editor prefilled from the proposal (slice 2's states), match to an entry, ask for information (the message the shop reads), reject with a reason; the decision with whether the branch's registration was made or the shop was asked to choose again (cat §6.2). Stage 1's accept path ("S02 / Ajout") gives way to the editor; its rows stay in the inventory, marked replaced (T59) | api slice 2c | The proposals' states built; tests: the consent's outcome shown as the API says it, never assumed; a stale proposal read again; asking for information keeps an internal note out of the shop's message; a decision in doubt kept in doubt until its own key answers (`src/command.ts` `unansweredAfter`) |
| 5 | `web/st2-storefront` | **W03, the public storefront** (spec §21; ux §21; T9, T16): `/boutique/<public_id>` in `apps/site`, server-rendered, readable without JavaScript, with Open Graph tags (the share image comes in Stage 5): the branch's verified details, hours ("8 h", "18 h"), address and landmark, its photos as public derivatives (the labelled missing-photo state otherwise), and verified-purchase reviews as FQ44 says (five ratings, an optional short text, "Achat vérifié" with the month, the branch's one response, never a buyer's name); fresh prices and Plans d'offre as empty sections until Stages 3 and 6; restricted or closed (FQ42's words; a suspended branch reads closed and its page stays published); an unknown or unpublished id answers the site's not-found page, with the same status and words as any missing page (T7, T16). No third-party script, a strict CSP, a light first view; rendered per request, so a closure shows on the next load | api slice 7 | W03's states built (390, 320, 1280 and 200 %); tests: only `PublicStorefront`'s fields reach the page (a sentinel planted in the fixture where the schema allows it never appears in the HTML), unknown and unpublished ids answer the same bytes apart from the request id, no review names a buyer, axe clean |
| 6 | `web/st2-studio-support` | **S04, buyer support** (spec §19, §32; T13): accounts found by a number's last digits or a reference, masked, with "no account" apart from an empty queue; the access reason, linked to a case, asked before an account opens (audited by the API); the account still masked, with the actions its role allows; the support cases' queue and one case; a recovery (a lost or recycled number: the old sessions revoked) or a deletion request recorded with its reason and outcome. Moving an account to a new number, restoring payment history and processing a deletion come with spec §32 in Stage 8 (`docs/plans/stage-2-api.md`, section 3). Support and admin; finance's money cases come in Stage 4 | api slice 8 | S04's states built; tests: no unmasked number in any page, payload or label before a reason is recorded; the reason required and kept on a failure; revoking sessions asks for the case and says what changes; a support role sees no admin action |
| 7 | `web/st2-studio-moderation` | **S05, moderation** (spec §19, §20; T8): the reported requests' queue, each with why it's there and since when, its two empty states; one request, with no budget anywhere (T8) and the phone masked; before deciding, the review lists who is affected, the outcome, the effective time and the reason (ux §19); dismissed, or removed from every branch's queue with its open offers suspended and its threads read-only, reservations and receipts kept; the decision recorded with who, when and why. Reported reviews: hidden or kept by an admin with a reason, the shop unable to remove one (spec §20). Support reads; admin decides | api slice 8 | S05's states built; tests: no budget field in any Studio type or fixture (a type test and a sentinel check), the effect's counts from the API, a decision in doubt kept in doubt |
| 8 | `web/st2-frames` | **Stage 2's Studio and W03 states from handoff 3's frames,** for those a slice built from components before the export came back; a slice that starts after the export builds from the frames | The app lane's design PR for handoff 3 | Each state beside its frame at 1280 and 390 points (Studio) or 390, 320 and 1280 (W03), and 200 % text |

Slices 2 to 4 come first, in the api lane's catalog order (identity, then registrations and submissions), because shops register only what Studio publishes and Gate A's CAT-01 to CAT-04 run on that catalog. Slice 5 follows the api lane's search and storefront slice, and slices 6 and 7 its support slice; 6 and 7 don't depend on each other. One web PR is open at a time, as in Stage 1. A slice too large for one review splits into lettered parts.

### What every slice shares

- **Roles from the contract.** Each new operation goes into `apps/studio/src/roles.ts` `OPERATION_ROLES`, checked against the contract's `OPERATIONS` by its unit test. A destination and an action show only for the roles that may call them; hiding isn't the guard (T6). Catalog and image writes are admin only until S14 grants narrower rights (`docs/TECH-DESIGN.md` section 9).
- **What reaches the browser.** Studio's server picks the fields a page shows from each answer, as `parametres/interrupteurs/page.tsx` `pickedMerchant` does, so a field the contract adds later never reaches a page unread (T9). No Studio type, fixture or page carries a buyer's budget (T8); a phone shows by its last two digits (T13); a support case shows a reported message's snapshot, never the thread.
- **Commands** (T54): one Idempotency-Key per body (`src/command.ts` `keyFor`), `If-Match` where the contract versions a record, an attempt with no answer kept in doubt until its own key answers (`unansweredAfter`), previews and countdowns from `server_time` (T1), a reason on every change, kept on a failure.
- **Queues** (ux §19): list, record, evidence, reasoned action, result; filters and the cursor in the address; "Aucun dossier à traiter" apart from "Aucun résultat pour ces filtres"; the last refresh from the answer's `Date` header (T52).
- **Images.** Official images only as public derivatives, labelled exact or representative (T71); on `dev` the labelled placeholder approved as representative and marked synthetic (FQ56). Private images (originals under review, shops' and buyers' reference photos) only through short-lived URLs, never cached by the browser (T14).
- **The overview.** `StudioOverview`'s new queue counts (support cases, request reports, review reports, submissions) become tiles linking to their queues in the slice that builds each queue (T49).
- **The rail** (ux §01): Catalogue keeps S02's new pages; "Demandes et offres" becomes a link with S05 (slice 7); support (S04) sits under Boutiques or its own destination as ux §01's Studio row allows, settled in slice 6 with the frames.

## 4. States snapshotted

At 1280 and 390 points and 200 % text for Studio; 390, 320 and 1280 and 200 % for W03. Each family also gets spec §22's states: loading, first-use empty, filtered empty, the API not answering, refused, missing.
- Slice 2: S02 / Catalogue, Famille, Variante, Vérifications, Aperçu mobile, Publication enregistrée, Archivage, Schémas de catégorie, Types de boutique.
- Slice 3: S02 / Photothèque, Approbation d'une photo, Photo retirée.
- Slice 4: S02 / Variantes manquantes (redrawn), Proposition (redrawn), Informations demandées, Décision enregistrée (redrawn); Rattachement, Déjà décidée as built.
- Slice 5: W03 / Fiche, Restreinte ou fermée, Introuvable, Sections vides.
- Slice 6: S04 / Recherche masquée, Aucun compte trouvé, Motif d'accès, Compte, Récupération ou suppression, Demande traitée.
- Slice 7: S05 / Demandes, Demande, Décision enregistrée, Avis signalés, Avis signalé.
- Not in Stage 2: bulk import's preview and errors (FQ57: Stage 8); S02's vocabulary and index status, S13's usage and searches without results (Stage 2A); S05 / Prix du jour (Stage 3) and S05 / Plans d'achat (Stage 7).

## 5. Tests

Written first, from the specs, in each slice:
- **Unit** (Vitest, `apps/studio/src/*.test.ts`): each step's outcomes for every answer the contract names (success, each error code, no answer), the keys and the doubt, the fields each page picks.
- **Smoke** (Playwright against Prism and the test front, `apps/studio/e2e/`, `apps/site/e2e/`): each state above, what Studio's server sent the API (fields, Idempotency-Key, `If-Match`, the session's token), axe's checks, the snapshots. Fixtures `example=web-<name>` are checked against the contract by `geography.spec.ts`'s contract test, error answers included.
- **Privacy** (each slice that reads private data): a sentinel planted in a fixture field the page must not show never appears in its HTML or its server components' payload; no budget field exists in any Studio type (a type-level test); W03's unknown and unpublished ids answer alike.
- **On `dev`,** once each api slice deploys: the founder's signed-in check, with exact steps in the PR, and the web lane's own reads of public pages (W03 needs no sign-in).

## 6. States without a final frame, for handoff 3

Handoff 3's brief is the app lane's (`docs/design/handoff-3/brief.md`). Part 2, merged with PR #81, holds this lane's S04, S05 and W03 states (items 23 to 35) and Stage 1's Studio states built from components (items 36 to 46); the web lane sent corrections on 10 December (through the coordinator) and, on 11 December, S02's sixteen catalog states (`/mnt/project-files/design/handoff-3/web-s02-stage-2-states.md`) for the app lane's revision for PR #84 (`app/st2-plan-r1`), with items 36, 37 and 39 replaced. Two states this plan adds, for the same revision: "S05 / Avis signalés" (the reported reviews' queue) and "S05 / Avis signalé" (one review, hidden or kept with a reason). Until the export comes back, each slice builds from the component sheet and its family's frames, marked "built from components" (T50). Official photographs show as the labelled placeholder in frames and on `dev` (`docs/DESIGN-HANDOFF.md`; FQ56).

## 7. Needs from the other lanes

- **api, in its contract slice:**
    1. S02 v2: the catalog's list with state and category filters and a cursor; families and variants read and written as versions with `If-Match`; category schemas in versions; shop types with their categories; aliases; the checks before publishing (in their own operation or in publish's refusal); publishing; archiving with a preview of its counts; the public card's projection for the mobile preview, the one the app reads (T9);
    2. images: an upload purpose for Studio's catalog images, the image record (checksum, rights basis and source, uploader, approver and time, exact or representative, French alt text, version), approve, reject and revoke with a reason, the derivatives' URLs, and the two storage hosts for Studio's CSP;
    3. submissions v2: the seven states, the source (shop or buyer), a duplicates count, one submission with its consent and its reference photos through short-lived URLs, and the decisions (approve with an identity, match, ask for information with the shop's message, reject) answering whether the branch's registration was made;
    4. S04 and S05 as `docs/plans/stage-2-api.md` section 3 lists them, with `StudioOverview`'s new counts;
    5. W03: `getPublicStorefront` by `public_id` and `listStorefrontReviews`, unknown and unpublished alike (T7, T16).
- **app:** handoff 3's revision with the states in section 6, and its design PR when the export returns; the mobile card preview (slice 2) shows the fields of the app's catalog result (B05) and Mes produits row, which the web lane checks against the app's components when slice 2 starts.

## 8. Stage 2A, after Gate A (sketch)

From `docs/MILESTONES.md`, Stage 2A, and ai §17, revised into slices when Stage 2A starts: S13's AI usage, cost, cache hits, latency and errors by mode, and searches without results, as aggregates only (T68); S14's model and prompt versions in use, each workflow's kill switch (a feature switch, through S14's existing preview, reason and history) and the budget with its 50, 80 and 100 % alerts (FQ63); S02's vocabulary (approved local terms, synonyms, phrases to clarify) and the index's status (pending, failed and stale jobs, retries). Quality pages (corrections, policy rejects, regression samples) show de-identified records to admin only (T68). No Studio role or setting can bypass a rule (T67). Its states go in a later handoff.

## 9. Needs from the founder

| # | When | What |
|---|---|---|
| 1 | With this PR | This plan |
| 2 | Before any Stage 2 build | The word to start Stage 2 (`docs/plans/stage-2.md`, section 5) |
| 3 | When the app lane's revised brief merges | Handoff 3 pasted into Claude Design, the export attached in the app thread |
| 4 | As each slice reaches `dev` | The signed-in check, with the steps in its PR |
| 5 | Stage 8 | The pilot's photographs with their rights (FQ56) and its seed list (FQ58) |

No new question: FQ53 to FQ58 and FQ65 settle what S02 needs, and FQ44 what W03 shows.

## 10. Risks

| # | Risk | Effect | What this plan does |
|---|---|---|---|
| R1 | Catalog v2's contract is large and new | Churn while S02 is built | Slice 2 starts only once its operations are on `main`; later changes additive, as the api lane promises (its R5) |
| R2 | An upload from the browser (slice 3) | A weak connection, a wrong file, a CSP too wide | The upload retried alone under its key; the worker decides the file, Studio only hints; exactly two hosts added to the CSP, read by a smoke test |
| R3 | The mobile preview drawn in HTML | A preview that differs from the app | Fed only the public card's fields and image derivative; labelled "Aperçu"; checked against the app's components and handoff 3's frame |
| R4 | Studio reading private data (S04, S05, submissions) | Support seeing what a case doesn't need | Masked by default, a reason before more, no budget type at all, a message's snapshot only, sentinel checks in the smoke tests |
| R5 | A public page cached past a closure | A suspended branch shown open | W03 rendered per request with no shared cache; the closed state from the API's answer |
| R6 | The smoke suite's time as Studio grows by about 60 states | `web` slower; contact sheets taller | Sheets already page (PR #53); if `web` passes about 15 minutes, a CI-configuration PR under a freeze shards the Playwright run by file |
| R7 | Stage 1's S02 replaced while in use | Proposals stuck between two flows | Stage 1's flow stays until slice 4, which moves to the contract's v2 decisions; the old rows stay in the inventory (T59) |
