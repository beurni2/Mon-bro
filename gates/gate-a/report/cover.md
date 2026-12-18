# Gate A: a shop answers, and a buyer collects

**Stage 1** (geography, accounts, branches and catalog) and **Stage 2** (Trouve-moi ça, reservation and pickup): the spec's milestone 1, « One buyer finds an item, reserves the last unit, collects it and sees a verified receipt ».

## Your answer

**"gate A passed"**: you wrote this in the web thread on 18 December 2026 at 16:29 UTC.

Nobody had asked for it with a report. The api and web lanes' parts had been on `evidence` since 17 and 18 December. This report puts them together with the app lane's part, as `docs/MILESTONES.md`'s "Joint gates" asks. The app lane, which finished last, assembled it after your answer, as the api lane did for Gate 0.

## What this report holds

1. **These first pages:** each Gate A check, where it's proven, and what the gate leaves open.
2. **The api lane's part** (`gates/gate-a/api/api-part.md`, `main` at `dc655b3`):
    - the privacy matrix and the leak scanner on all 117 Stage 2 routes;
    - which shops see a request;
    - the acceptance tests by key;
    - `dev`, and your CAT-01 to CAT-04 steps.
3. **The web lane's part** (`gates/gate-a/web/web-part.md`, `main` at `8ef9130`):
    - Studio's catalog, photo library, proposals, support and moderation;
    - the public storefront;
    - what reaches the browser;
    - your Studio steps.
4. **The app lane's part** (`gates/gate-a/app/app-part.md`, `main` at `8b8c1c5`):
    - the screens for each check;
    - what the phone keeps;
    - the tests;
    - the Expo Go steps;
    - 17 pictures of the build beside its final frame.

Every part ends with what it doesn't show. Links go to the `evidence` branch and to the workflow runs on GitHub.

## The checks

These are the checks of `docs/plans/stage-2.md` section 4. "Tests" names the database tests on `main`; each passed in `ci` on `main` at the commit of its part.

| Check | API: tests | Screens | Your steps |
|---|---|---|---|
| Ben's television request, with a private 150 000 F budget; the shops see it without the budget (A03, UX02) | `requests/leads.test.ts` "shows the branch's clerk, manager and owner what the predicate admits: no budget, buyer or other zone"; the matrix's budget sentinel (api part, section 1) | B05, B06, B07, B08, M05 (app part, section 1; pictures 1 to 4) | `requests-on-dev.md`, `demandes-on-dev.md` |
| A shop registered for electronics only doesn't see Ben's television request, by list, detail or a guessed id (CAT-01, CAT-03) | api part, sections 2 and 3 | M07, M05 (pictures 5 and 6) | api part, section 5, steps 1 to 7 |
| A branch with the 43″ Wi-Fi television in Ben's zone sees it; a 32″, an unknown-Wi-Fi or a used-only registration doesn't (CAT-02, CAT-03) | api part, sections 2 and 3 | M07, M05 | api part, section 5, steps 1 to 7 |
| A pending submission grants nothing; its approval with consent activates the registration once (CAT-04) | api part, section 3 | M07 (picture 7); Studio's S02 (web part, sections 1 and 6) | api part, section 5, steps 8 to 11 |
| Two shops' private offers, compared on equal terms (A03) | `requests/offers.test.ts` "shows each offer within the budget, the same fields in the same order, and one above it as a missing one; the branch reads both alike (T8, T73)" | M06, B09 (pictures 8 and 9) | `offers-on-dev.md`, `offers-compare-on-dev.md` |
| The last unit reserved while a second attempt loses with a clear message (A08) | `counter/reservations.test.ts` "gives the last unit to one buyer: the other STOCK_CONFLICT with 0 available (A08)", on two real connections | B22 (pictures 10 and 11) | `reserve-on-dev.md` |
| The counter handover with the buyer's code: a wrong branch or code refused, a repeat returning the same receipt (A10, UX09) | `counter/purchases.test.ts`: "refuses in the contract's order, writing nothing: … a wrong and a replaced code alike" and "two handovers of one purchase with two keys: one receipt, one STATE_CONFLICT"; the matrix's `redeemPurchase` row | B23, M16, M17 (pictures 12 to 16) | `pickup-on-dev.md`, `counter-on-dev.md` |
| The receipt | `counter/purchases.test.ts` "hands over once: the receipt, …"; `counter/reviews.test.ts` "reviews a purchase once handed over: five ratings apart, …" | B24 (picture 17) | `receipt-on-dev.md` |

The tests for A03, A08 and A10 are in the api lane's audit rows (`docs/journal/api.md`, section 2) rather than in its part. The steps files are in the project's files under `app/dev-tries/`.

## What Gate A leaves open

- **Your checks on `dev`.** These are:
    - CAT-01 to CAT-04 through the app (api part, section 5);
    - Studio's Stage 2 pages signed in (web part, section 6);
    - the Expo Go tries (app part, section 5).

    None was reported back before your answer. Tell the lane concerned if anything you saw was wrong.
- **A01** completes in Stage 3, with the reservable retail quote.
- **A05's seven days** are shown with test clocks only. `dev`'s clock moves only with your yes.
- **Push notifications, links and store builds:** Stage 5. Until then the app runs in Expo Go, and a branch is told of a request by its dispatch.
- **An Android phone** for the speed and feel checks: none yet (FQ32).
- **The app's remaining Stage 2 slices**, which no check names:
    - Espace Pro's dashboard (M04);
    - the product line on M16;
    - the receipt's warranty and fees (the api lane's PR #203, merged at 16:30 UTC on 18 December);
    - the public storefront in the app (B31);
    - support (B30).
- **The states built from components**, which wait for design handoff 4.
- **Next: Stage 2A**, AI guidance and cloud voice for Trouve-moi ça. It has no gate of its own; Gate B's report carries its evaluation (ADR-050). The api lane writes its index, `docs/plans/stage-2a.md`, and each lane writes its own plan.
