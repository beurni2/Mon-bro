#### 2026-12-25 12:59 UTC · app · app/st4-test-memory · PR #392

**Did:** recorded the pull request's number. Gate B's app part is on `evidence` under `gates/gate-b/app/` (commit `907a2b221`), filled from `main`'s runs at `edcbd431a` (`ci` 51783806646, `app` 51783806392) and the `speed` run 51783851351, and handed to the api lane, which assembles the report.

**Why:** the journal names each pull request; the gate's report needs each lane's part.

**Verified:** `ci` 51787887774 is green on `e66324785`. `main`'s `app` run 51783806392 is green: 2,040 screenshots of 680 states. The `speed` run's times, 20 cold starts a page on each emulator: Accueil 1.8 s for 75 starts of 100 on Android 12 with 2 GB, 2.8 s on Android 15.

**Not verified:** the money pages on `dev`, whose server didn't answer them yet at 12:52 UTC (404): that section of the part is refilled once it does.

**Decisions and questions:** none new.

**Next:** this branch's merge; then `app/st4-app-row`.
