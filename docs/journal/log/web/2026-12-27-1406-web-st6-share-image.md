#### 2026-12-27 14:06 UTC · web · web/st6-share-image · PR #463

**Did:** The words a messenger shows under a plan's link say that no money is real, while none is: « Simulation — aucun argent réel. Plan d’offre : plus il y a d’acheteurs, moins chacun paie. » (`apps/site/app/plan-offre/[public_id]/page.tsx` `generateMetadata`, `strings/buyer.json` `plan.descriptionSimulated`). The page and the picture said it already.

**Why:** T44. The app lane's review of « Partager » noted that a message is where people read a plan first.

**Verified:** `e2e/plan.spec.ts`, 11 tests: the description with a simulated plan, and without the words when the money is real. `tsc`, ESLint, Prettier, the copy lint.

**Not verified:** `ci` on this commit; in WhatsApp itself, once a plan is on `dev`.

**Decisions and questions:** None.

**Next:** `main` merged in, `ci` green, the founder's card at the new head.
