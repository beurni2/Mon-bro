# Gate A: the api lane's part

`main` at `dc655b3`, 17 December 2026. Written by the api lane on the branch `api/st2-gate-a` (plan: `docs/plans/stage-2-gate-a-api.md`). Every Stage 2 api slice has merged, the last two as PR #190 (`9d6cf54`) and PR #184 (`2c6c5d8`).

## In short

- **Every Stage 2 route is in the privacy matrix, and nothing leaks.**
    - The contract has 172 operations, all built and none planned. 117 of them are Stage 2's, and each has its row in the matrix.
    - Those rows hold 19 710 cells: each state, for each of the 27 roles.
    - The harness and the leak scanner found nothing wrong in any cell, answer or log line. That held in `ci` on `main` at `dc655b3` (run 50184092266: privacy 54 of 54 tests) and in the session, on a fresh database (54 of 54).
- **The catalog roles answer as `docs/TECH-DESIGN.md` section 9 says.**
    - The 10 denied roles get no lead, offer, thread or attachment of the request.
    - The two roles allowed in part get exactly their part, and nothing more.
- **The acceptance tests pass.** They cover:
    - CAT-01 to CAT-07, CAT-10 and CAT-11's deterministic part;
    - ai §18.2's first, second, third and sixth items, the API's part of each;
    - A02, A04, A05 and A14.

    The database suite passed 1 137 of 1 137 tests, in `ci` and in the session. The API's unit tests passed 240 of 240.
- **On `dev`, at `dc655b3`:**
    - `deploy-dev` run 50184092210 is green: nothing to migrate, and the Supabase probe passed 113 of 113 checks.
    - All 117 Stage 2 routes were asked without a session. 110 answer 401 `UNAUTHENTICATED`. The 5 public reads answer 200. The 2 public storefront reads of a guessed id answer 404 `NOT_FOUND`. None answers a 5xx, and nothing was written.
- **What this part doesn't show (section 6):**
    - CAT-01 to CAT-04 played by people on `dev`: those are your checks, with steps in section 5;
    - A01, which completes in Stage 3;
    - A05's seven days on `dev`, which only fake clocks show;
    - pushes, which come in Stage 5;
    - the screens' half of ai §18.2's sixth item, which is the app lane's.

## 1. The privacy matrix and the leak scanner

**What runs.** `tests/src/privacy/matrix.ts` holds one row per contract operation. Each row lists its states, and each state gives every role's expected answer. The harness (`tests/src/privacy/harness.ts`) builds a world with planted sentinels: budgets, phones, codes, notes and ids. It then calls each route as each role, in each state, and fails on:
- any answer other than the cell's;
- a field outside the role's whitelist;
- a planted sentinel in any answer or log line.

It also checks each refusal against a guessed id, so that what you can't see answers exactly like what doesn't exist (T7).

**What it proves for Stage 2.**
- [`logs/matrix-stage-2-routes.txt`](logs/matrix-stage-2-routes.txt): every Stage 2 operation by method, path and id, with its states. 117 of 117 have a row, and none shows "NO ROW".
    - It's listed from the contract and the matrix by [`scripts/zz-gate-a-listing.ts`](scripts/zz-gate-a-listing.ts), so a route left out of the matrix would show.
    - `tests/src/privacy/matrix.test.ts` also fails when the API builds an operation the matrix lacks, or the matrix holds one the API doesn't build.
- [`logs/ci-postgres-dc655b3-db-and-privacy.txt`](logs/ci-postgres-dc655b3-db-and-privacy.txt): `ci`'s database and privacy steps on `main` at `dc655b3` (run 50184092266, job "postgres"). Each of the three matrix files "finds nothing wrong in any cell, answer or log line":
    - `matrix.test.ts`, from getHealth to getStudioCatalogSuggestion;
    - `matrix-catalog.test.ts`, from searchVariants to revokeCatalogImage;
    - `matrix-demand.test.ts`, from previewIntent to removeStudioIntent.

    The scanner's own 23 tests and the harness's 24 tests pass too.
- [`logs/privacy-suite-verbose.txt`](logs/privacy-suite-verbose.txt): the same suite in the session, on a fresh database: 5 files, 54 tests passed, in 319 s.

## 2. The catalog roles

From the matrix's cells, which the harness holds every answer to ([`logs/matrix-catalog-roles.txt`](logs/matrix-catalog-roles.txt), listed by [`scripts/zz-gate-a-roles.ts`](scripts/zz-gate-a-roles.ts)).

