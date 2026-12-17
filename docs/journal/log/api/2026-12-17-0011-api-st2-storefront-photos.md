#### 2026-12-17 00:11 UTC · api · api/st2-storefront-photos · PR none

**Did:** Fixed or answered three fresh reviews of `15ceac5` (section 4's row; `docs/plans/stage-2-storefront.md` section 7). `branch-photo-jobs.ts`: the derive's last step queues the withdrawal when the photo isn't shown whatever its claim; a removal takes a number of its own, and a derive whose number isn't the last queues another (`again`); the insert race takes the look again; the bytes are read and fitted before a number; removals in batches of 1 000; `photosMoved`. Migration 0031 gains `taken_at` and `removed_at`, and the hourly look removes once more an hour on. No photo id on the public path. FQ89 (the coordinator's number) on its default: `decide.ts` `storefrontPhotosShown`, a suspension from S14 takes a branch's photos off the page, `applyFeatureSwitch` queues the jobs. `worker-loop.ts`: each hourly look its own retry. ADR-056's text exact on timing.

**Why:** The reviews found a copy that could stay public for good (a stalled claim's put after its removal), a latent record of a removed copy, the photo id one whitelist away from guests, and no way for Studio to take an unfit photo off the open web.

**Verified:** On a fresh Postgres 17.11, migrations 0001 to 0031: every DB test (75 files, 1040), among them `storefront-photos.test.ts` (17) and `studio-verification.test.ts`'s approval to the public page; the privacy suite (53; an attached photo with no live copy yet, let into `publicCopiesOf`'s answer for a moment, was caught by its scanner in `matrix-demand`, then removed); two mutations (the fence before the shown check; a removal taking no number) failed the new tests (1 and 5), then undone; `services/api` unit tests (235, `decide.test.ts`, `fitted.test.ts`); root typecheck and lint; the copy lint; the OpenAPI check.

**Not verified:** `ci`; the copies on `dev` (after the merge); a chat app's preview of a shared link.

**Decisions and questions:** FQ89's default: a suspension at a branch or its merchant takes its photos off the public page at once and the worker removes their copies; lifting it copies them again. A photo checked before 0017 has no checksum and goes public from the checked copy the same check wrote (noted). Studio's approval racing an attach is caught by the hourly look within the hour (answered). The Supabase probe's check that the public bucket can't be listed is a `tools/ops` follow-up.

**Next:** `ci` green, then the PR, its number and the founder's card naming ADR-056 and FQ89 (section 1, Next step 2).
