#### 2026-12-13 06:18 UTC · app · app/st2-requests-product · PR #129

**Did:** Opened [PR #129](https://github.com/beurni2/Mon-bro/pull/129) at `224823e` after `ci` passed there (run 49074857901), assigned to the founder, watched; recorded its number in this lane's state, PR table and progress. Ran `app-preview` on `main` at `ab4922f` (run 49074948418; `evidence` `main/ab4922f/app/expo-go.md`) and gave the founder slice 3a's try of Mes produits on `dev` with exact steps. Wrote the M11 follow-up into "Next": the contract's `StockLine` carries `condition` since the api lane's PRs #124 and #128 (ADR-052), which `src/api/shapes.ts` `isStockLine` and `src/pro/StockFlow.tsx` don't read yet.
**Why:** CLAUDE.md, "How you work", step 6 and the journal's section 4; the api lane's Mes produits routes and counts are on `dev`.
**Verified:** `python3 tools/ci/journal_check.py --branch`; the preview's link on `evidence`. A docs-only commit: the `app` run of `224823e` (49074857882) carries on.
**Not verified:** the shots of `224823e` (running); the founder's try on `dev`.
**Decisions and questions:** Until M11 shows the condition, the founder registers "Neuf" only on `dev`.
**Next:** compare the shots of `224823e`; `mergeable_state`, a trial merge and the founder's card; then `app/st2-stock-condition`.
