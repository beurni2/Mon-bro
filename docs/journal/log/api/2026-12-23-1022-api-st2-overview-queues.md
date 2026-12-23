#### 2026-12-23 10:22 UTC · api · api/st2-overview-queues · PR none

**Did:** `getStudioOverview` (`services/api/src/studio.ts`) gives an operator only the queues whose list their role may call, asked of `decide` one by one; another's is absent, never 0. `listStudioSupportCases`' cursor (`services/api/src/studio-support.ts`) is the group and the id the page saw, not the last case's place now. The contract says both, with a `support` example. Recorded PR #291's merge and PR #298's runs on `main`.

**Why:** The founder's redesign of Studio asks that a count an operator may not open never leave the API (studio §18, scenario 1; `docs/plans/studio-redesign.md` section 6, asks 1 and 4). The old cursor skipped every case still waiting once the last case of a page was resolved. `docs/plans/stage-2-overview-queues.md` has the table of queues and roles.

**Verified:** On fresh Postgres databases: `studio/overview`, `support/cases` and `counter/reviews` 49; `privacy/matrix` 5. The contract's 1,619 tests, Studio's 1,186, the app's `api-shapes` 40; types of `services/api`, `tests` and `apps/studio`; ESLint on the changed files; the formatting. Before `main` was brought in: `matrix-demand` and `scanner` 26. Two fresh reviews, one for privacy, before this commit.

**Not verified:** `ci` on this commit; Studio's page on `dev`.

**Decisions and questions:** None. On screen nothing changes: since PR #299 « À traiter » draws only the queues a role may list. A page of cases left open during the deploy says « Dossiers indisponibles » until it's opened again, or until the web lane's PR #301 sends it to its first page. The privacy matrix failed once by chance on the app lane's branch (`ci` 51265164626): a planted number's short form inside a proposal's random barcode. The barcode now holds digits 1 to 5 alone (`tests/src/privacy/matrix.ts`).

**Next:** Push, `ci`, the PR, the approval, the squash, and a word to the web lane once it's on `dev`. Then `api/st2-studio-shops`.
