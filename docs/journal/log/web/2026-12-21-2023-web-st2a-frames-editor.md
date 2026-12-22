#### 2026-12-21 20:23 UTC · web · web/st2a-frames-editor · PR none

**Did:** Slice 6.3c of `docs/plans/stage-2a-web-frames.md` (new section), on the mock: handoff 4's part 7 F12 to F14 and F23 to F35 with R11 and R13 for S02's entry editor, publication checks and archiving. A proposal's families as cards and the shop's description shared with the proposal's page (`nouvelle-variante/proposal.tsx`, `catalogue/described.tsx` `DescribedCard`); the variant's kind card, the notices in one panel, locked values dashed beside a padlock, each refusal under its field (`creation-flow.tsx`, `entry-fields.tsx` `KindCard`, `LockedField`); the editor's pictograms, versions as rows and decision card (`[id]/flow.tsx`); the checks' cards with the held entry first, the note kept through "Vérifier à nouveau" (`ChecksView`, `DuplicateCard`, `[id]/steps.ts` `checkAgain`); archiving's reason before a preview, F31's and F32's cards, "Archivage impossible" for an entry archived or never published (`archiver/flow.tsx`, `archiver/page.tsx`); `app/globals.css`; `e2e/helpers.ts` `shoot` moves the pointer off first; three keys lose their date, one unused removed; sixteen inventory rows `built`. Also records PR #253's merge (`defebed`) and `main`'s runs on it (`ci`, `web`, `deploy-dev` and `app`, all green).

**Why:** The plan's slice 6: this lane's states rebuilt from handoff 4's frames, the founder's "ok" at 23:42 UTC on 2026-12-20.

**Verified:** Studio typecheck, eslint, copy lint (0 findings), Vitest 1,164; the changed specs (proposal editor, editor, entries, archive) 52 of 52 before the review; the whole smoke suite 465 of 465 (10.3 min) after the review's fixes; `pnpm run format:check`; each shot read beside its frame (`/tmp` side-by-sides).

**Not verified:** On `dev` (a publication or an archive there can't be undone: the founder's own yes and a `dev` claim). `web`'s and `app`'s runs come with the push.

**Decisions and questions:** Kept differences in the plan's section and each inventory row: the frames' new titles left out, F23 in two steps, "Créer le brouillon" enabled, "Dernière actualisation" not on these pages, the editor's further cards, F33's reason editable while in doubt (a new key with an edited reason, T54), R11's whole family editor, slice 6.4's operator line. No new words.

**Next:** Push; `ci`, `web` and `app` green; open the PR, assign it, record its number; then the founder's card.
