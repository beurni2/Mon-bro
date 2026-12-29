#### 2026-12-29 08:24 UTC · app · app/st6-day-prices · PR none

**Did:** One fresh review of the branch at `26f05b014`: one must fix, five worth fixing, three notes. All corrected.

- **A sum stays on its line at large text.** On B11's and B09's cards and on an offer's page it's a size smaller when the text is large for the screen, as on the money pages, with the room Android needs after it (`apps/mobile/src/screens/Daily.tsx`, `Compare.tsx`).
- **B09's cards are heard in the order they're read:** shop, product, total, facts (`cardOf` in `src/requests/matchWords.ts`).
- **Tests:** a card that says « Réserver » looks like one that says « Voir la boutique », its button too; two packs to a row, the last one alone, a line each at large text; an offer's photo opened, with its kind.
- **Words:** the plan and ADR-088 say what changed and what the larger photos cost; two comments; the inventory's counts; the progress file.

**Why:** At 360 points and 200 % text « 14 000 F CFA » broke inside « CFA » (T51). The entry of 08:10 said nothing was cut: that was so of the names and buttons read then, not of this.

**Verified:** The tests of the pages touched and of their neighbours pass (daily, compare, reserve-price, product-photos, last-word, home-prices). Types, ESLint, Prettier and the copy lint pass. At 360 and 390 points and 200 % text, in the session's browser, « 5 600 F CFA » and « 125 000 F CFA » stay whole on B11, B09 and an offer's page.

**Not verified:** The emulator's pictures of this version: this push's `app` run. Real photos on a slow connection. TalkBack and VoiceOver.

**Decisions and questions:** The founder chose « Build it, price on every product » at 08:15 UTC for how a shop lists its products: 3 pages in place of 9. ADR-089 is reserved for it; it gets its own branch and plan.

**Next:** The founder's word on the pictures sent at 08:09 UTC; `main` merged in after PR #558; the PR and its card.
