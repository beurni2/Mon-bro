#### 2026-12-25 14:07 UTC · app · app/st4-server-failed · PR #396

**Did:** recorded PR #396 and PR #394's merge (`2b48a0000`, 14:06 UTC); merged `main` in before it and kept both sides of the lane's state. Read the Android screenshots of `4c4d63de1`.

**Why:** the journal names each pull request; `main` had moved by three pull requests since the branch started.

**Verified:** `ci` 51792077001 green on `4c4d63de1`; `app` run 51792076996 green: its 2,040 screenshots compared pixel by pixel with the last run's (`app/st4-shop-cases/`, PR #389's), one differs, by B06's blinking cursor, as before: the Lab's states are the same, as expected of a rule that chooses between two panels already drawn. `main` brought nothing of the app or of its packages, so the tests weren't run again here. `ci` runs them all on this commit.

**Not verified:** a server that really fails, on a phone; `main`'s runs on `2b48a0000`, under way.

**Decisions and questions:** none new.

**Next:** `ci` on this commit, its approval, its merge; then Gate B's section on `dev`, once a payment can be made there.
