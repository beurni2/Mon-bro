#### 2026-12-27 21:50 UTC · web · web/st6-plan-words · PR none

**Did:** Studio's pictures and its accessibility check wait until the page is in place.
- `apps/studio/e2e/helpers.ts`: `inPlace`, called by `shoot` and by `accessible`; `navigation.spec.ts` calls it before it measures widths.
- A picture named for a loading page (`…-chargement`) now fails if the page had loaded while it was taken.

**Why:** React sends the parts that come after a page's first hidden, and puts them in place up to 0.3 s later. A test could read their words while the page still showed its loading frame, so a few of about 1,850 pictures showed that frame instead of their state, not always the same ones (`S12-releve-en-cours-390`, `S10-remboursements-aucun-1280`, `S11-versements-aucun-1280` or `S12-differences-aucune-390` in the runs of `3c7162d` and `f07d4c1`). No page of Studio changes.

**Verified:** Of 60 loads of « Remboursements » read at once, 9 still had their part hidden; after the wait, none. A fresh review found that the first version waited for parts not whole yet, so that a loading page's picture showed a loaded one: confirmed on two pictures, and corrected. The six specs with the five loading pictures and the widths, and Studio's whole browser suite: see the pull request.

**Not verified:** `ci` on this commit.

**Decisions and questions:** `ci` failed twice on the branch's first commit, in `privacy`, on `getStudioMoneyHealth`: the test's known fault, which PR #479 corrects. The branch takes `main` once #479 is there.

**Next:** `main` with #479 merged in, `ci` green, the PR, its approval.
