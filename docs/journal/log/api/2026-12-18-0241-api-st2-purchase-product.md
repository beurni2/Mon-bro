#### 2026-12-18 02:41 UTC · api · api/st2-purchase-product · PR #198

**Did:** Opened the branch as [PR #198](https://github.com/beurni2/Mon-bro/pull/198) at 02:41 UTC, assigned to `beurni2`, and recorded its number in `docs/journal/api.md` (section 1's In progress and Next 2, section 4's row) and `docs/progress/api.md`.

**Why:** `ci` passed on `d5fcd46` (run 50206524895, second attempt); the journal names each PR by its number (ADR-037).

**Verified:** `ci` run 50206524895's attempt 2 green; its attempt 1 failed only in `node`'s Studio smoke tests, on the web lane's `apps/studio/e2e/moderation.spec.ts` (a response's body read after the page navigated), which fail the same way on `main` at `8ef9130` (`web` run 50202174375) and which the web lane's PR #197 fixes.

**Not verified:** `ci` on this commit; the branch's `app` run (50206524906) was still running.

**Decisions and questions:** None.

**Next:** `ci` on this commit, `mergeable_state` and a trial merge, then the founder's card (`docs/journal/api.md` section 1, Next 2).
