#### 2026-12-18 22:38 UTC · api · api/st2a-contract · PR #211

**Did:** Recorded the slice's PR number, #211, in the journal's state, its Next and section 4's row, and in `docs/progress/api.md`; added a follow-up for a database test flake to Next.

**Why:** The journal names each PR by its number once GitHub gives it (`docs/JOURNAL.md`, section 4's rule). The flake failed this branch's first `ci` attempt and will fail others by chance.

**Verified:** `ci` run 50398859256 green on `ff636cd` on its second attempt. The first failed only in the `postgres` job: `tests/src/authz/eligibility.test.ts` "counts zero for an id that names no published entry, a draft, an archived or a merged one, alike (T7)" couldn't sign a test buyer in (`tests/src/identity/kit.ts` `verifyNew`: the code request answered 429). Nothing in this PR touches sign-in or that test; the job re-run once passed. `web` (50398859074) green. The journal guards and `format:check` in the session.

**Not verified:** That a test number drawn twice caused the 429: the log shows the refusal, not its cause. It is the likeliest one, since `syntheticNumber` draws from a million numbers and a number takes one code a minute and five an hour (`services/api/src/auth/limits.ts`).

**Decisions and questions:** None.

**Next:** `ci` on this commit, `mergeable_state` and a trial merge, then the founder's card.
