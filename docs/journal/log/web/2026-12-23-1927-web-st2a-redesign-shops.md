#### 2026-12-23 19:27 UTC · web · web/st2a-redesign-shops · PR none

**Did:** Founder Studio's redesign, the shops (`docs/plans/studio-redesign.md`): Boutiques lists every shop, by name, state and zone, those to examine first when asked. One shop has a page of its own: what it may do, each branch under its name with its public page, its products counted and its team by role, then its verification and the decision beside them. A branch's registered products have a page, by state, to read only. A verification file's old address opens its shop. The switches' search reads the same list. Studio calls neither `listStudioMerchants` nor `listStudioVerifications` any more. Records PR #312's merge (19:26 UTC, `0614d6075`, at `c5090b32a`).

**Why:** The founder's specification asks for every shop in one list and one record per shop (studio §7.1, §7.3); the api lane's PR #305 put the three reads on `dev`.

**Verified:** `tsc`, `eslint`, the unit tests, the copy lint, `format:check`; the browser suite, whole, 508 of 508, on the same Studio files (what `main` has gained since is the app's, the AI's and the documents'); the pictures read at 1280, 390, 320 and 390 with text at 200 %. Two fresh reviews, their findings fixed or answered. `main` before PR #312, at `2baf64419`: `ci` (51412597602) and `deploy-dev` (51412597222) green.

**Not verified:** On `dev`, signed in: this session can't sign in. "Voir la page publique" on `dev` waits for `MONBRO_SITE_URL` there, which the api lane adds; without it the link isn't shown. `main`'s runs on `0614d6075` were going.

**Decisions and questions:** The list names a shop's zones and not their locality, which the filter gives and the shop's page names. A branch of a closed zone and one of a suspended shop read the same, since the API gives no reason. The api lane may retire `listStudioMerchants` and `listStudioVerifications` once this is on `dev`.

**Next:** `ci` and `web` green, the PR, the founder's card; then slice 5 in two pull requests, `web/st2a-redesign-catalog` (categories, shop types, photos) and `web/st2a-redesign-search` (vocabulary, indexing, searches without results, catalogue and demand), then slices 6 to 8 of `docs/plans/studio-redesign.md`, section 5.
