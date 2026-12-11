#### 2026-12-11 17:14 UTC · web · web/st2-studio-catalog-archive · PR #99
**Did:** `e2e/editor.spec.ts`'s two creation tests ("a family is created in a category…", "a variant is created in its family…") now check the address after "Brouillon créé" shows, once the page has dropped `?cree=1`, instead of the transient address with it.
**Why:** The page drops `?cree=1` as soon as it mounts (`[id]/flow.tsx`, `history.replaceState`), so a check for it raced: it failed once on `main` at `961c00c` (`ci` 48831187806, job 150145776914, the app lane's PR #98, which touched no Studio file), having passed on `e15aab7`. The status, shown only for `?cree=1`, still proves the creation led there.
**Verified:** `editor.spec.ts` 30 of 30 passed (`--repeat-each=3`); Prettier clean.
**Not verified:** `ci` on this commit (pushed with it).
**Decisions and questions:** The test checks the state the page settles on; nothing the page does changed.
**Next:** `ci` green on this commit, `mergeable_state` and a trial merge, then the founder's card.
