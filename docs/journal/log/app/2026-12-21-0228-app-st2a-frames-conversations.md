#### 2026-12-21 02:28 UTC · app · app/st2a-frames-conversations · PR #240

**Did:** Opened [PR #240](https://github.com/beurni2/Mon-bro/pull/240) for part 8.3c at 02:25 UTC on 2026-12-21 at `774861c`, once its `ci` (50711909344) passed, the founder assigned and the PR watched; its number written into the state (`docs/journal/app.md` section 1), its row in section 4 and the progress file. Recorded `main`'s `app` run 50706790178 on `2b4b24d` (PR #237's merge): its failed 320-point job re-run once at 02:00 UTC, the second attempt passed at 02:28 UTC, all its jobs green.

**Why:** The journal names each PR in the commit after GitHub numbers it, and records `main`'s runs on the merge before it (ADR-037).

**Verified:** `ci` 50711909344 passed on `774861c`; `app` run 50706790178 attempt 2 passed (`shots (320)`, `shots (390)`, `shots (390-200)`, `gate`, `sheets`, `publish`); `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py` and Prettier pass on this commit. No code changed.

**Not verified:** The shots of `774861c` beside the frames come with its `app` run (50711909334, running). TalkBack and VoiceOver need the founder's phone.

**Decisions and questions:** None.

**Next:** Read the shots of `774861c` beside F31 to F39 and M06's conversation, report and report not confirmed against `main`'s shots; each difference fixed or written on its row; Evidence into the PR, `mergeable_state` and a trial merge, then the founder's card.
