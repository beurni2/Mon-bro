#### 2026-12-21 17:01 UTC · app · app/st2a-frames-suggestions · PR none

**Did:** `apps/mobile/tests/screens.test.tsx` "B08's suggestion as handoff 4's part 4 draws it (F38 to F45)": F38's test now checks that « Échanges avec l’équipe catalogue », « Question de l’équipe catalogue », « Ta réponse » and « Détails » are headings, the card's title at a section's size; F39's that « Raison de l’équipe catalogue » is one.

**Why:** A mutation batch run for the PR's record found that turning the exchanges' card title or an exchange's title into plain text failed no test, though the frames draw them as `h2` and `h3` and the journal says a screen reader hears them as headings.

**Verified:** The 7 tests pass; both mutations now fail them; `tsc`, ESLint and Prettier pass on the file. Seven other mutations (the held answer, its send and field, its wait, the chips' place) failed their tests on `6587858`.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack and VoiceOver on a phone.

**Decisions and questions:** None.

**Next:** `ci` green, the PR, its number in a journal-only commit, the shots beside the frames, the founder's card.
