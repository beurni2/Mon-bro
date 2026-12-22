#### 2026-12-21 23:26 UTC · web · web/st2a-frames-schemas · PR none

**Did:** Slice 6.3d of `docs/plans/stage-2a-web-frames.md` (new section), on the mock: handoff 4's part 7 F36 to F43 with R12 for S02's category schemas and shop types. The draft's editor (`schemas/[id]/brouillon/editor.tsx`): attributes two a row, what the published version fixes dashed beside a padlock, each refusal right under its box, a draft changed meanwhile as pairs (`src/schemas.ts` `schemaPairs`) beside the choice. The publication (`publish-flow.tsx`): with no draft left, the reason kept to read and the focus on what happened, after VERSION_CONFLICT too, which is what the API answers there. A new category, the empty tree and a new shop type laid out as F41 to F43; "Type créé" beside its tick; "Dernière actualisation" on the schemas' and types' pages. S13 / Catalogue et demande says, at zero reported requests, that shops can't send that report from the app yet. Eight inventory rows `built`, three more noted.

**Why:** The plan's slice 6: this lane's states rebuilt from handoff 4's frames, the founder's "ok" at 23:42 UTC on 2026-12-20. S13's line was agreed with the api lane at 22:08 UTC on 2026-12-21, ahead of its `api/st2a-studio-demand`.

**Verified:** Studio typecheck, eslint, copy lint (0 findings), Vitest 1,169; the changed specs (schemas, shop types, photos) 37 of 37 after the review's fixes; the whole smoke suite 465 of 465 (9.8 min); `pnpm run format:check`; F36 to F43 and R12 read beside their shots at 1280, and the shots at 390, 320 and 200 %.

**Not verified:** On `dev` (a category created or a schema published there can't be undone: the founder's own yes and a `dev` claim). `ci`'s, `web`'s and `app`'s runs come with the push.

**Decisions and questions:** Kept differences in the plan's section and each inventory row. One new sentence, S13's: "Les boutiques ne peuvent pas encore envoyer ce signalement depuis l’application." The photos (F44 to F59, R04 to R09, R14) become slice 6.3e.

**Next:** `ci`, `web` and `app` green on the push; once PR #256 is merged, merge `main` in, record that merge, open this branch's PR, assign it, record its number; then the founder's card.
