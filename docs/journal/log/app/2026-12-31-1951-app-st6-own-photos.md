#### 2026-12-31 19:51 UTC · app · app/st6-own-photos · PR none

**Did:** Fixed what a fresh reviewer found on the one box to press, at `4c7d352`: the camera no longer opens over a page left, or another condition chosen, while iOS waits for the sheet to go (`src/pro/ownPhotos.ts` `pick`); at large text the small box holds its plus alone, « Ajouter » being wider than it on a 320-point phone; the box and the crosses look held while they are (`src/screens/OwnPhotos.tsx`).

**Why:** `docs/GITHUB.md` step 4; T49, T51.

**Verified:** the typecheck, eslint, `tests/own-photos.test.tsx` with one test more (iOS waits, Android doesn't, nothing opens over a page left), the Lab's.

**Not verified:** the whole suite since (`ci` runs it); the Android pictures of the new block; the sheet and the phone's window one after the other on a real iPhone, for the founder's try.

**Decisions and questions:** None. Founder Studio still writes « facultatif », the web lane's to change.

**Next:** the `app` run's pictures; `ci`; the PR.
