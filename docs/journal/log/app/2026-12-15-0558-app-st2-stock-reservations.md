#### 2026-12-15 05:58 UTC · app · app/st2-stock-reservations · PR none

**Did:** Fixed the four should-fix points of the fresh subagent's review of `4031a13` (no must-fix). `apps/mobile/src/api/catalog.ts` `ownMovement` keeps `display_name` only when `recorded_by.source` is "branch", as the contract says it comes, so a name on a reservation's movement never reaches the screen or the phone's cache (T9, FQ48). `tests/catalog.test.tsx`'s reservation test plants a name on both movements and checks it is neither shown nor saved. `docs/QUESTIONS.md` FQ34 gains the three new words. `fixtures/lab.ts` adds a hold and its release to the Lab's history (`M11-historique`), and `src/lab/registry.tsx` leaves out a note a movement lacks; the inventory's M11 / Historique row notes them, built from components.

**Why:** The review's points: movements are kept in the persisted cache, so the whitelist must hold there too; the words need a record where the founder can answer them; and the shots should show the rows the founder will see.

**Verified:** `pnpm run typecheck`, `npx eslint .` and the copy lint are clean; `CI=1 npx jest` passes in full (51 suites, 1 445 tests). New test `tests/screens.test.tsx` "a reservation's hold and release read their own words, the units held or freed unsigned, by Mon Bro (FQ48)". With `ownMovement`'s check undone, the planted name is found in the saved cache and the catalog test fails; with the Lab's two rows removed, the screens test fails.

**Not verified:** This commit's `ci` and the `app` run's `M11-historique` shots; the movements on `dev` (the api lane's slice 5 isn't there yet).

**Decisions and questions:** Two nits answered, not changed: the shape check doesn't tie `reserve` and `release` to `source` "reservation", since a shop's own cancel may one day record a release; « Mon Bro » beside Studio's « Équipe Mon Bro » stays FQ34's default. The release is drawn as a lapsed hold.

**Next:** `ci` and the shots; the PR and its number to the api lane; the founder's card.
