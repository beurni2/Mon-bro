#### 2026-12-27 12:01 UTC · web · web/st6-studio-lighter · PR none

**Did:** Split Studio's sentences in two files. `apps/studio/strings/studio.json` keeps the 2,256 that a module of the browser can show; `strings/studio.pages.json` takes the 1,658 that Studio's server alone writes, read through `src/page-strings.ts` (`server-only`), which the server's modules now import. Removed four casts in `src/photos.ts` that let a missing sentence pass typecheck. Lowered the script budget of `e2e/whole.spec.ts` from 220 KB to 206.

**Why:** Every page downloaded every sentence, and the heaviest stood just under its budget: Studio's pages for Plans d'offre, written and next, would have passed it (T53).

**Verified:** Typecheck, lint, the copy lint, 1,605 unit tests; the whole browser suite (982) before the review's corrections, and after them every page's weight, sizes and keyboard (`e2e/whole.spec.ts`, 90): the heaviest downloads 201 KB of scripts, the file of sentences 34 KB compressed instead of 51. One fresh review compared every sentence with `main`'s, one by one, and followed the browser's imports: none lost, changed or out of reach. PR #461 (`903e014fd`) is on `main` and on `dev`, its `ci` (52095047314) and `deploy-dev` (52095047335) green.

**Not verified:** A phone on a slow connection.

**Decisions and questions:** None.

**Next:** `ci` green, then the pull request.
