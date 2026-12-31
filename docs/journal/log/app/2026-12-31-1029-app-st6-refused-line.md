#### 2026-12-31 10:29 UTC · app · app/st6-refused-line · PR none

**Did:** when a press refuses a text, number, phone or code field, the page moves no more than it takes to show the field whole, its error included, above the button; it looks again each time the keyboard takes room, until the person scrolls or goes to another field (`apps/mobile/src/ui/a11y.ts` `InView`, `src/ui/Screen.tsx` `show` and `useSought`, the four fields, `src/ui/Sheet.tsx`). A text the server alone refuses takes the focus on « Photo et présentation » and on a product's page (`src/pro/PresentationFlow.tsx`, `src/pro/ProductPageFlow.tsx`). PR #601 merged as `7cdc1a4be` at 10:09 UTC with the coordinator's go, within the hours the founder gave at 08:57; on `main`, `ci` 52945513701, `migrate` and `deploy-api` passed, and the founder has the link.

**Why:** ux §03 asks that the first invalid field be focused and its error announced, and ux §02 that the bar under a page respect the keyboard and large text. On the pictures at 320 by 640 points, the red field showed and the line saying why stayed under the button.

**Verified:** 317 tests pass, every suite of the pages with a refused field that the session ran. Types, ESLint and Prettier pass. Each of fifteen parts of the change taken out in turn failed a test. Looked at in the session at 320 points: the error of « Photo et présentation » now stands above the button, « Que cherches-tu ? » doesn't move. A fresh reviewer's ten findings are answered in the plan.

**Not verified:** on a phone, with its own keyboard: neither the session nor the emulator's pictures show one. The emulator's pictures, to come with this push.

**Decisions and questions:** None. The forms that don't count their presses keep what they had (`docs/plans/stage-6-app-refused-field.md`).

**Next:** `ci` and the `app` run on this commit, the PR, its pictures read against `app/st6-shop-presentation/bd4d755/app/`, the go for the merge.
