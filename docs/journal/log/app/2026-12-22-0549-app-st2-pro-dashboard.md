#### 2026-12-22 05:49 UTC · app · app/st2-pro-dashboard · PR none

**Did:** Read part 8d's Android shots and fixed what they showed: a link with a chevron is never wider than its place (`apps/mobile/src/ui/Link.tsx`, `maxWidth: "100%"` on its row). Named the cause in `docs/LIMITATIONS.md` (2026-12-22).

**Why:** At 200 %, M04 / Tableau de bord's « Demandes sans réponse · 3 › » had its chevron on the card's edge. Its words fit the card's width without the chevron and not with it, and React Native's layout then gives the row the words' whole width plus the chevron.

**Verified:** `app` 50977768376 and `ci` 50977768464 on `e3f300f` passed. M04's 11 states read at 390 points, 320 points and 200 %, beside F19, F12 and F01. Against `main`'s shots on `bd5acfd`: M04 / Rien à traiter, and the product line on M16's and M17's cards, changed as the plan says; nothing else did, and none went. The fault and the fix, worked out with `yoga-layout` and React Native's settings: a 320-point text and the icon in 324 points give 344, and 324 with the maximum. `tests/pro-home.test.tsx` and `tests/screens.test.tsx` pass; `tsc`, eslint and Prettier pass.

**Not verified:** The line on Android with the fix: this commit's `app` run shoots it. TalkBack and a phone.

**Decisions and questions:** None.

**Next:** `ci` green on this commit and that line's shots read; then `main` merged in and the PR, after slice 8.6's four, B31's and B30's.
