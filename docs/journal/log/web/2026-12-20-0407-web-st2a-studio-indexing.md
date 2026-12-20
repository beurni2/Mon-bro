#### 2026-12-20 04:07 UTC · web · web/st2a-studio-indexing · PR none

**Did:** Recorded PR #222's merge: approved by the founder's card at `79870cc` (03:12 UTC on 2026-12-20) and squash-merged there as `7cf980f` at 03:36 UTC, after the app lane's PR #223 (`8533a2d`), on the coordinator's go with no `dev` claim held; on `main` at `7cf980f`, `ci` (50576458881), `web` (50576458803), `deploy-dev` (50576458867) and `app` (50576458842) green (`deploy-dev` done at 04:04 UTC), `app` (screenshots only) running. Merged `main` into this branch as `3928848`: `apps/studio/app/(studio)/catalogue/sections.tsx` keeps both new sections, Vocabulaire then Indexation, as F23 orders them; `design/reference/INVENTORY.md` keeps #222's vocabulary rows and this branch's indexing notes; the journal and progress keep both branches' facts, and this state is rewritten for after #222.

**Why:** One web PR at a time: this branch's PR follows #222's merge, with `main` in it.

**Verified:** On the merged tree: Studio's unit tests 1 104 of 1 104; typecheck, eslint, the copy lint (0 findings), `format:check`; the whole smoke suite 442 of 444, then the two failing keyboard tests' specs (`e2e/indexing.spec.ts`, `e2e/vocabulary.spec.ts`) 27 of 27 once each lists both new catalog chips, Vocabulaire then Indexation after a fresh build; `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`.

**Not verified:** `ci` and `web` on this commit; the pages on `dev`, which wait for the api lane's slice 6.

**Decisions and questions:** None new. The api lane's indexing additions (a retry's reason, the counts apart, reindex progress, a job's model) come with its slice 3b; this branch keeps them as known differences.

**Next:** `ci` and `web` green on this push; then this branch's PR (assigned, subscribed), a journal-only commit with its number, `mergeable_state` clean and a clean trial merge, the founder's card.
