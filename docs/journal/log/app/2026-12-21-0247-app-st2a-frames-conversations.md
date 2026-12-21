#### 2026-12-21 02:47 UTC · app · app/st2a-frames-conversations · PR #240

**Did:** Read the shots of `774861c` (`app` run 50711909334, passed, all 1 206 shots of 402 states; `evidence` `app/st2a-frames-conversations/774861c/app/`): the 9 states and their two `-bas` beside F31 to F39, each as drawn, every button and label whole at 320 points and 200 %; Android draws the messages' small corner and a hidden message's dashed edge. M06's conversation, report not confirmed, conversation without an offer and closed against `main`'s shots at `2b4b24d`: only the shared corners and the panel's edge changed. One difference written on `B09-conversation-signalement-non-confirme`'s row and in the plan's F38 line (`design/reference/INVENTORY.md`, `docs/plans/stage-2a-app-frames.md`): its held « Annuler » struck through, as the app's held text buttons are (handoff 0's sheet 02c), where F38 draws it on a grey ground.

**Why:** Each state is read beside its frame before the founder's card, and every difference is fixed or written on its row (T50).

**Verified:** The beside images, the 390, 320 and 200 % shots of the 12 states and M06's four read one by one; `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py` and Prettier pass. No code changed.

**Not verified:** TalkBack and VoiceOver on the report's button and panel need the founder's phone.

**Decisions and questions:** None.

**Next:** This commit's `ci` and `app` runs; Evidence into PR #240, `mergeable_state` and a trial merge, then the founder's card (no new words) and the coordinator's go.
