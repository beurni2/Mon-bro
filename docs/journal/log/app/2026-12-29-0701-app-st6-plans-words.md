#### 2026-12-29 07:01 UTC · app · app/st6-plans-words · PR none

**Did:** The fresh review of `6e5f08c5d`, corrected. A price at its highest that can't fall any more (a suspended plan, a plan of one price once its minimum has paid, or while the last payments are checked) says « maximum » beside it, and « Prix maximum » by ear, where it said « prix provisoire » with no maximum near it (`provisional` in `priceOf`, `src/plans/planWords.ts`). With fees, « frais à part » follows it when no other line of the price does. ADR-086, the plan and two comments say that a full plan may still promise a lower price, since who holds a place may pay.

**Why:** T28: a provisional price never stands without its maximum. The sentence that was taken away used to say it in those three cases.

**Verified:** The 487 tests of the plans' pages, Accueil, a participation and the shop's form pass. New ones read the price's lines as they're drawn, on the page and on a card, and hold a lowered price in a suspended plan and while the last payments are checked. Types, ESLint and the copy lint pass.

**Not verified:** The pictures: this push's `app` run. `main`'s runs on `760a68d47`, still going.

**Decisions and questions:** The reviewer noted that a card whose price has come down has four amounts. Kept: without the maximum, it would only say how low the price can go. The founder sees that card in a picture with the approval.

**Next:** `ci`, the pictures against those of `1d4e021`, the PR, then the founder's approval at the head.
