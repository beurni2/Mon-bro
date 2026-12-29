#### 2026-12-29 03:16 UTC · app · app/st6-plans-redesign · PR none

**Did:** What two fresh reviews and the first pictures found in the redrawn Plans d'offre, corrected (`docs/plans/stage-6-app-redesign.md`, « Review », lists each): a place that's gone is opened by its own id (`PlansFlow.tsx`), so that leaving a second time shows its cancellation and its refund; « Prix maximum » says « si le plan réussit » only of the first step, « Peut baisser » and « Encore … » only while the price can still fall (`planWords.ts`); the deposit is always on the page, the last hour to collect and « Payer » with its fees at checkout (`joinWords.ts`, `Join.tsx`), and the quote is read again when the last instant to leave passes; the best price is written on its step. An end at midnight said without its hour is the day before. A sixth new Lab state: B16 / Meilleur prix.

**Why:** ADR-086; T4, T28, T33, T34, T41, T48, T51. The web lane's public page says the same words: « Meilleur prix » stays written, as in the founder's text.

**Verified:** the plans' own tests pass (166), as do those of the screens and the Lab (2,028) before the last three small changes; the whole suite runs in `ci`. Types, ESLint, Prettier and the copy lint are clean. The first pictures (`1b03ee4`, `evidence`) read at 390 and 320 points and at 200 % text: nothing cut, nothing under the button at the foot.

**Not verified:** The corrected pages on a screen: this push's `app` run takes them. TalkBack and VoiceOver; a phone. The first push's `ci` failed on the types of `tests/gently.test.tsx` alone, corrected here.

**Decisions and questions:** None new.

**Next:** Read the corrected pictures, show them to the founder, and put five of them where the web lane builds its public page from. Then the product's photos (PR #549) and the server's highest price on `main`, and `main` taken in.
