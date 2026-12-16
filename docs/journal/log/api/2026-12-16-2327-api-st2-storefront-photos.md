#### 2026-12-16 23:27 UTC · api · api/st2-storefront-photos · PR none

**Did:** Recorded [PR #174](https://github.com/beurni2/Mon-bro/pull/174)'s merge as `7fe84f2` (22:55 UTC, the founder's card at `a935d37`) and its runs on `main` (`ci` 49925921893 green; `deploy-dev` 49925921853 green (migrate had nothing to apply; the Supabase probe 105 of 105); on `dev` an unknown storefront answers 404). Proposed ADR-056 (the worker removes a branch photo's public copy once it isn't shown; the founder's card asks it) and wrote part 2's plan (`docs/plans/stage-2-storefront.md` section 5). Built it: migration 0031 (`app.branch_photo_copy`, two job kinds); `services/api/src/branch-photo-jobs.ts` (derive, withdraw, the hourly look), `media/fitted.ts`, `storefront-facts.ts`; queueing in `photos.ts` `attachPhotos` and `studio-verification.ts` `decideVerification`; `getPublicStorefront`'s photos as their live copies' public addresses, with no id. Tests: `tests/src/counter/storefront-photos.test.ts`, a decision test in `tests/src/pro/studio-verification.test.ts`, the privacy world's planted copies and the scanner's public-copy address.

**Why:** Slice 7's part 2: a published storefront shows its photos to anyone (W03, B31; spec §18), through public copies (ADR-010), which must go once a photo isn't shown; removing stored objects needs the founder's yes (`CLAUDE.md`), asked once as ADR-046 did for catalog images.

**Verified:** On a fresh Postgres 17.11, migrations 0001 to 0031: every DB test (75 files, 1033), among them `storefront-photos.test.ts` (11) and `studio-verification.test.ts`'s new test; the privacy suite (53), and a planted leak (a photo taken off's copy in `publicCopiesOf`'s answer) caught by its scanner, then removed; `services/api` 230 unit tests; root typecheck and lint; the copy lint; the OpenAPI check.

**Not verified:** `ci`; the reviews; the copies on `dev` (after the merge); a chat app's preview of a shared link.

**Decisions and questions:** ADR-056 proposed, the founder's card open; nothing of part 2 merges before the answer (the plan's section 5.6 says what changes with another option). The public address names a key drawn for the copy, never the photo's id, which the storefront doesn't show (T9). A photo of an unpublished branch is never copied; the hourly look copies photos attached before 0031.

**Next:** Three fresh reviews of this commit, then `ci` and the PR (section 1, Next step 2).
