# Gate A: the api lane's part

`main` at `dc655b3`, 17 December 2026. Written by the api lane on the branch `api/st2-gate-a` (plan: `docs/plans/stage-2-gate-a-api.md`). Every Stage 2 api slice has merged, the last two as PR #190 (`9d6cf54`) and PR #184 (`2c6c5d8`).

## In short

- **Nothing private leaks from any Stage 2 route.**
    - The API has 172 routes, all built. 117 of them are Stage 2's, and the privacy test covers each one.
    - That test played 19 710 situations: every route, in each of its states, as each of 27 kinds of caller.
    - It found no wrong answer and no private value out of place, in any answer or log line. That held twice: in `ci` on `main` at `dc655b3`, and in the session on a fresh database.
- **A shop sees a request only when it registered a product that fits.**
    - Ten kinds of shop that don't qualify see no request, offer, conversation or photo of it.
    - Two kinds see exactly the part `docs/TECH-DESIGN.md` section 9 allows them, and nothing more.
- **The acceptance tests pass.** They cover:
    - CAT-01 to CAT-07, CAT-10 and CAT-11's deterministic part;
    - the API's part of ai §18.2's first, second, third and sixth items;
    - A02, A04, A05 and A14.

    The database tests passed 1 137 of 1 137, in `ci` and in the session, and the API's own tests 240 of 240.
- **On `dev`,** at `dc655b3`:
    - the deploy is green, with nothing to migrate;
    - the Supabase probe passed 113 of 113 checks;
    - every Stage 2 route, asked without signing in, refuses or gives only its public answer. None failed with a server error, and nothing was written.
- **Not shown here (section 6):**
    - CAT-01 to CAT-04 played by people on `dev`: those are your checks, with steps in section 5;
    - A01, which completes in Stage 3;
    - A05's seven days on `dev`, which only test clocks show;
    - pushes, which come in Stage 5;
    - the screens' half of ai §18.2's sixth item, which is the app lane's.

## Words used here

- **The privacy matrix:** the test that calls every route as every kind of caller and checks each answer (`tests/src/privacy/matrix.ts`).
    - **A role** is a kind of caller: a guest, the buyer, another buyer, a shop's clerk, a competing shop, Studio's support, and so on.
    - **A state** is a situation the route can be in: a request open, revised or expired, for example.
    - **A cell** is one role in one state, with the answer it must get.
- **A sentinel:** a private value planted in the test's data, such as a budget, a phone number or a pickup code. **The leak scanner** fails the run if a sentinel turns up anywhere it shouldn't.
- **The answers:**
    - 200 or 201: answered;
    - 401 `UNAUTHENTICATED`: sign in first;
    - 403 `FORBIDDEN`: not allowed for your role;
    - 404 `NOT_FOUND`: no such thing, also said for what you may not see, so a guess learns nothing (T7);
    - 409: the wrong moment, such as `STOCK_CONFLICT` (stock not confirmed) or `STATE_CONFLICT` (no longer open to you);
    - 5xx: a server error.

## 1. The privacy matrix and the leak scanner

**How it runs.** The harness (`tests/src/privacy/harness.ts`) plants a world full of sentinels. It then calls each route as each role, in each state, and fails on any of these:
- an answer other than the cell's;
- a field the role's whitelist doesn't allow;
- a sentinel in any answer, header or log line where that role may not read it.

It also checks each refusal against a guessed id. What you can't see must answer exactly like what doesn't exist.

**What it shows for Stage 2.**
- [`logs/matrix-stage-2-routes.txt`](logs/matrix-stage-2-routes.txt) lists every Stage 2 operation by method, path and id, with its states. All 117 have a row, and none shows "NO ROW". It lists 730 states for 27 roles: 19 710 cells.
    - [`scripts/zz-gate-a-listing.ts`](scripts/zz-gate-a-listing.ts) listed it from the contract and the matrix, so a route left out would show.
    - `tests/src/privacy/matrix.test.ts` also fails when the API builds an operation the matrix lacks, or the matrix holds one the API doesn't build.
- [`logs/privacy-world-sentinels.txt`](logs/privacy-world-sentinels.txt) lists the world's 734 sentinels, each with the roles that may read it. The same world serves every row.
    - Examples: a buyer's number (nobody), the private budget, pickup codes, a proposal's photo (its own shop's staff and Studio's admin only).
    - [`scripts/zz-sentinels.test.ts`](scripts/zz-sentinels.test.ts) listed it, on the session's test database.
