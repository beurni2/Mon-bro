#### 2026-12-29 12:45 UTC · web · web/st6-choice-early · PR none

**Did:** In a list of Studio's, a choice stays a step Back undoes however it comes to be asked for: made before the page's scripts run, followed by words before the page shows it, waiting for the connection, or for a form's own step (`apps/studio/app/(studio)/live-form.tsx`: `chose`, a choice not asked for yet; `step`, whether what is on its way is one). `apps/studio/scripts/smoke.ts` prints what each page showed as its test failed. Also recorded: PR #568 merged at 12:45 UTC as `659317255`.

**Why:** `live-search.spec.ts` « a choice is asked for at once and is a step Back undoes » failed once in the app lane's `ci` 52513242847: chosen before the scripts ran, « Publié » was asked for with `replace`, and Back left the list. Holding the scripts gives the same failure on `main`'s code. The same run's `photos.spec.ts` « refus » failure couldn't be brought back in 45 runs under load, and the log didn't say what the page showed.

**Verified:** `apps/studio`: `live-search.spec.ts` whole; the three new tests seven times each, the first one failing on `main`'s code; `tsc`, eslint, prettier; a failure planted for a moment prints its page and keeps the exit code. Two fresh subagents' reads, each point fixed.

**Not verified:** `ci`; the whole browser suite on this commit, running; `photos.spec.ts`'s cause.

**Decisions and questions:** None.

**Next:** `ci` green, its PR, its merge after the app lane's light photos.
