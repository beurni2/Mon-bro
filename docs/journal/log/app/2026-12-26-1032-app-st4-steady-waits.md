#### 2026-12-26 10:32 UTC · app · app/st4-steady-waits · PR none

**Did:** made every wait the server gives run on one stopwatch, `apps/mobile/src/signin/clock.ts` `stopwatch`: milliseconds since the app opened, adding between two readings what the time of day or the phone's steady clock counted, whichever is more. B02's resend and its « Trop d'essais », the SMS code of a payout account, `src/ui/useWaitDown.ts` (which the guidance's, a suggestion's and a publication's waits now use in place of their own copies), and a voice request's thirty seconds. « Dernier essai » and the verification kept for the next launch stay on the time of day. The two counts that read themselves again wait no longer than the server said, and an offer's server time never goes back. `tests/counter.test.tsx` gives each command its own key.

Also recorded: PR #421's merge (`ee4f7d1a8`, 07:15 UTC) and `main`'s runs; Gate B's app part filled again (`e6c3a9769`).

**Why:** the network can set the phone's clock back while a wait runs: a minute then showed as an hour (T1). `docs/plans/stage-4-app-steady-waits.md`.

**Verified:** the app's whole suite on this code before three last touches (two comments, the order of imports, one test's type): 1,215 and 3,105 tests; after them, the 134 tests of the files touched, the app's types and the linter on every file changed; format and copy lint. One fresh review of the first version, everything it found corrected; then nine deliberate faults (two clocks mixed in six places, the steady clock or the time of day left out, the hour of the last try), each caught.

**Not verified:** on a phone; on an iPhone a timer already set stands still after a set-back (`docs/LIMITATIONS.md`). The Android screenshots, which this push starts.

**Decisions and questions:** none. No screen, word or state changes.

**Next:** `ci` and the `app` run on this commit, the pull request, the shots, its approval, its merge.
