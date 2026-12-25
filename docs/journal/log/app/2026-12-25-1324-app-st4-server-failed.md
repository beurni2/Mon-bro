#### 2026-12-25 13:24 UTC · app · app/st4-server-failed · PR none

**Did:** when the server fails while the phone is connected, Espace Pro's pages say « Service indisponible » instead of « Hors connexion ». One rule, `staleOf` (`apps/mobile/src/pro/ProductsFlow.tsx`), stands behind the panel of 21 pages; six of them (a clerk's Boutique, the card, the hours, « Mon dossier », the team, a conversation) said nothing at all then. An article whose history never came shows no history rather than « Rien d'enregistré pour le moment. », under one panel. Recorded PR #392's merge (`b3d1c991d`, 13:14 UTC).

**Why:** found while reading the shop's money pages: « Hors connexion » sent a shop to check a connection that worked (T52), and « Rien d'enregistré » was a fact nobody had (T53). `docs/plans/stage-4-app-shop-money.md`, its last section.

**Verified:** the app's 4,269 tests, `tsc`, ESLint, Prettier and the copy lint, before PR #392's test setting came in (`ci` runs them with it); `tests/server-down.test.tsx` opens 21 pages with the server down, then with nothing arriving, Boutique at each state of its file, and four pages with one read failing alone; five deliberate faults, each caught by its own test. One fresh review before this commit: its points are fixed (the plan's last section).

**Not verified:** a server that really fails, on a phone; the Android screenshots, which this push starts.

**Decisions and questions:** none new; no new word and no new state.

**Next:** `ci` and the `app` run on this commit, the pull request, the shots read against the last run's, its approval, its merge.
