#### 2026-12-21 10:03 UTC · web · web/st2a-frames-proposals · PR none

**Did:** Slice 6.3a of `docs/plans/stage-2a-web-frames.md` (new section; part 7 split in four, 6.3a to 6.3d), on the mock: handoff 4's part 7 F01 to F11 with R03 and R10 for S02's shop proposals. The head's status and version as badges and "Dernière actualisation" (`app/(studio)/catalogue/[id]/flow.tsx` `ProposalHead`); the product in F01's two lines and rows, as sent in one line (`ProductCard`, `productWords`, `productLine`); each photo in its dashed box (`PhotosCard`); each exchange a folding card with Studio's note in an inset (`catalogue/exchanges.tsx`); the group first with named links (`catalogue/group.tsx`); the decision in one card (`DecidedCard`); the steps' problem over them, F10's note, F11's edge, the variant boxes (`VariantView`, `ProblemPanel`, `ChoiceGroup`); the recorded decision's two columns (`RecordedView`); `app/globals.css`; one key, `catalog.proposal.version`; eleven inventory rows `built`. Also records PR #247's merge (`4305949`) and `main`'s runs on it (`ci`, `web`, `deploy-dev` and `app`, all green).

**Why:** The plan's slice 6: this lane's states rebuilt from handoff 4's frames, the founder's "ok" at 23:42 UTC on 2026-12-20.

**Verified:** Studio typecheck, eslint, copy lint (0 findings), Vitest 1,163 (the review's run); the S02 specs 50 of 50 after the review's fixes; the whole smoke suite 464 of 464 before them and 464 of 464 (11.4 min) after; `pnpm run format:check`; the shots read beside the frames (`/tmp` side-by-sides).

**Not verified:** On `dev` (a decision there can't be undone: the founder's own yes and a `dev` claim). VoiceOver on the exchange's head, a heading inside `summary`. `web`'s and `app`'s runs come with the push.

**Decisions and questions:** Kept differences in the plan's section and each inventory row: the editor in the same window, the photo's box a link, Studio's extra rows and cards, F05's two missing lines, untitled panels where a title would be new words, R10's search kept, the pack in the one-line descriptions, the heading inside `summary`, slice 6.4's operator line. No new words.

**Next:** Push; `ci`, `web` and `app` green; open the PR, assign it, record its number; then the founder's card.