- [`logs/ci-postgres-dc655b3-db-and-privacy.txt`](logs/ci-postgres-dc655b3-db-and-privacy.txt) holds `ci`'s database and privacy steps on `main` at `dc655b3` ([run 50184092266](https://github.com/beurni2/Mon-bro/actions/runs/50184092266), job "postgres").
    - Each of the three matrix files "finds nothing wrong in any cell, answer or log line": `matrix.test.ts`, `matrix-catalog.test.ts` and `matrix-demand.test.ts`.
    - The scanner's own 23 tests and the harness's 24 tests pass too.
- [`logs/privacy-suite-verbose.txt`](logs/privacy-suite-verbose.txt) holds the same suite in the session, on a fresh database: 5 files, 54 tests passed, in 319 s.
    - It ran at `854b6c6`, which adds only 4 documents to `dc655b3`: the plan and the journal.

## 2. Which shops see a request

From the matrix's cells, whose every answer the harness checks: [`logs/matrix-catalog-roles.txt`](logs/matrix-catalog-roles.txt), listed by [`scripts/zz-gate-a-roles.ts`](scripts/zz-gate-a-roles.ts).

**Refused: 10 kinds of shop** (`docs/TECH-DESIGN.md` section 9):
- one that sells the category but registered no matching product (`seller.category_only`);
- one whose product only waits for Studio's approval (`seller.registration_pending`);
- one whose product is paused, or marked unavailable (`seller.registration_paused`, `seller.unavailable`);
- one whose product doesn't state a required detail, such as Wi-Fi (`seller.attribute_unknown`);
- one registered only in the wrong condition (`seller.wrong_condition`);
- one outside the buyer's zones (`seller.wrong_zone`);
- one registered on an archived or merged catalog version (`seller.version_ineligible`);
- one whose business isn't approved (`seller.merchant_unapproved`);
- one that was told of the request, then stopped qualifying (`seller.eligibility_lost`).

Each gets exactly 40 answers that succeed, the same kinds for all ten:
- its own records: requests made as a buyer, uploads, catalog suggestions, reservations, purchases and support cases;
- the public catalog and storefront reads, and the registration counts;
- its own branch's list of leads, which holds none of the request. `leads.test.ts` proves that: "answers NOT_FOUND exactly as a missing request when one term fails, and lists it nowhere (CAT-01 to CAT-03)".

Everything else is refused. None of them reads the request's lead, an offer, a conversation or a photo, and none can send an offer.

**Allowed in part: 2 kinds,** as `docs/TECH-DESIGN.md` section 9 says.
- A shop whose stock is unknown (`seller.stock_unknown`) gets the same 40, plus 3 more:
    - the open request at its branch (`getLead`);
    - its branch's offers (`listBranchOffers`);
    - its conversation (`listThreadMessages`).

    Sending an offer is refused until it confirms stock: `STOCK_CONFLICT`.
- A shop whose offer stood before the buyer changed the request (`seller.offer_holder_lost_eligibility`) gets the same 40, plus 6 more:
    - its ended leads;
    - the revision its offer answered (`getLead`);
    - that offer (`getBranchOffer`), and its branch's offers;
    - withdrawing the offer (`withdrawOffer`);
    - its conversation, read-only.

    The 4 things that would act on the newer request are refused with `STATE_CONFLICT`: a new offer, a revised offer, a new conversation and a new message.

`seller.plan_participants_ineligible` waits for Stage 7 (buying plans).

## 3. The acceptance tests, by key

