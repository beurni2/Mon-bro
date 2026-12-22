#### 2026-12-22 01:13 UTC · web · web/st2a-frames-photos · PR none

**Did:** Slice 6.3e's last frame, F59 (S02 / Variante / image), on PR #256's editor. The image field is its card (`apps/studio/app/(studio)/catalogue/produits/[id]/flow.tsx` `ImageChoices`): the version's approved image in a square (`src/photos.ts` `currentImageOf`, its 640 px derivative, which the editor never showed), each choice on one line, the refusal before the helps. An image withdrawn since is said in a panel, no longer a choice and none chosen in its place; "Changements du brouillon" no longer calls it "Approuvée". An image someone else saved meanwhile is said under the field. `photos/photo-choice.tsx` and `photo-square.tsx` serve this field and the withdrawal's page alike. The plan, its inventory row.

**Why:** The plan's slice 6; F59 waited for #256's editor.

**Verified:** Studio typecheck, eslint, copy lint (0 findings), Vitest 1,168; a fresh build and the whole smoke suite 472 of 472 (10.2 min); F59 beside its shots at 1280, and the shots at 390 and 390 at 200 %; the square at 320 points and 200 % text by a test; `pnpm run format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`. A fresh review of this change: no must-fix, five should-fix, all fixed (this branch's state, "F59's own review").

**Not verified:** On `dev`: a draft's image saved there is the founder's or a `dev` claim's. This push's `ci`, `web` and `app`.

**Decisions and questions:** Kept differences in the plan and the inventory row. No new word but "Image retirée" as a title, F59's own and Studio's elsewhere.

**Next:** PR #261's merge, then `main` merged in here and this branch's PR.
