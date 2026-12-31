#### 2026-12-31 19:23 UTC · app · app/st6-own-photos · PR none

**Did:** Merged `main` in at `d61dde6cc`: the contract of a shop's own photos (PR #605). Nothing of the app had to change.

**Why:** the branch needs those types to pass `ci`.

**Verified:** the typecheck; eslint over `src tests fixtures`; the copy lint; the whole app suite, 152 files and 6,181 tests.

**Not verified:** the Android pictures; anything on `dev` or on a phone, since the server's part isn't there.

**Decisions and questions:** None.

**Next:** the fresh review and its fixes; the `app` run's pictures read; the PR.
