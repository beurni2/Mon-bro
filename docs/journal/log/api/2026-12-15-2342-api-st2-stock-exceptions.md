#### 2026-12-15 23:42 UTC · api · api/st2-stock-exceptions · PR none

**Did:** Answered three fresh reviews of `b67f42f` (no blocker). An exception's snapshot now names exactly the reservations its line held when it opened, decided by the line's versions (`app.held_when`), and nothing joins a closed one's; `move` fails unless it closes exactly one exception; M11 keeps an archived variant's line while it promises units; `previewReservation` reads its free units in one statement (`freeOn`); the contract's STOCK_CONFLICT and `stock_exception` words; the privacy matrix uncovers and covers the first branch's line, so the scanner reads both new fields; FQ86; tests for each (section 4's row).

**Why:** the PR loop (`docs/GITHUB.md`): every finding fixed or answered before the PR opens.

**Verified:** in the session against Docker's Postgres 17.11, on a fresh database: every DB test (70 files, 985); the privacy suite (53), and failing on `uncovered_delta` and `counts_after.uncovered` once both were taken off the scanner's whitelist; `services/api` 229 unit tests; `packages/contracts` 1336 and its OpenAPI check; root `pnpm run typecheck` and `pnpm run lint`; the copy lint.

**Not verified:** `ci` on this commit; anything of 0028 on `dev`.

**Decisions and questions:** FQ86 (reserved by the coordinator, 2026-12-15): how a shortfall under reservations settles; its default is what's built (covered first, every reservation of the line flagged, no event yet), T23's "otherwise to free stock" read as once the line is covered. The time of an exception's opening can't decide its snapshot, since two commands may share an instant (the session's fake clock showed it); the line's versions decide. The exception's row is written only under its line's lock, so it takes no place in T24's order (no ADR).

**Next:** `ci`; open the PR, naming the app lane and FQ86; the founder's card after the app lane's PR #166 merges.
