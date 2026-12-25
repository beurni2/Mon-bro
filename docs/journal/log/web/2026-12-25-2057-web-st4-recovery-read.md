#### 2026-12-25 20:57 UTC · web · web/st4-recovery-read · PR none

**Did:** Read a payment the partner took back and Studio's proofs (S07, S09) against `api/st4-recovery` (`a5b87ba2d`), and corrected four things. A payment's page leads to the case the server opened about its money (`recovery_case`; `src/payments.ts`, `finances/case-about.tsx`), beside the buyer's. That case says « L'acheteur ne lit pas ce dossier. », where it said « ouvert par l'équipe » of one nobody on the team opened (`case-actions.tsx` `unread`). A PDF among the proofs is named as a file to save, no longer as one that opens in a tab, and until when a list's links work is said once under it (`files.tsx` `LinksUntil`). On « Décider », the sentence that sends to the shop first names the choice that's missing, « Pas fourni comme convenu », since nothing may be left to give back.

**Why:** Slice 7g of `docs/plans/stage-4-web.md`: the contract's mock hides what the server really sends.

**Verified:** On one machine, never `dev`: that branch's API and worker with migration 0064 on Postgres, Studio built with this change, and a stand-in for Storage. Made-up payments taken back before the price, after it with a refund on its way, after the handover, beside a customer's report, and a second debit already given back: each case opened, ended by itself or went on, with its order ended or kept; the queue, its filter and « À traiter » for finance too; the customer's report asked, heard and decided with nothing left to give. A photo and a PDF joined by an administrator and by support, a broken PDF refused; support given no link, finance and administration given theirs, the PDF as a download. 1,552 unit tests; 107 browser tests of the dossiers, « Décider », the corrections, Paiements and the fixtures against the contract. A fresh review: no untrue sentence and no leak; two fixtures the server could never send, corrected, and three comments.

**Not verified:** On `dev`. Against the server: two operators at once, a link past its hour, a recovery that the worker ends after a refund came back. PR #409 is on `main` (`358dde527`): its `ci` (51844547420) and every job of its `deploy-dev` (51844547479) on `main` are green.

**Decisions and questions:** None. Asked of the api lane, no hurry: the words the shop received when a recovery ends by itself, which Studio can't read.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go; then the api lane's payout accounts and payouts read the same way.
