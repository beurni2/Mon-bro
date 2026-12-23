#### 2026-12-23 08:48 UTC · web · web/st2a-redesign-cases · PR none

**Did:** Founder Studio's redesign, slice 2 (`docs/plans/studio-redesign.md`). The support cases (`/assistance/dossiers`) and the reported messages (`/assistance/signalements/messages`): a table each, a row per record under one row of filters; one page per record, each fact once, the actions beside it, closed until chosen and one open at a time. A note, a message to the buyer and a decision are three actions, each saying who reads it. A decision is checked before it's sent (`decision-review.tsx`); only the confirmation reaches the API. A record changed meanwhile is read again with the words kept. A refused page cursor leads to the list's first page. Catalogue et demande no longer says that shops can't report a request: since PR #297 they can (M05). Records PR #299's merge (08:48 UTC, `7f1b0bea7`).

**Why:** The founder found Studio "overly designed and very confusing" (01:25 UTC on 2026-12-23) and chose to build from their specification (ADR-066).

**Verified:** `tsc`, `eslint`, the unit tests, the copy lint, `format:check`; the browser suite, whole, on this change over `main` at PR #297 and slice 1 (494 of 494), and on slices 1 to 3 (490 of 490); the pictures read at 1280, 390, 320 and 390 with text at 200 %. Its pictures at 1280 against the last ones of the old pages (`d3db83f`): a case 1 240 high for 2 154, a reported message 800 for 1 097. A fresh review, every finding fixed or answered in the PR. The code tested is this commit's: the `apps/studio` and `packages` trees are the same.

**Not verified:** `main`'s runs on `7f1b0bea7`, still going at this commit: `ci` (51290398797), `web` (51290398820), `deploy-dev` (51290399089), `app` (51290398868). On `dev`, signed in: this session can't sign in, and a decision there can't be undone.

**Decisions and questions:** The reported review's page shares the new decision (its own page is slice 6's); the line saying who confirms is gone, since the header names the operator.

**Next:** `ci` and `web` green, the PR, its approval (the founder's, or the coordinator's until 16:00 UTC on 2026-12-23, by the founder's message of 08:07 UTC); then slice 3 (`web/st2a-redesign-proposals`), built and reviewed, from the `main` that has this one, and stop for the founder to look at the menu and the five screens on `dev`.
