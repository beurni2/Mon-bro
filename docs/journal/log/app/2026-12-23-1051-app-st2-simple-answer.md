#### 2026-12-23 10:51 UTC · app · app/st2-simple-answer · PR #302

**Did:** M06's « Photo 1 · prête à envoyer » and « Retirer » show on Android: the button stands under the photo's line, no longer in its row (`apps/mobile/src/screens/Offers.tsx` `Options`). `tests/screens.test.tsx` "names every control…" refuses a button straight in a row in every Lab state. The plan's « Found by the screenshots » and a `docs/LIMITATIONS.md` row say why.

**Why:** The new Lab state `M06-photo-ou-frais` drew an empty space there, on both `app` runs. In a row, React Native's layout gave the button the whole width and the line none. On `main` since the button's label grows (PR #217, 2026-12-18): a shop couldn't see the photos it had picked.

**Verified:** The same boxes in `yoga-layout` with React Native's settings: 0 points for the line before, the whole line now. The new check fails on `M06-photo-ou-frais` alone with the old row. The whole app suite passes (2,871 tests); TypeScript, ESLint, the copy lint and Prettier pass.

**Not verified:** The line on Android (this push's `app` run), a phone, `dev`.

**Decisions and questions:** None new.

**Next:** Merge `main` in (the api lane's PRs #291 and #298), push once, read the shots, then the approval and the coordinator's go.
