#### 2026-12-22 00:22 UTC · web · web/st2a-frames-photos · PR none

**Did:** Slice 6.3e of `docs/plans/stage-2a-web-frames.md` (new section), on the mock: handoff 4's part 7 F44 to F58 with R04 to R09 and R14 for S02's photo library (`apps/studio/app/(studio)/catalogue/photos/`). The empty library; the upload, its file field in French, an interrupted send that keeps its file (`nouvelle/upload.tsx`); an image in each state, a decision said once (`[id]/page.tsx`); the review, its variants chosen where they're found, a decision someone made first beside the reason typed, a send without an answer that may be that decision, an original asked for again with the form kept (`[id]/decision.tsx`, `original.tsx`); the withdrawal, locked from the press while it has no answer, a refused replacement chosen again, a search over a long list, several entries each with their way on (`[id]/retirer/flow.tsx`, `src/revocation.ts`, `src/photos.ts`). Fifteen inventory rows `built`, three more noted.

**Why:** The plan's slice 6: this lane's states rebuilt from handoff 4's frames, the founder's "ok" at 23:42 UTC on 2026-12-20.

**Verified:** Studio typecheck, eslint, copy lint (0 findings), Vitest 1,166; `e2e/photos.spec.ts` 25 of 25; the whole smoke suite 470 of 470 (10.6 min); `pnpm run format:check`; F44 to F58, R04, R06 and R08 read beside their shots at 1280, R05, R07, R09 and R14 beside theirs at 390, and the shots at 320 and 200 %.

**Not verified:** On `dev` (an approval or a withdrawal there can't be undone: the founder's own yes and a `dev` claim). `ci`'s, `web`'s and `app`'s runs come with the push. F59 isn't built yet: it changes the entry editor PR #256 rebuilds.

**Decisions and questions:** Kept differences in the plan's section and each inventory row. Three new words, F46's and R06's: "Choisir un fichier", "Aucun fichier choisi", "Identifiant ou produit". The founder approved PR #256 at `dd7f3ca` at 00:06 UTC on 2026-12-22.

**Next:** PR #256's squash once `main` at `3efb340` is green; 6.3d's PR; then F59 here, `main` merged in, and this branch's PR after 6.3d's merge.
