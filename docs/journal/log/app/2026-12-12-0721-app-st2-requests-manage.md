#### 2026-12-12 07:21 UTC · app · app/st2-requests-manage · PR #122

**Did:** Recorded the shots of `6c043fa` (`app` run 48943351863, `evidence` `app/st2-requests-manage/6c043fa/app/`) against handoff 3's F20, F24 and F25: `beside-B08-aucune-reponse.jpg`, `beside-B08-expiree.jpg` and `beside-B08-rouverte.jpg` match their frames but for their rows' differences (no "Modifier ma recherche" until part 4f, no "RCH-4827", no server-time line, slice 5's links not drawn), and the contact sheets of the nine new states at 390 and 320 points and at 200 % show nothing cut. Removed the inventory's wrong note on `B08-rouverte` that the app writes "10 h 05" where F25 writes "10:05" (both write "10:05"). Brought `docs/journal/app.md` section 1 up to date: PR #119's merge in the PRs line, the shots, and the next step.

**Why:** CLAUDE.md's loop: look at the app's screens on the `evidence` branch and list every difference before asking the founder.

**Verified:** the three side-by-side images and the contact sheets opened and read (`git show origin/evidence:<path>`); `python3 tools/ci/journal_check.py --branch` and `--all`, `ci_config_guard.py`, `log_numbers.py` and `pnpm run format:check` pass.

**Not verified:** the commands on `dev` (the api lane's requests slice isn't there yet); Expo Go on a phone.

**Decisions and questions:** None.

**Next:** `ci` on this commit; `mergeable_state` and a trial merge; the founder's card for PR #122 at this head.
