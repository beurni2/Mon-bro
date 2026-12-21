#### 2026-12-21 08:25 UTC · web · web/st2a-frames-vocab · PR none

**Did:** Slice 6.2c of `docs/plans/stage-2a-web-frames.md` (new section), on the mock: handoff 4's part 2 F18 to F27 for S02's vocabulary and indexing. Vocabulaire: the search's field the row's width, each row's "Ouvrir" filling its column, the note in one line with its pictogram centred and no title, F19's cards with the kind as a pair (`app/(studio)/catalogue/vocabulaire/page.tsx`); F21's warning beside "Terme non enregistré" (`app/(studio)/status.tsx` `StatusPanel`'s new `icon`, `term-form.tsx`); F22's history a table of its own (`vocabulaire/[id]/page.tsx`); Indexation: F23's figures from their cards' tops in tighter cards, each job's "Ouvrir" filling its column, F24's cards (`catalogue/indexation/page.tsx`); F27's line in the body's ink (`catalogue/produits/[id]/flow.tsx`); `app/globals.css`; `box()` shared in `e2e/helpers.ts`; eight inventory rows `built` with their differences. Also records PR #244's merge (`06ccffc`) and `main`'s runs on it (`ci`, `web`, `deploy-dev` and `app`, all green).

**Why:** The plan's slice 6: this lane's states rebuilt from handoff 4's frames, the founder's "ok" at 23:42 UTC on 2026-12-20.

**Verified:** Studio typecheck, eslint, copy lint (0 findings), Vitest 1,163; the S02 and S13 specs 77 of 77; the whole smoke suite 464 of 464 before the review's fixes and 464 of 464 (11.2 min) after; the fixed F23 test fails when its rule is removed (built without it); `pnpm run format:check`; the shots read beside the frames (`/tmp` side-by-sides).

**Not verified:** On `dev`: the vocabulary and indexing routes wait for the api lane's slice 6; `web`'s and `app`'s runs come with the push.

**Decisions and questions:** "Accès à la décision" kept where F20, F21, F22 and F25 write "<operator> · <role> · à la confirmation" (Studio doesn't know the operator's name; slice 6.4 takes it up with part 8's 15 frames). Other kept differences in the plan's section and each inventory row. No new words; the vocabulary note's title removed (its sentence says it).

**Next:** Push; `ci`, `web` and `app` green; open the PR, assign it, record its number; then the founder's card.