**Denied: 10 roles.** These are:
- `seller.category_only`, `seller.registration_pending`, `seller.registration_paused`, `seller.unavailable`;
- `seller.attribute_unknown`, `seller.wrong_condition`, `seller.wrong_zone`, `seller.version_ineligible`;
- `seller.merchant_unapproved` and `seller.eligibility_lost`.

Each gets exactly 40 answers that succeed, the same 40 for all ten:
- their own records: requests made as a buyer, uploads, catalog suggestions, reservations, purchases and support cases;
- the public catalog and storefront reads, and the registration counts;
- their own branch's list of leads, which holds none of the request. `leads.test.ts` proves that: "answers NOT_FOUND exactly as a missing request when one term fails, and lists it nowhere (CAT-01 to CAT-03)".

Everything else is refused. None of them reads the request's lead, an offer, a thread or an attachment, and none can send an offer.

**Allowed in part: 2 roles,** as `docs/TECH-DESIGN.md` section 9 says.
- `seller.stock_unknown` gets the same 40, plus three more:
    - `getLead`, the open request at its branch;
    - `listBranchOffers`;
    - `listThreadMessages`.

    It is refused at the offer: `STOCK_CONFLICT`.
- `seller.offer_holder_lost_eligibility` gets the same 40, plus:
    - its ended leads, and `getLead` of the revision its offer answered (ended, FQ69);
    - `getBranchOffer` of that offer, ended, and `withdrawOffer`;
    - its thread, read-only.

    Anything later is refused with `STATE_CONFLICT`, 4 times.

`seller.plan_participants_ineligible` waits for Stage 7 (buying plans).

## 3. The acceptance tests, by key

Each test below passed in [`logs/db-suite-verbose.txt`](logs/db-suite-verbose.txt): the database suite in the session at `854b6c6`, on a fresh database, with 80 files and 1 137 tests passed in 245 s. Each also passed in `ci` on `main` at `dc655b3` (the same log as section 1). Tests in `services/api` are in [`logs/services-api-unit-verbose.txt`](logs/services-api-unit-verbose.txt). The audit rows that cite them are in `docs/journal/api.md`, section 2.

**CAT-01: a shop selling electronics alone sees no television request**
- `authz/eligibility.test.ts`: "refuses an electronics shop with no television registered, though it sells the category (CAT-01)".
- `requests/leads.test.ts`: "answers NOT_FOUND exactly as a missing request when one term fails, and lists it nowhere (CAT-01 to CAT-03)".

**CAT-02: a 43″ Wi-Fi registration opens requests in its branch's zone only**
- `authz/eligibility.test.ts`:
    - "admits a Hisense 43″ with Wi-Fi registered new in Gounghin, its stock unknown";
    - "refuses the exact television in another zone, unless the buyer adds that zone";
    - "lists every eligible branch in the demand's zones, in code-point order, and no other".
- `requests/leads.test.ts`: "shows the branch's clerk, manager and owner what the predicate admits: no budget, buyer or other zone".

**CAT-03: a 32″, an unknown Wi-Fi or a used-only registration gets nothing, by direct id or an old notification's id**
- `authz/eligibility.test.ts`:
    - "refuses a 32″ television only, and a television registered used only";
    - "refuses a TCL 43″ whose Wi-Fi isn't stated, until a version states it";
    - "accepts a used registration for a buyer who takes either condition or used, never for new".
- `requests/leads.test.ts`:
    - "answers NOT_FOUND exactly as a missing request when one term fails, and lists it nowhere (CAT-01 to CAT-03)";
    - "drops a request once it closes, expires, is reserved or removed, and once the branch loses it (T1, T65)". A branch that was told of the request, then paused, gets NOT_FOUND by its id.
- The matrix's `seller.attribute_unknown` and `seller.wrong_condition` (section 2).

**CAT-04: a pending submission grants nothing**
- `authz/eligibility.test.ts`: "refuses seller.registration_pending, its television proposed with consent and every attribute, until Studio matches it as described (CAT-04)".
- `catalog/submissions.test.ts`: "grants nothing while it waits: no registration at the branch, consent or not (T65)".
- `requests/leads.test.ts`: "tells a branch Studio's decision registers through its consent, and one a merge moves onto the requested variant (cat §6.2; ADR-053)".

**CAT-05, and ai §18.2's third item: one entry and image, independent registrations**
- `catalog/branch-products.test.ts`: "registers one variant at two shops' branches as two registrations of one entry, one image (CAT-05)".
- Each registration's eligibility stands alone. `authz/eligibility.test.ts`'s "the branch's side, each term turned off one at a time" tests that.
- Reindexing waits for Stage 2A: Stage 2 has no embeddings.

**CAT-06: a price or stock change touches no catalog version**
- "changes no catalog version when a registration is paused, unavailable or removed (CAT-06)".
- "stops a paused registration granting, and grants again once it's resumed".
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

