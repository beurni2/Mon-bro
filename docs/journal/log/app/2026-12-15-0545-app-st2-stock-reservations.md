#### 2026-12-15 05:45 UTC · app · app/st2-stock-reservations · PR none

**Did:** M11's history now reads the two stock movements the api lane's slice 5 adds. `reserve` takes units from free into reserved and `release` puts them back; neither moves a unit on hand, and both are recorded by `source` "reservation" alone. `apps/mobile/src/api/shapes.ts` `isStockMovement` accepts them. `src/api/catalog.ts` `OwnMovement` keeps the two reasons, the source and `reserved_delta`. `src/pro/catalogWords.ts` says them: « Réservation d’un acheteur » and « Réservation libérée », the units held or released (« 2 unités », never « +0 unités »), and « Mon Bro » as who recorded them. The Lab's two movements carry `reserved_delta`. Recorded PR #157's merge and `main`'s runs, the api lane's PRs #158, #159 and #161, and PR #160 open.

**Why:** The api lane's relays of 04:45, 05:30 and 05:39 UTC: on `api/st2-reservations` (`619ec3f`) the root typecheck fails only in `apps/mobile` (`src/api/catalog.ts` `ownMovement`, `src/pro/catalogWords.ts` `movementWord`), and an M11 history holding a reservation would stop reading. Its slice 5 merges only after this.

**Verified:** `pnpm run typecheck`, `npx eslint .` and the copy lint are clean, and `CI=1 npx jest` passes in full. New tests: `tests/catalog.test.tsx` "a reservation's hold and release read in the history by their own words, naming no one (FQ48)" and `tests/api-shapes.test.ts` (both reasons with `source` "reservation" accepted, a source "buyer" refused). With `recordedBy`'s new case, the units' new case, the reasons or the source undone, each fails.

**Not verified:** This commit's `ci`; the movements on `dev` (the api lane's slice 5 isn't there yet).

**Decisions and questions:** The words are FQ34's default, since no spec names these movements: « Réservation d’un acheteur », « Réservation libérée », and « Mon Bro » as recorder, never a person (FQ48). No Lab state is added: no frame draws these movements; they go in the next handoff's list.

**Next:** `ci`; the PR and its number to the api lane; the founder's card.
