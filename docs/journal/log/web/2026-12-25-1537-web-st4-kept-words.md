#### 2026-12-25 15:37 UTC · web · web/st4-kept-words · PR none

**Did:** On a dossier in Studio (S04, S07), kept the words typed for a step the dossier no longer takes. When a colleague acted first, the API refuses the step, the dossier is read again and that step's form goes; its words went with it. They now stand under « Votre texte, non enregistré », each under its field's name, so an internal reason can't be taken for what the shop reads (`apps/studio/app/(studio)/assistance/dossiers/[id]/case-actions.tsx` `LeftWords`). They stay whatever is done next, and also when another step is the one that found the dossier changed. After a send with no answer, the heading is « Votre texte » alone, and the panels for a changed dossier or a refused step say that an earlier send may have been recorded (`ResultPanel`).

**Why:** The small thing left in this lane's list since PR #386; an answer to a shop or a buyer can be long to write again.

**Verified:** `tsc`, `eslint`, the unit tests (1,548), the copy lint, `format:check`; the browser tests of the dossiers (54) and of sending again after no answer (97); the pictures at 1280 and 390. Review: two fresh reviews, the second of what the first corrected; every point corrected or recorded. The first version said the words inside the refusal's panel, unlabelled, and lost them at the next step.

**Not verified:** On `dev`: it takes two people acting on one dossier. PR #401 is on `main` (`c6ec8de0c`): its `ci` (51806864406) on `main` is green, with `migrate` and `deploy-api` of its `deploy-dev` (51806864478); its Studio, site and storage check were still running at this commit.

**Decisions and questions:** Recorded, not corrected: a dossier that can't be read again right after a send shows only that it's unavailable, without the words.

**Next:** `ci` and `web` green, the PR, the coordinator's go; then each money page read against the api lane's server as its slice lands, and `web/st4-gate-b` on `dev`.