Every test below passed twice:
- in the session at `854b6c6`, on a fresh database: 80 files and 1 137 tests passed in 245 s ([`logs/db-suite-verbose.txt`](logs/db-suite-verbose.txt));
- in `ci` on `main` at `dc655b3` (section 1's log).

Tests in `services/api` are in [`logs/services-api-unit-verbose.txt`](logs/services-api-unit-verbose.txt). They passed in `ci` too, 240 of 240 ([`logs/ci-node-dc655b3-unit.txt`](logs/ci-node-dc655b3-unit.txt), the same run, job "node"). The audit rows that cite them are in `docs/journal/api.md`, section 2.

**CAT-01: a shop selling electronics alone sees no television request**
- `authz/eligibility.test.ts`: "refuses an electronics shop with no television registered, though it sells the category (CAT-01)".
- `requests/leads.test.ts`: "answers NOT_FOUND exactly as a missing request when one term fails, and lists it nowhere (CAT-01 to CAT-03)".

**CAT-02: a 43″ Wi-Fi registration opens requests in its branch's zone only**
- `authz/eligibility.test.ts`:
    - "admits a Hisense 43″ with Wi-Fi registered new in Gounghin, its stock unknown";
    - "refuses the exact television in another zone, unless the buyer adds that zone";
    - "lists every eligible branch in the demand's zones, in code-point order, and no other".
- `requests/leads.test.ts`: "shows the branch's clerk, manager and owner what the predicate admits: no budget, buyer or other zone".

**CAT-03: a 32″, an unknown Wi-Fi or a used-only registration gets nothing, by direct id or after being told**
- `authz/eligibility.test.ts`:
    - "refuses a 32″ television only, and a television registered used only";
    - "refuses a TCL 43″ whose Wi-Fi isn't stated, until a version states it";
    - "accepts a used registration for a buyer who takes either condition or used, never for new".
- `requests/leads.test.ts`:
    - "answers NOT_FOUND exactly as a missing request when one term fails, and lists it nowhere (CAT-01 to CAT-03)";
    - "drops a request once it closes, expires, is reserved or removed, and once the branch loses it (T1, T65)". A branch that listed the request, then paused its product, gets NOT_FOUND by the request's id.
- The matrix's `seller.attribute_unknown` and `seller.wrong_condition`, and `seller.eligibility_lost`. The world records that last shop as told of the request (an `intent_dispatch` row, `tests/src/privacy/world.ts`), and it still gets nothing (section 2).

**CAT-04: a pending submission grants nothing; approved as described, with consent, it registers once**
- `authz/eligibility.test.ts`: "refuses seller.registration_pending, its television proposed with consent and every attribute, until Studio matches it as described (CAT-04)".
- `catalog/submissions.test.ts`:
    - "grants nothing while it waits: no registration at the branch, consent or not (T65)";
    - "registers the variant at the branch in the proposal's condition, once, a retry included".
- `requests/leads.test.ts`: "tells a branch Studio's decision registers through its consent, and one a merge moves onto the requested variant (cat §6.2; ADR-053)".
- No public photo: a proposal's photo is private evidence.
    - The matrix's sentinel "the proposal to read's photo's id" may reach only its shop's staff and Studio's admin, never a guest or the public catalog.
    - `db/catalog-proposals.test.ts`: "join it only while it waits for Studio".
    - A catalog card's image comes only from Studio's approved photo library.

**CAT-05, and ai §18.2's third item: one entry and image, independent registrations**
- `catalog/branch-products.test.ts`: "registers one variant at two shops' branches as two registrations of one entry, one image (CAT-05)".
- `authz/eligibility.test.ts`: "lists every eligible branch in the demand's zones, in code-point order, and no other". Two branches hold the same Hisense, and only the one that qualifies is admitted.
- Reindexing waits for Stage 2A: Stage 2 has no embeddings.

**CAT-06: a pause, an unavailability or a removal touches no catalog version, and stops new demand**
Stage 2 has no stored prices: a registration's state is the change it can make.
- `catalog/branch-products.test.ts`: "changes no catalog version when a registration is paused, unavailable or removed (CAT-06)".
- `authz/eligibility.test.ts`:
    - "stops a paused registration granting, and grants again once it's resumed";
    - "stops a registration marked unavailable granting; available or unknown again grants".

**CAT-07: a brand or pack change is a new identity**
- `services/api` `catalog-entry-rules.test.ts`:
    - "may not change the brand, the model, the grade, whether it's generic or the pack";
    - "reads a pack by its count and its size in base units, whatever the unit or the container's name".
- `catalog/entries.test.ts`: "refuses a material change once published, naming the field: it's a new entry (CAT-07)".

**CAT-10: no duplicate active record from a retry, a stale version or an archived entry**
- `catalog/publish.test.ts`:
    - "answers a replay as first sent, and the same key with another body IDEMPOTENCY_MISMATCH";
    - "refuses a stale or missing If-Match, no draft, an archived entry and a wrong draft number";
    - "publishes one draft once when it's sent twice at once with two keys".
- `catalog/branch-products.test.ts`: "answers a retry with the same key as first sent and writes nothing again (CAT-10)".
- Stale vectors come with Stage 2A's embeddings.

**CAT-11, and ai §18.2's sixth item: agreed terms survive catalog changes, and cards stay factual**
- `requests/offers.test.ts`:
    - "keeps what each version agreed when the catalog changes after: a new version, a merge, an archive (CAT-11; T72)";
    - "shows each offer within the budget, the same fields in the same order, and one above it as a missing one; the branch reads both alike (T8, T73)".
- `db/reservations.test.ts`: "keeps its terms, moves one version at a time, ends once, and is kept". A reservation keeps the terms it was made on.
- The buyer's offer card (`BuyerOffer`) has no field for a badge, a summary or a preferred shop, and the scanner refuses any field outside its whitelist.
- Showing no "Ce qu'il faut savoir" on screen is the app lane's part.
- Paid commitments come with Stage 6.

**ai §18.2's first item, Trouve-moi ça's part: a request's results are its private offers alone**
- `listIntentMatches` answers the request's own offers and nothing else (T66), and only to its buyer. Its tests are in `requests/offers.test.ts`, under "the buyer's offers", and in the matrix's `listIntentMatches` row.
- The other features' parts come in Stages 3, 6 and 7.

**ai §18.2's second item: category-only, wrong zone, pending product, missing Wi-Fi and wrong condition, all denied by direct id and by notification**
- CAT-01, CAT-03 and CAT-04 above, and the 10 refused kinds of shop in section 2.
- In Stage 2, a shop is "notified" by the request's dispatch to its branch.
    - Those five never get the dispatch at all: "lists every eligible branch … and no other".
    - A shop that got it and then stopped qualifying gets NOT_FOUND: "drops a request … once the branch loses it", and the matrix's `seller.eligibility_lost`.

**A02: adding a zone reaches only the newly eligible branches**
- `requests/requests.test.ts`:
    - "adds zones only, telling the branches newly admitted there; a zone reached adds nothing; closed or past 50 refused";
    - "makes a material edit a new revision with intent.revised, telling only a branch newly admitted (T26)";
    - "snapshots Mes zones as they are, open ones only, and keeps them when Mes zones change (T17)".

**A04: a revision makes an old offer stale; earlier reservations keep their terms**
- `requests/offers.test.ts`:
    - "asks to reconfirm after an edit the shop still meets, and withdraws or ends one it doesn't, keeping the shop's ended lead (T26, T65; FQ69)";
    - "refuses terms its revision doesn't take: … an older revision OFFER_STALE (T26, T32)";
    - "an offer waiting on the buyer's edit answers OFFER_STALE; an edit waiting on an offer names it to reconfirm".
- `counter/reservations.test.ts`:
    - "refuses a request revised since (OFFER_STALE), an offer past its validity (OFFER_STALE) and a short line (STOCK_CONFLICT)";
    - "a revision of the offer that goes first makes the version reviewed stale; one that comes after finds the request reserved".
- `db/reservations.test.ts`: "keeps its terms, moves one version at a time, ends once, and is kept".

**A05: an expired request's reservation is released once, and only a renewal resumes the request (test clocks)**
- `requests/requests.test.ts`:
    - "publishes for seven days by the server's clock, with a fresh reference, its budget for its buyer alone";
    - "renews an expired request for seven days from the server's clock, telling only a branch admitted since (T46)".
- `requests/leads.test.ts`: "drops a request once it closes, expires, …". The test clock moves 7 days less 1 millisecond, and the request is still there. One millisecond later, it's gone.
- `counter/reservations.test.ts`:
    - "is released by the worker's job at its deadline, once; early, the job waits";
    - "the lapse job due at the deadline and another buyer's reservation on the line release once, whichever takes it first (A05, A08)";
    - "leaves a request past its expiry expired once cancelled (spec §4): only renewIntent resumes it".

**A14: a suspended branch, and a zone turned off**
- No new activity:
    - `requests/offers.test.ts`: "withdraws with the shop's pause or unavailability, ends with a close, and is suspended with Studio's removal (cat §5.3; FQ74)";
    - `counter/reservations.test.ts`: "refuses an offer whose registration is paused, or whose branch no longer answers requests since: its switch off, its zone closed, its merchant no longer approved (A14; FQ46): STATE_CONFLICT";
    - `requests/requests.test.ts`: "reads the zones once the geography's lock is free: one closed while it waited is refused (T24)" and "reads the switches once their lock is free: requests switched off in its only zone meanwhile, no branch admitted (T24)".
- Existing transactions and access kept:
    - `studio/switches.test.ts`: "reads closed once every feature is off at it or at its merchant, still published, and its staff keep their access";
    - `requests/moderation.test.ts`: "keeps a removed request's reservations: …" (spec §19).
- A way back for the buyers affected:
    - `geography/studio.test.ts`: "archives the zone as previewed: the version raised, the history, the audit trail and the outbox written together, and the buyers offered a replacement (A14)";
    - `identity/me.test.ts`: "answers a zone Studio archived, or one whose locality closed, apart from Mes zones, and no longer complete without an open one (spec §2, A14)";
    - `geography/zones.test.ts`: "drops the zones Studio archived since, and Mes zones then hold only what was saved (A14)".

## 4. On `dev`

- **Deploy** of `main` at `dc655b3`: [`deploy-dev` run 50184092210](https://github.com/beurni2/Mon-bro/actions/runs/50184092210). All six jobs are green, and it finished at 23:57:15 UTC.
    - [`logs/deploy-dev-dc655b3-migrate.txt`](logs/deploy-dev-dc655b3-migrate.txt): "nothing to apply". Migration 0035 went on with PR #190.
    - [`logs/deploy-dev-dc655b3-probe.txt`](logs/deploy-dev-dc655b3-probe.txt): "all 113 checks passed". They include:
        - Supabase's data API, GraphQL and Auth closed;
        - no public bucket but `monbro-public`;
        - signed links that stop working at their expiry.
- **Every Stage 2 route asked without signing in,** from 23:57:52 to 23:59:07 UTC on 17 December. That was after this deploy and before the next one (`6274c13`'s, from 23:59:52).
    - Results: [`logs/dev-sweep-no-session.tsv`](logs/dev-sweep-no-session.tsv). Scripts: [`scripts/dev-sweep-plan.ts`](scripts/dev-sweep-plan.ts) and [`scripts/dev-sweep-run.sh`](scripts/dev-sweep-run.sh).
    - Each of the 117 operations was asked once, at `https://monbro-api-dev.fly.dev`, with no `Authorization` header: 54 reads, and 63 writes (59 POST, 2 PUT, 2 PATCH) with an empty body.
    - The answers:
        - 60 buyer and shop routes: 401 `UNAUTHENTICATED`;
        - 50 Studio routes: 401 `UNAUTHENTICATED`;
        - 5 public reads: 200. They were `listShopTypes`, `searchCatalog`, `listCatalogBrands`, `getCatalogEntry` of a seeded variant and `getCategorySchema` of a seeded category;
        - 2 public storefront reads: 404 `NOT_FOUND`. The sweep doesn't know a published storefront's public id, so it asked with a guessed one, and got the same answer as for anything missing (T7);
        - no 5xx.
    - Nothing was written to the database. A route that needs a session refuses before it looks anything up. The harness holds every route to that ("lets a route answer UNAUTHENTICATED before any lookup, the same for every id, and catches one that doesn't", in section 1's logs).

## 5. Your checks on `dev`: CAT-01 to CAT-04

These use one shop and one buyer: the two test numbers from the app lane's offer steps (`offers-on-dev.md`, in the project's files under `app/dev-tries/`). Use `main`'s Expo Go preview, from the app lane's latest steps.

**Before you start**, as for those steps:
- In Studio, « Trouve-moi ça » is « Activé » for Ouagadougou, and your shop is approved.
- In Mes produits, your branch has the « Hisense 43 pouces Wi-Fi » registered « Neuf ».
- The buyer's Mes zones includes your branch's zone.

**CAT-02: a shop with a fitting product sees the request**
1. As the buyer, search « Téléviseur 43 pouces » and choose that product (not a brand's model). For « Wi-Fi », answer « Oui » and mark it « Obligatoire ». « État »: « Neuf ». Choose your branch's zone, and publish. Note the request's reference.
2. As the shop: Espace Pro, then « Demandes ». The request is there, with your Hisense as its match. It shows no budget and no buyer's name.

**CAT-03 and CAT-01: without a fitting product, nothing**
3. As the shop, in Mes produits: « Ajouter des produits ». Add the « TCL 43 pouces » (its Wi-Fi isn't stated) and the « Lumivo 32 pouces », both « Neuf ». Press « Enregistrer mes produits ».
4. Still in Mes produits, pause the Hisense (« Mettre en pause »).
5. Open « Demandes »: the request is gone. Your shop sells televisions, but neither the TCL (Wi-Fi unknown) nor the Lumivo (32″) fits. That is CAT-03's two cases. It is also the closest one shop gets to CAT-01, a shop that sells televisions with nothing registered that fits.
6. Press « Reprendre » on the Hisense: the request is back in « Demandes ».
7. As the buyer, start a second request the same way as step 1, but with « État » « D’occasion ». Your Hisense is registered « Neuf », so your shop never sees it. When you publish, one of two things happens:
    - It's refused with « Aucun produit correspondant n’a encore été trouvé dans tes zones. »: no shop in your zones has a fitting used television.
    - Or it publishes, if a sample shop on `dev` has one. Your shop's « Demandes » still doesn't show it.

**CAT-04: a proposed product grants nothing until Studio approves it**
8. As the shop, pause the Hisense again. The first request leaves « Demandes ».
9. In Mes produits: « Ajouter des produits », then « Je ne trouve pas mon produit », then « Proposer un produit ». Describe a 43″ television with Wi-Fi, « Neuf », as if it were missing. For example, write the Kivora's details: brand Kivora, model KV-43W. Tick « Enregistrer dans cette boutique si le produit est approuvé tel que décrit », and press « Enregistrer la proposition ».
10. The proposal isn't in Mes produits as registered, and the first request doesn't come back to « Demandes ».
11. **Optional, and final on `dev`:** in Studio, open the proposal in « Propositions et suggestions ». Choose « Rattacher à une entrée » with « Kivora 43 pouces Wi-Fi », and answer « Oui » to « Tel que décrit ». Studio shows « Inscription créée à la boutique ». In « Demandes », the first request is back, matched by the Kivora: registered once, from your consent.

Afterwards, you can pause the TCL, the Lumivo and the Kivora, and press « Reprendre » on the Hisense. Tell me, with the step number, anything that looked wrong or read oddly. Nothing here reaches a real person.

## 6. What this part doesn't show

- **CAT-01 to CAT-04 played by people on `dev`:** those are your checks, in section 5. The tests above prove the rules on a database. Your checks prove them through the app, with one shop where the tests use many.
- **A01** completes in Stage 3, with the reservable retail quote (`docs/plans/stage-2.md` section 4). Stage 2 covers its API part: an account at reserving, and the branch and stock checked again.
- **A05's seven days** are shown by test clocks only. `dev`'s clock moves only with your yes.
- **Notifications:** pushes come in Stage 5. In Stage 2, a branch is told by the request's dispatch, which the tests above cover.
- **ai §18.2:**
    - Its fourth, fifth and seventh items come with Stage 2A and later stages, and so does reindexing.
    - The screens' half of the sixth item is the app lane's.
- **`seller.plan_participants_ineligible`** comes in Stage 7.

## Files

- `logs/`:
    - `matrix-stage-2-routes.txt`
    - `matrix-catalog-roles.txt`
    - `privacy-world-sentinels.txt`
    - `ci-postgres-dc655b3-db-and-privacy.txt`
    - `ci-node-dc655b3-unit.txt`
    - `privacy-suite-verbose.txt`
    - `db-suite-verbose.txt`
    - `services-api-unit-verbose.txt`
    - `deploy-dev-dc655b3-migrate.txt`
    - `deploy-dev-dc655b3-probe.txt`
    - `dev-sweep-no-session.tsv`
- `scripts/`: the throwaway scripts that made those lists, never committed to `main`.
    - `zz-gate-a-listing.ts`, `zz-gate-a-roles.ts` and `zz-sentinels.test.ts` run from `tests/src/privacy/`. The last one runs with the privacy suite's settings, on a test database.
    - The sweep's two scripts run from anywhere.
