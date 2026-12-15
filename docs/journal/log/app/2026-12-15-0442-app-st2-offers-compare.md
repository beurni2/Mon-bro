#### 2026-12-15 04:42 UTC · app · app/st2-offers-compare · PR #160

**Did:** Compared the `app` run of `e80ec46` (49454103627) with B09's frames, F03 and F29 to F34 with F61 (`evidence` `app/st2-offers-compare/e80ec46/app/`). At 200 % F33's « Nouveau total » broke in two beside the earlier total, so at large text the two totals now stack (`apps/mobile/src/screens/Compare.tsx` `Changes`, `useStacked`), with a test, `tests/screens.test.tsx` "F33's two totals …", at four widths and text sizes. Noted it on the inventory's B09 / Offre modifiée row and in the plan's "6b: the shots".

**Why:** Text up to 200 % stays whole (T51); the shots are the slice's check against its frames.

**Verified:** The run's first attempt failed when GitHub's emulator went offline at two displays (`docs/LIMITATIONS.md`, 2026-12-11), as said once on PR #160; its one re-run passed. Every B09 state is shot at the three displays and nothing is cut; the other differences are those on their inventory rows. With the old layout the new test fails at 390 points ×2 and 320 points ×1.3; restored, it passes. `pnpm run typecheck`, ESLint and the full `CI=1 npx jest` pass.

**Not verified:** This commit's `ci` and `app` runs.

**Decisions and questions:** None.

**Next:** `ci` and the `app` run of this commit; `mergeable_state` and a trial merge with `main` at `11ea10c`; the founder's card.
