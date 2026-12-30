#### 2026-12-30 22:52 UTC · api · api/st6-category-requests · PR none

**Did:** migration `0109`: a revision names a catalog entry or the buyer's own words, with the category whose shops it reaches, and whether every listed price was above what the buyer would pay; `app.matching_registrations` and `app.eligible` with a category, the branch's own terms read first. `previewIntent`, `createIntent`, `updateIntent` take `wanted` and `category_id`; the preview names the narrowest category that has shops; a lead says `category` and `wants_cheaper`, and names five or fifty of the shop's products. ADR-094, FQ159, FQ55, FQ82; T8, T64, T65 and two lines of CLAUDE.md amended; TECH-DESIGN section 9. The app's and Studio's reading of a product of kind `wanted`, as their lanes gave it. Also recorded here: PR #584's merge.

**Why:** the founder, on 30 December at 21:09 UTC: « if the requested product is not found give the option so the buyer can send that request to boutiques in that category », and shops reached for less than what's listed when the buyer decides.

**Verified:** in the session, on Postgres: `tests/src/requests/category-requests.test.ts` (18), `tests/src/authz/eligibility.test.ts`, `tests/src/db/requests.test.ts`, and every test file of requests, leads, offers, messages, news, prices, moderation and support cases; the contract's 2 705 tests; the whole privacy matrix and leak scanner on the final version; Studio's and the site's unit tests, the app's 5 816. At a shop with 500 products of one category, a page of 50 such requests: 0.4 s, where the first draft took 2.2. A fresh reader, twice: what they found is corrected, and the PR says each point.

**Not verified:** nothing on `dev`; the app's pages that send such a request come from the app lane.

**Decisions and questions:** FQ159 says what the founder may want to change: once sent to a category's shops, a request stays theirs until its product changes; the buyer closes it to take it back.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then plans with several pieces per buyer (`api/st6-plan-pieces`).
