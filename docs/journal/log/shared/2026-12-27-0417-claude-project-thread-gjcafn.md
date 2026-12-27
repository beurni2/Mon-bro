#### 2026-12-27 04:17 UTC · shared · claude/project-thread-gjcafn · PR none

**Did:** With `main` at `c9df68d` merged in (#444, #445, #447): the policy before the locks in `submitVerification` (`services/api/src/verification.ts`) and `submitBranchCheck` (`branch-checks.ts`) too, so nobody waits behind a shop or an address they can't see (T7). The merge itself put the small copies' question inside a transaction (`photos.ts` `signPrivatePhotos`) and the policy before the locks #447 adds to an address's edit (`pro.ts` `updateBranch`).
**Why:** The privacy review's finding, for the two commands the api lane was changing when it came.
**Verified:** Types of the API and the tests, which name any question asked outside a transaction: none left. On Postgres with migrations 0001 to 0077: `limits` and `migrations` (21 passed), the shops', addresses', photographs' and verifications' six files (89 passed).
**Not verified:** `ci` on this commit: it runs on the push. `dev` through Supabase's pooler.
**Decisions and questions:** None.
**Next:** `ci`, the pull request, the founder's card, the coordinator's slot.