**CAT-11, and ai §18.2's sixth item: agreed terms survive catalog changes, and cards stay factual**
- `requests/offers.test.ts`:
    - "keeps what each version agreed when the catalog changes after: a new version, a merge, an archive (CAT-11; T72)";
    - "shows each offer within the budget, the same fields in the same order, and one above it as a missing one; the branch reads both alike (T8, T73)".
- The buyer's offer card (`BuyerOffer`) has no field for a badge, a summary or a preferred shop, and the scanner refuses any field outside its whitelist.
- Showing no "Ce qu'il faut savoir" on screen is the app lane's part.
- Paid commitments come with Stage 6.

**ai §18.2's first item, Trouve-moi ça's part: a request's results are its private offers alone**
- `listIntentMatches` answers the request's own offers and nothing else (T66), for its buyer alone. Its tests are in `requests/offers.test.ts`, "the buyer's offers", and in the matrix's `listIntentMatches` row.
- The other features' parts come in Stages 3, 6 and 7.

**ai §18.2's second item: category-only, wrong zone, pending product, missing Wi-Fi and wrong condition, all denied by direct id and by notification**
- CAT-01, CAT-03 and CAT-04 above.
- The 10 denied roles in section 2.
- In Stage 2, a notification is the request's dispatch to a branch. A branch told of a request and then no longer admitted gets NOT_FOUND by its id ("drops a request … once the branch loses it").

**A02: adding a zone reaches only the newly eligible branches**
- `requests/requests.test.ts`:
    - "adds zones only, telling the branches newly admitted there; a zone reached adds nothing; closed or past 50 refused";
    - "makes a material edit a new revision with intent.revised, telling only a branch newly admitted (T26)";
    - "snapshots Mes zones as they are, open ones only, and keeps them when Mes zones change (T17)".

**A04: a revision suspends an old offer**
- `requests/offers.test.ts`:
    - "asks to reconfirm after an edit the shop still meets, and withdraws or ends one it doesn't, keeping the shop's ended lead (T26, T65; FQ69)";
    - "refuses terms its revision doesn't take: … an older revision OFFER_STALE (T26, T32)";
    - "an offer waiting on the buyer's edit answers OFFER_STALE; an edit waiting on an offer names it to reconfirm".
- `counter/reservations.test.ts`:
    - "refuses a request revised since (OFFER_STALE), an offer past its validity (OFFER_STALE) and a short line (STOCK_CONFLICT)";
    - "a revision of the offer that goes first makes the version reviewed stale; one that comes after finds the request reserved".

**A05: an expired request's reservation is released, and the request is renewed (fake clocks)**
- `requests/requests.test.ts`:
    - "publishes for seven days by the server's clock, with a fresh reference, its budget for its buyer alone";
    - "renews an expired request for seven days from the server's clock, telling only a branch admitted since (T46)".
- `requests/leads.test.ts`: "drops a request once it closes, expires, …". It expires at the exact microsecond, 7 days on, by the test clock.
- `counter/reservations.test.ts`:
    - "is released by the worker's job at its deadline, once; early, the job waits";
    - "the lapse job due at the deadline and another buyer's reservation on the line release once, whichever takes it first (A05, A08)";
    - "leaves a request past its expiry expired once cancelled (spec §4): only renewIntent resumes it".

**A14: a suspended branch, and a zone turned off**
- `requests/offers.test.ts`: "withdraws with the shop's pause or unavailability, ends with a close, and is suspended with Studio's removal (cat §5.3; FQ74)".
- `counter/reservations.test.ts`: "refuses an offer whose registration is paused, or whose branch no longer answers requests since: its switch off, its zone closed, its merchant no longer approved (A14; FQ46): STATE_CONFLICT".
- `requests/requests.test.ts`:
    - "reads the zones once the geography's lock is free: one closed while it waited is refused (T24)";
    - "reads the switches once their lock is free: requests switched off in its only zone meanwhile, no branch admitted (T24)".
- `studio/switches.test.ts`: "reads closed once every feature is off at it or at its merchant, still published, and its staff keep their access".
- `requests/moderation.test.ts`: "keeps a removed request's reservations: …". Existing transactions keep going (spec §19).

## 4. On `dev`

- **Deploy** of `main` at `dc655b3`: `deploy-dev` run 50184092210, all six jobs green.
    - [`logs/deploy-dev-dc655b3-migrate.txt`](logs/deploy-dev-dc655b3-migrate.txt): "nothing to apply". Migration 0035 went on with PR #190.
    - [`logs/deploy-dev-dc655b3-probe.txt`](logs/deploy-dev-dc655b3-probe.txt): "all 113 checks passed". They include:
        - Supabase's data API, GraphQL and Auth closed;
        - no public bucket but `monbro-public`;
        - signed URLs that stop at their expiry.
