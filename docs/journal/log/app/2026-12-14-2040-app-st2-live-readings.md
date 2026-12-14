#### 2026-12-14 20:40 UTC · app · app/st2-live-readings · PR none

**Did:** Checked the api lane's readings of its PRs #148 (requests) and #151 (Demandes), both on `dev`, against the app, and changed four things (`docs/plans/stage-2-app-requests.md`, "On `dev`: the api lane's readings"). B07's count refused for too many reads says the server's wait and reads again on its own once it ends (`src/requests/PublishFlow.tsx` `useCount`, `src/screens/Publish.tsx`). Publishing refused NOT_FOUND naming `photo_upload_ids` stops as the lapsed photo. An edit with a new photo refused NOT_FOUND with no param reads the request again: still there at the version opened, « Ta nouvelle photo n’est plus disponible » and the form back on its own photo or none (`src/requests/EditFlow.tsx`, `src/requests/photo.ts` `reset`, `src/screens/Edit.tsx`); otherwise as a missing request, or the edit's failure. M05 keeps a lead repeated across pages once (`src/api/leads.ts` `leadsQuery`). The fake API answers uploads as the server does. Two Lab states and their inventory rows; a fresh subagent's review and its fixes. Recorded PR #152's merge (`4e4bc68`) and `main`'s runs there.

**Why:** The api lane's readings of 16:24 and 19:25 UTC on 2026-12-14 named answers the app read wrongly: a count refusal that a « Réessayer » would only repeat, a lapsed photo read as a missing product or a changed request, and pages that may repeat a lead.

**Verified:** `CI=1 npx jest`: 1 376 tests in 49 suites passed; typecheck, ESLint, the copy lint and `pnpm run expo-go:check` clean. Each change undone once fails a test (section 1). `ci` 49382163709 passed on `bd65b2b`.

**Not verified:** On `dev` and on a phone; the two Lab states' Android shots come with this push's `app` run. `main`'s `ci`, `deploy-dev` and `app` on `4e4bc68` were still running.

**Decisions and questions:** The review's must-fix, four should-fix and six nits fixed; one nit answered (B07's wait reuses `tooManyTitle`'s words, as B05 and B08). No new FQ.

**Next:** Push; `ci`; the `app` run's shots of the two new states; open the PR; the founder's card; tell the founder M05 can be tried on `dev`.
