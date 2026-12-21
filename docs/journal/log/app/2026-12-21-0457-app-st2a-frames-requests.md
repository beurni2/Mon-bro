#### 2026-12-21 04:57 UTC · app · app/st2a-frames-requests · PR #243

**Did:** Read the `app` run's shots of `cd993a4` (50727606335, passed; `evidence` `app/st2a-frames-requests/cd993a4/app/`): part 8.4a's 20 states and `B08-conversations-bas` beside F01 to F20, B07 / Ajouter des zones beside its frame, and every state at 320 points and 200 %. Each is as drawn but for the differences on its row. One more written on B08 / Fermer's and B08 / Rouvrir pour un autre article's rows (`design/reference/INVENTORY.md`): the product card's photo box is the app's small catalog photo, wider than the frame's, so the title takes two lines at 390 points and the tag two at 320. The state (`docs/journal/app.md` section 1) and the progress file say so.

**Why:** Each state is checked against its frame before the founder's card; a difference not fixed is written on its row (`docs/DESIGN-HANDOFF.md`).

**Verified:** The 21 side-by-sides and 40 shots at 320 points and 200 % read one by one: every label and button whole, the held « Ajouter ces zones » dashed, « Conversation fermée » whole; `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py` and Prettier pass. No code changed.

**Not verified:** F05's and F20's held commands sit below the shots' first screen; `tests/manage.test.tsx` and `tests/screens.test.tsx` hold them. TalkBack and VoiceOver need the founder's phone.

**Decisions and questions:** The photo box's width stays as it is here: it is shared with B05, B06, B09, B22 and B23 and changes in its own branch (already in the state's later items).

**Next:** This commit's `ci` and `app` runs; the shots into PR #243's Evidence, `mergeable_state` and a trial merge against `main`, then the founder's card. The coordinator holds merges while the api lane has dev.
