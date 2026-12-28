#### 2026-12-28 00:49 UTC · web · web/st6-purchase-cases · PR none

**Did:** Studio reads and handles the two cases that the server will open about a Plan d'offre's purchase (S07), before the contract has them.
- `purchase_not_collected` (FQ135): its shop is asked first, then « Décider » says the one decision and asks for the shop's words and the reason. It's never closed by hand, and ends by itself once the product is handed over or the money goes back.
- `purchase_not_supplied` (FQ140): what the shop said, then a closing with the internal reason alone.
- `apps/studio/src/cases.ts` (`pickCase`, `allowedFor`, `decidedAfter`, `shows`), `src/case-decision.ts`, `assistance/dossiers/[id]/` and its `decider/`; thirteen rows of `design/reference/INVENTORY.md`.
- Records PR #487, merged on 2026-12-28 at 00:42 UTC (`3196735fb`) at `a70cd94d3`, on the founder's card of 00:30 UTC.

**Why:** Studio refuses a case whose kind it doesn't know: its pages must read both before `api/st6-purchase-cases` sends them.

**Verified:** 1678 unit tests; `tsc`, ESLint, Prettier, the copy lint. In a browser, against a copy of the contract with both kinds: 8 tests of these pages, 36 of the other cases; the pictures looked at. **Against the api lane's own prepared server, on one machine,** with made-up shops, buyers and payments (`api/st6-studio` and `api/st6-purchase-cases` as prepared, never `dev`): a purchase its shop can't supply, read and closed; three that nobody collected: one whose shop was asked, answered, then decided, one whose buyer's own case came first, one read by support and by finance. S06 on the same server: the list, a plan running, stopped, resumed, cancelled, awaiting its result with a payment given back (PR #487's case), then successful. One fresh review and a second short read, every finding fixed.

**Not verified:** Those browser tests and pictures aren't in this commit: its contract refuses the examples. They wait in the project's files for the contract's kinds. In them, the shop's money must read « En attente », as the server says while nobody came, and not « Bloqué ». On `dev`: nothing yet, since neither slice is on `main`. A product handed over after its case opened, on the real server. `ci` on this commit.

**Decisions and questions:** « Décider » isn't offered before the shop was asked and answered, or its two days passed: the server would refuse, and the page says what to do instead. The shapes are the api lane's words, confirmed by it on 2026-12-27.

**Next:** `ci` green, the PR, its approval; then tell the api lane.
