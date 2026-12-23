#### 2026-12-23 11:28 UTC · api · api/st2-studio-shops · PR none

**Did:** Three reads for Studio's admin and support (`services/api/src/studio-shops.ts`, the contract in `packages/contracts/src/operations/studio.ts`): `listStudioShops` (every shop, by words of its name or a whole id, by status, locality and zone, 25 a page), `getStudioShop` (its details, its verification, each branch with its page, its products counted and its team) and `listStudioBranchProducts` (a branch's products as its staff list them, from `services/api/src/branch-products.ts`). Brought `docs/journal/shared.md` section 1 and `docs/progress/shared.md` up to date: they stopped at 2026-12-11. Recorded PR #303's merge and PR #291's runs on `main`.

**Why:** The founder's redesign of Studio has a section of every shop with one page for each (studio §7.1, §7.3; `docs/plans/studio-redesign.md` section 6, ask 2). Studio read verification files only.

**Verified:** On fresh Postgres databases, on top of the work counts' commit: `studio/shops` and `studio/overview` 17, `pro/staff` 16, the privacy `matrix` 5, `matrix-catalog` 1 and `scanner` 25. The contract's 1,643 tests, the API's 592, Studio's 1,186, the app's `api-shapes` 40; types of `services/api`, `tests` and `apps/studio`; ESLint on the changed files; the formatting. Two fresh reviews, one for privacy, before this commit.

**Not verified:** `ci` on this commit; the reads on `dev`; Studio's pages, which the web lane draws next.

**Decisions and questions:** A team is roles and the last two digits, never a name (studio §7.3, T13). `listStudioMerchants` stays for the page of functions that picks a shop. A branch added since its shop's approval has no public page yet, and `published` says so without a reason (FQ88).

**Next:** Push, `ci`, the PR, the approval, the squash, and a word to the web lane once it's on `dev`. Then `api/st2-request-news`.
