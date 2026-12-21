#### 2026-12-21 19:43 UTC · app · app/st2a-frames-pickup · PR #254

**Did:** Read the `app` run's shots of `1d1d8a6` (50874559533, `evidence` `app/st2a-frames-pickup/1d1d8a6/app/`) beside F01 to F10, and at 320 points and 200 %; wrote the two differences they showed on their rows of `design/reference/INVENTORY.md`: B22 / Réservations hors ligne keeps the offline panel's clock and semibold « Dernière actualisation » line and « Réessayer »'s refresh icon (F06 draws a plain line and a bare button); B23 / Nouveau code non confirmé's notice has its clock by the first line (F08 centres it).

**Why:** The inventory holds every state's known differences (`CLAUDE.md`, `design/reference/`); both follow the app's shared components (`StalePanel`, `Notice`) and the icon approved on 20 December.

**Verified:** Every state beside its frame: F01 to F10 as drawn but those two; B23 / Prêt à retirer follows F07, B22 / Mes réservations and B04 / Retrait du jour take F05's and F06's card, as their rows say. At 320 points and 200 % every label and button is whole and the pickup code's six digits stay on one line (the review's open question). `ci` 50879191892 on `8c95f76` passed; a trial merge with `main` at `defebed` is clean and no contract or app file moved on `main` since `670d5bb`.

**Not verified:** TalkBack and VoiceOver on a phone; the replacement on `dev`.

**Decisions and questions:** None.

**Next:** This commit's `ci` and `app` runs; the shots into PR #254's Evidence; `mergeable_state`, a trial merge and the founder's card; the coordinator's go once `main`'s runs on `defebed` pass.
