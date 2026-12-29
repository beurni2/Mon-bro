#### 2026-12-29 22:26 UTC · web · web/st6-no-reference · PR none

**Did:** Studio no longer asks a branded product for « Référence fabricant » (S02, FQ158), on « Ajouter un produit » and in a draft's editor. Without one, publishing asks « Poids ou volume », or « Ni poids ni volume » (`apps/studio/src/new-product.ts` `sizeAsked`, `lacking`; `nouveau/add-product.tsx`); a draft says what its category requires (`src/entry-form.ts` `changeBody`); « Vérifier avant publication » says when its prices won't be compared (`[id]/publication.tsx`). « Contenance » reads « Poids ou volume » everywhere. Two sets of sentences written on Studio's server alone left the browser's file (`src/entry-changes.ts`, `src/correction-lines.ts`), so that the page stays under its 206 KB. Records PR #576's merge and the reading of both plans' public pages on `dev`.

**Why:** The founder's yes of 2026-12-29 (20:21 UTC): soap and sugar have a brand and no reference, and were given made-up ones. Le Prix du Jour compares prices by the reference or by the weight or volume (cat §2.2, §9.1), and a published pack never changes (T64), so one of the two is asked before the first publication. Plan: `docs/plans/studio-photos-and-search.md`, section 6.

**Verified:** `apps/studio`: 1,749 unit tests, `tsc`, eslint, prettier, the copy lint; the whole browser suite, on the contract's mock; the pictures of both pages at 1280 and 390. A fresh subagent’s ten points, then the eight of a second, short read, answered (the PR table).

**Not verified:** `ci`. The page on `dev`, which needs the founder's sign-in, and the api lane's PR #579 there.

**Decisions and questions:** FQ158, answered. No new one. Expectations changed on purpose: the words on two products alike (`entries.spec.ts`), « Nom, marque, référence ou code-barres », and « Poids ou volume ».

**Next:** `ci` green, its PR; its merge once the server's part (PR #579) is on `dev`.
