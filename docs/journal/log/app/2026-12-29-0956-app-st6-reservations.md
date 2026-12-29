#### 2026-12-29 09:56 UTC · app · app/st6-reservations · PR none

**Did:** A reservation, its pickup and a shop's page follow the founder's design rules (B22, B23, B31; `docs/plans/stage-6-app-reservations.md`). The product's photo stands beside its name, « À payer au retrait » is large on the pale green ground, the shop's card opens its page as a whole, the last day is in bold, and the code is centred. A reservation that's over says so alone at the head of its page. In « Mes réservations » and on Accueil the whole card opens the reservation. A shop's page starts with its own public photos, and its prices are the cards of Le Prix du Jour, each with « Comparer ». The last of an odd number of cards on B10 is as wide as the others. PR #560 is recorded on `main` as `bc6ca9277`.

**Why:** The founder chose « Build from your two mockups » for the next pages (ADR-088, part 3 of `docs/plans/stage-6-app-photos-first.md`).

**Verified:** 2,715 tests of the 24 suites these pages touch pass. `tests/screens.test.tsx` draws every Lab state of these pages. Drawn in the session at 390 and 320 points and at 200 % text, and read. Types, ESLint, Prettier and the copy lint are clean. One fresh review of the working tree: nothing must be fixed, seven points worth fixing, each corrected or named in the plan. On `main`, for `bc6ca9277`, `ci` 52491195573 and `deploy-dev` 52491195527 passed.

**Not verified:** The emulator's pictures; real photos on a phone; TalkBack and VoiceOver; `main`'s `app` run 52491195552, still going.

**Decisions and questions:** None new. T48 names the short « 14 500 F » for a Plan d'offre alone, and Le Prix du Jour's cards write it since ADR-086 and ADR-088: a rulebook pull request is to follow, with the founder's yes.

**Next:** `ci`, the pull request, and the pictures against `main`'s. Then `app/st6-listing`, once the api lane's PR #561 is on `main`.
