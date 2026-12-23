#### 2026-12-23 07:19 UTC · web · web/st2a-redesign-shell · PR none

**Did:** Founder Studio's redesign, slice 1 (`docs/plans/studio-redesign.md`). The menu's five areas (À traiter, Catalogue, Boutiques, Assistance, Réglages), each page shown only to a role that may read it (`apps/studio/src/areas.ts`); one order for every page, an area's pages or the way back above the title; one drawer on a phone. À traiter (`/a-traiter`): one line per queue the operator may open, with its count and one way in. Every address moved, the old ones leading to the new with their query (`src/old-addresses.ts`). The base styles: sections parted by a rule, boxes only for fields, buttons and messages. Records PR #293's merge (07:19 UTC, `d360f3c9d`).

**Why:** The founder found Studio "overly designed and very confusing" (01:25 UTC on 2026-12-23) and chose to build from their specification (ADR-066).

**Verified:** `tsc`, `eslint`, the unit tests, the copy lint, `format:check`; the browser suite, whole, on slices 1 and 2 together (493) and on 1 to 3 (490 of 490, slice 3 having rewritten the shops’ files’ tests); the pictures read at 1280, 390, 320 and 390 with text at 200 %. À traiter at 1280 points: 800 high for 997, 14 controls for 20, no box for 14, 90 words for 119. A fresh review, every finding fixed but the redirects' own headers, answered in the PR. `main` at `248c7ae` (PR #296), before that merge: `ci` (51269960809) and `deploy-dev` (51269960876) green.

**Not verified:** `main`'s runs on `d360f3c9d` (`ci` 51274679849, `deploy-dev` 51274679835), still running; `web` didn't run there, since it changed documents only. On `dev`, signed in: this session can't sign in. The insides of Assistance, Catalogue, Boutiques and Réglages keep their old layout until their slices.

**Decisions and questions:** No switch between the two menus, and the finance role stops seeing three market counts (both approved with PR #293).

**Next:** `ci` and `web` green, the PR, the founder's card; then slice 2.
