#### 2026-12-24 05:01 UTC · web · web/st2a-redesign-settings · PR none

**Did:** Founder Studio's redesign, slice 7 (`docs/plans/studio-redesign.md`): Réglages. Localities and zones are one table per locality; the switches are one table with the AI's workflows in a second; the team is one table; the AI's models, budget and use are tables and short lists. Every change is a page of its own: what is and what will be, who it touches, the reason, one button and "Annuler", and what was recorded once it's applied. While a change is being sent nothing leads off its page, since leaving would lose the answer; sent again after no answer, it keeps its key. A new switch is made at `/reglages/fonctions/nouveau`, a shop found by name. The styles and components no page uses any more are gone. Records PR #327's merge (2026-12-24, 05:01 UTC, `d15c0cd53`, at `da6bf808e`).

**Why:** The founder's specification puts settings in tables, one change a page, each said once (studio §10, §14.1, FS-13); the founder's go for the rest of Studio, "its all good", at 16:22 UTC on 2026-12-23.

**Verified:** `tsc`, `eslint`, the unit tests (1,178), the copy lint, `format:check`; the browser suite, whole, 522 of 522, on this tree; the pictures read at 1280, 390, 320 and 390 with text at 200 %. Two fresh reviews, of the whole and of the changes made since; every finding fixed or answered in the PR.

**Not verified:** On `dev`, signed in: this session can't sign in. `main`'s runs on `d15c0cd53` were going; `4eadeccab`'s before it, ci 51509770584, web 51509770550 and deploy-dev 51509770552, were green.

**Decisions and questions:** Undoing a change isn't offered where the API always refuses it: paid joins and the AI turned on again outside `dev` (T44, FQ59). No question.

**Next:** `ci` and `web` green, the PR, the founder's card; then slice 8, `web/st2a-redesign-close`: the whole Studio in order (`docs/plans/studio-redesign.md`, section 5).