- **Sweep without a session,** from 23:57:52 to 23:59:07 UTC on 17 December. Results are in [`logs/dev-sweep-no-session.tsv`](logs/dev-sweep-no-session.tsv), from [`scripts/dev-sweep-plan.ts`](scripts/dev-sweep-plan.ts) and [`scripts/dev-sweep-run.sh`](scripts/dev-sweep-run.sh). Each of the 117 Stage 2 operations was asked once, at `https://monbro-api-dev.fly.dev`, with no `Authorization` header:
    - 60 buyer and shop routes: 401 `UNAUTHENTICATED`;
    - 50 Studio routes: 401 `UNAUTHENTICATED`;
    - 5 public reads: 200. They were `listShopTypes`, `searchCatalog`, `listCatalogBrands`, `getCatalogEntry` of a seeded variant and `getCategorySchema` of a seeded category;
    - 2 public storefront reads of a guessed id: 404 `NOT_FOUND`;
    - none answered 5xx. A write without a session is refused before anything, so nothing was written.

## 5. Your checks on `dev`: CAT-01 to CAT-04

You need the two test numbers from the app lane's offer steps (`offers-on-dev.md`): your shop's number and a buyer number. Use `main`'s Expo Go preview, from the app lane's latest steps.

**Before you start** (as for those steps):
- In Studio, « Trouve-moi ça » is « Activé » for Ouagadougou, and your shop is approved.
- In Mes produits, your branch has the Hisense 43 pouces Wi-Fi registered, « Neuf ».

**CAT-02: your registered branch sees the request, and nothing it shouldn't**
1. As the buyer, publish a request for the Hisense 43″, « État » « Neuf », in your branch's zone. Note its reference.
2. As the shop: Espace Pro, then « Demandes ». The request is there, with your Hisense as its match. It shows no budget and no buyer's name.

**CAT-01 and CAT-03: without the exact registration, nothing**
3. As the shop, in Mes produits, pause the Hisense (« Mettre en pause »). In « Demandes », the request is gone. Opening it again, from a page you kept, says it's no longer available.
4. Press « Reprendre » on the Hisense. The request is back.
5. As the buyer, publish a second request for the same Hisense with « État » « D'occasion ». As the shop, which registered it « Neuf »: it never shows in « Demandes ».

**CAT-04: a proposed product grants nothing until Studio decides**
6. As the shop, in Mes produits: « Ajouter des produits », then « Je ne trouve pas mon produit », then « Proposer un produit ». Describe a product the catalog doesn't have. Tick « Enregistrer dans cette boutique si le produit est approuvé tel que décrit », then press « Enregistrer la proposition ».
7. It isn't in Mes produits as registered, and no request for it reaches « Demandes ». In Studio, it waits among the catalog's proposals.
8. Optional, and final on `dev`: approve it in Studio as described. It then registers once at your branch.

Tell me, with the step number, anything that looked wrong or read oddly. Nothing here reaches a real person.

## 6. What this part doesn't show

- **CAT-01 to CAT-04 played by people on `dev`:** those are your checks, in section 5. The tests above prove the rules on a database; your checks prove them through the app.
- **A01** completes in Stage 3, with the reservable retail quote (`docs/plans/stage-2.md` section 4). Stage 2 covers its API part: an account at reserving, and the branch and stock checked again.
- **A05's seven days** are shown by fake clocks only. `dev`'s clock moves only with your yes.
- **Notifications:** pushes come in Stage 5. In Stage 2, a branch is told by the request's dispatch, which the tests above cover.
- **ai §18.2:** its fourth, fifth and seventh items, and reindexing, come with Stage 2A and later stages. The screens' half of the sixth item is the app lane's.
- **`seller.plan_participants_ineligible`** comes in Stage 7.

## Files

- `logs/`:
    - `matrix-stage-2-routes.txt`
    - `matrix-catalog-roles.txt`
    - `ci-postgres-dc655b3-db-and-privacy.txt`
    - `privacy-suite-verbose.txt`
    - `db-suite-verbose.txt`
    - `services-api-unit-verbose.txt`
    - `deploy-dev-dc655b3-migrate.txt`
    - `deploy-dev-dc655b3-probe.txt`
    - `dev-sweep-no-session.tsv`
- `scripts/`: the throwaway scripts that made those listings, never committed to `main`. `zz-gate-a-listing.ts` and `zz-gate-a-roles.ts` run from `tests/src/privacy/`.
