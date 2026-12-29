#### 2026-12-29 07:09 UTC · web · web/st6-can-still-fall · PR none

**Did:** A second fresh read's points. « Les conditions du plan » said the sentence too: « Le maximum » is now the amount alone, « 14 000 F CFA pour ce produit. » (`apps/site/strings/buyer.json` `plan.terms.maximum`), as in the app. A comment of `app/plan-price.tsx` `About` says what the code does. Two tests: one price for all below its minimum with fees, and the conditions' new words.

**Why:** The founder asked for the sentence to go, wherever it is.

**Verified:** `apps/site`: 40 browser tests (39 passed, then W01's 13 again once a fixture of mine was corrected), 107 unit tests, `tsc`, eslint, prettier, the copy lint. No string of the site says « jamais plus » any more.

**Not verified:** `ci` and `web` on this commit.

**Decisions and questions:** Left as it is: a price at its highest that can still fall says « prix provisoire » and « Peut encore baisser à … », not that it's the maximum. It's the founder's own ask; the prices below and the conditions say it (T28).

**Next:** `ci` green, the PR, the founder's approval at its head.
