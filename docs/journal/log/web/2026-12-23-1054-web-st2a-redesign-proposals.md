#### 2026-12-23 10:54 UTC · web · web/st2a-redesign-proposals · PR none

**Did:** Founder Studio's redesign, slice 3 (`docs/plans/studio-redesign.md`). Propositions (`/catalogue`): one table for shops' proposals and buyers' suggestions, opening on what waits for Studio, and one page for either, its actions beside it. Boutiques (`/boutiques`): the verification files, and one page per file: the shop, its address, what to check, its history; a document opens in the file. Four answers to a shop, each closed until chosen, keeping its own words and its own key. A decision is checked before it's sent: who reads the words and, for an approval, what changes at once. An operator who loses the role while deciding sees the refusal alone, nothing of the record. Records PR #301's merge (10:54 UTC, `5c509d455`).

**Why:** The founder found Studio "overly designed and very confusing" (01:25 UTC on 2026-12-23) and chose to build from their specification (ADR-066).

**Verified:** `tsc`, `eslint`, the unit tests, the copy lint, `format:check`; the browser suite, whole, on this change over slice 2's branch (493 of 493); after the last fixes, the unit tests (1 162) and the three specs they touch (46 of 46); the pictures read at 1280, 390, 320 and 390 with text at 200 %. Its pictures at 1280 against the last ones of the old pages (`d3db83f`): a proposal 1 313 high for 1 712, a shop's file with two branches 1 826 for 2 329. Three fresh reviews, every finding fixed or answered in the PR. `main`'s runs on `ca674eefc` (#291), the commit before #301: `ci` (51307967987) and `deploy-dev` (51307968101) green.

**Not verified:** `main`'s runs on `5c509d455` (#301), still going: `ci` (51314445613), `web` (51314445643), `deploy-dev` (51314445612). On `dev`, signed in: this session can't sign in, and a decision there can't be undone.

**Decisions and questions:** In Studio alone, what waits reads "À examiner", an approved shop "Vérifiée" and a product matched to an existing one "Déjà au catalogue" (FQ34's note). Boutiques lists the verification files until the api lane's `listStudioShops`.

**Next:** `ci` and `web` green, the PR, its approval (the founder's, or the coordinator's until 16:00 UTC on 2026-12-23, by the founder's message of 08:07 UTC); then **stop:** the founder looks at the menu and the five screens on `dev` (À traiter, a proposal, a shop's file, a support case, a reported message); what they change goes into the shared parts first; then slice 4 (`web/st2a-redesign-products`).
