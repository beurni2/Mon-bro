#### 2026-12-31 19:30 UTC · app · app/st6-own-photos · PR none

**Did:** Fixed what a fresh reviewer found at `fdbbb76`, no blocker, four to fix and four nits:
- a save whose recording fails waits for its photos, so the next press never sends one twice (`src/pro/ProductPageFlow.tsx` `post`);
- while the phone copies the photo just picked, nothing else is picked and nothing is saved without it (`src/pro/ownPhotos.ts` `picking`);
- photos picked for « Neuf » never go with a used product, whatever a rereading changed;
- the tests' fake API refuses them there as the contract does;
- the same refusal twice is said twice, an old one goes at the next save, a comment said what can't happen, and « Signaler les détails de … » is what a screen reader hears.

**Why:** `docs/GITHUB.md` step 4; T54, T51, ADR-104.

**Verified:** the typecheck, eslint and the copy lint; `tests/own-photos.test.tsx` with four tests more, `tests/product-details.test.tsx`, the Lab's, the copy's and the products' tests.

**Not verified:** the whole suite since these fixes (`ci` runs it); the Android pictures; anything on `dev` or on a phone.

**Decisions and questions:** None.

**Next:** the privacy review; the `app` run's pictures read; the PR.
