#### 2026-12-25 10:54 UTC · app · app/st4-shop-disputes · PR #385

**Did:** gave their room to the bold lines that hold an amount, a reference, a pack or a date on the payment, money, payout account and dossier pages: `Room` (`apps/mobile/src/ui/Txt.tsx`) after the words, in the shared `RowLink` (`src/ui/RowLink.tsx`) and in `src/screens/ShopCases.tsx`, `Payments.tsx`, `Money.tsx`, `PayoutAccount.tsx`, `Support.tsx` and `MyCases.tsx`. New: `tests/last-word.test.tsx`, over every Lab state of B28, B30, M18 and M19.

**Why:** the first screenshots of this branch (`944e5bc`, `M19-assistance-390-200`) wrote « Versement de » without « 25 000 F CFA » at 200 % text. Android 15 breaks a line by the ink of its letters where React Native measured it by their advances (`docs/LIMITATIONS.md`, 2026-12-21), so a line whose words end at the edge of their box loses the last one. An amount is what the page is for (spec §33, ux §26).

**Verified:** the 14 test files that draw these lines (2,083 tests), the 117 tests of the new file, types, lint and format, in the session. The new test fails when `RowLink`'s title loses its `Room`. The other 77 of the 78 new shots were right beside handoff 7's F11 and F12. Of the 1,923 older ones, 16 differ: Accueil's new line, « Voir le dossier » under « Bloqué », « 72 heures » kept on one line, and a blinking cursor.

**Not verified:** the corrected line on Android, in the `app` run this push starts; `dev`, whose server answers none of these calls yet; TalkBack and VoiceOver on a phone.

**Decisions and questions:** none new.

**Next:** `ci` and the `app` run, `M19-assistance-390-200` with its amount, the other shots compared with the last run's, the merge on the coordinator's go; then `app/st4-shop-cases`.
