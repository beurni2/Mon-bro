#### 2026-12-19 01:06 UTC · app · app/st2a-guidance · PR none

**Did:** Fixed a second fresh subagent's review of the previous commit's fixes alone (`b17411d`; 3 must-fix, 5 should-fix, 2 nits), in `apps/mobile/src/requests/FindFlow.tsx` `useGuide`. After SESSION_EXPIRED on a message or a tap, the session is held as expired (`expire`), and `usable` judges the newest session by its status, so the next words open a new session. A message answered NOT_FOUND returns to `say`, which sends the words once to a new session after its flight ends. A message's key is held per session and words until it's answered, and kept through a conflict's retry, so a retry with no answer sends it again (T54). `open` makes a new turn only for a new opening, and clearing the field during a read lets that read go and opens a new session; a stale read answered NOT_FOUND opens nothing. Offline at the opening is decided then, from the draft's words, so typing doesn't swap the screen. The draft keeps the session once the words go to it; `useKeepGuidance` never makes a deleted or published draft again. A schema or categories read that stops is Analyse interrompue with « Réessayer », no longer the manual form. Plan aligned ("5 times at most").

**Why:** The second review's findings, each reproduced by the reviewer against the fake API (docs/GITHUB.md's loop; T54, T67, T69).

**Verified:** The app's whole Jest suite, 71 suites and 2,096 tests (`tests/guided.test.tsx` 41: the next words after SESSION_EXPIRED, a message answered NOT_FOUND, a conflict retry with no answer, a stopped schema read, a clear during a read, a session read with no message left, typing over Brouillon hors ligne, the draft naming the session once words went); `tsc --noEmit`, ESLint, Prettier, the copy lint (0 findings); `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`.

**Not verified:** `ci` and the `app` workflow on this commit (running after the push); the Lab's shots; nothing on `dev`, which serves no guidance route until the api lane's slice 2.

**Decisions and questions:** Answered, not changed: while the schema loads, B05 shows the field alone, as B06 does while it reads it; the `draft.pending` guard stays defensive (B05 sends nothing while B07 publishes, since « Continuer » needs no answer on its way), with no test of its own.

**Next:** `ci` and the `app` workflow green; the Lab's shots against handoff 4's part 1; open the PR with the plan, assign it, watch it, a journal-only commit with its number, then the founder's card. Ask the coordinator before merging.
