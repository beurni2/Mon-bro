#### 2026-12-21 21:37 UTC · api · api/st2a-studio-vocabulary · PR none

**Did:** Stage 2A's slice 6, part 2: Studio's vocabulary (S02 / Vocabulaire; `docs/plans/stage-2a-studio-ai.md` section 3). Migration 0043 (`app.ai_vocabulary_term`, `app.ai_vocabulary_change`, three audit actions); `services/api/src/studio-vocabulary.ts`'s five operations, for Studio's admin alone; the interpreter reading the active terms the words hold (`ai/vocabulary.ts`, `guidance-messages.ts` `vocabularyIn`) in Trouve-moi ça's and Mes produits' guidance, both prompts at version 2; a clarify term nothing settles asks `choose_category` with `ambiguous_term`. Records PR #255's merge and its runs on `main`.

**Why:** ai §5.2 and §17: the words shoppers use ("frigo", "portable") are Studio's to teach, without a new catalog version (ADR-041), and an ambiguous one asks instead of guessing (T67).

**Verified:** In the session, on fresh pgvector databases after the review's fixes: the database suite 1,314 of 1,314 in 93 files, the privacy suite 55 of 55 (the matrix's five new rows, a sentinel in each phrase and reason); `services/api`'s unit tests 410; eight planted faults, each caught; typechecks, eslint on the changed files, `format:check`, the copy lint, `openapi:check` (the contract is unchanged). A fresh subagent's review: no must-fix, 4 should-fix, 9 nits, no leak; each fixed or answered in the plan's section 3.

**Not verified:** On `dev`, where `ai_request_guidance` and `ai_merchant_guidance` stay off. With a live model: only the test adapter reads the terms so far (slice 7c). This branch's `ci` fails at `audit` until PR #257 is on `main`.

**Decisions and questions:** None for the founder. A session keeps the `prompt_version` it was created with, as before; each call's usage row holds the version it ran. The prompts' version 2 says `since` 22 December 2026 (`ai/models.ts` `VOCABULARY_SINCE`).

**Next:** PR #257 on `main`; `main` merged in here; `ci`; the PR; the founder's card. Then part 3, `api/st2a-studio-demand` (0044).
