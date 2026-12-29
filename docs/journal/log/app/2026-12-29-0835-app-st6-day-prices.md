#### 2026-12-29 08:35 UTC · app · app/st6-day-prices · PR none

**Did:** Four checks of the app's own tests follow the redesigned cards, two files the last two commits had not run: `apps/mobile/tests/day-guide.test.tsx` reads a pack's line on Le Prix du Jour as « 14 000 F », its hour, then « 1 boutique » (three cases), and `apps/mobile/tests/match-words.test.ts` hears an offer's card in the order it's now drawn: the shop, the product, the total, the facts.

**Why:** ADR-088 moved the lowest price to the top of a pack's card and the total under the product on an offer's card. Nothing in the app was wrong: `ci` of `3e3fb969f` (run 52481406641, job `mobile`) said 4 of 5,690 cases failed, these four, and all of them looked for the cards as they were before.

**Verified:** The 82 cases of the two files pass; types, ESLint and Prettier too. The other 5,686 cases of the app passed in that same `ci` run.

**Not verified:** The emulator's pictures: this push's `app` run.

**Decisions and questions:** None. T73 asks for the same fields in the same order on every card, which the changed case still checks over six states. A correction of the entry of 08:25: it says ten cases of `tests/screens.test.tsx` failed there; it was five.

**Next:** `main` merged in, which holds PR #558 (`10c4bdabd`); the pictures against `main`'s; then the PR and its card.
