#### 2026-12-24 19:36 UTC · app · app/st3-answer-price · PR #350

**Did:** Read the first shots of PR #350 and fixed what they showed: on « Publier un prix pour tous », the notice stands above the field, and on both pages a notice is brought into view when it comes (`NoticeLine`, `apps/mobile/src/screens/AskedPrices.tsx`; the plan's "Review").

**Why:** « Ce prix n’est peut-être pas publié. Réessayez. » was hidden by the bar at 320 points and at 200 % text, so a shop could believe a price published that wasn't (ux §03; T51, T54).

**Verified:** On this tree in the session: 3,255 of the app's tests, the type check, ESLint, Prettier and the copy lint; the two new checks each fail with their part of the fix undone. The `app` run 51646906314 on `9bae8c12e`: all fourteen states read beside F13 and F16 to F19 at 390, 320 and 200 %; of the 1,572 shots `app/st3-ask-price` also took, only M04's dashboard moved, by its new line, and a blinking text cursor. After PR #347, `main`'s `app` 51646324887 passed.

**Not verified:** The two pages' new shots, which this push takes. A notice brought into view with the keyboard up on a real phone.

**Decisions and questions:** None.

**Next:** `ci` green on this commit, the two pages' shots read, the PR's Evidence and Ready sections, the founder's decision card.
