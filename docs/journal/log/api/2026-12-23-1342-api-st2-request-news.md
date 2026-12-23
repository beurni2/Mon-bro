#### 2026-12-23 13:42 UTC · api · api/st2-request-news · PR none

**Did:** Recorded PR #305's merge and PR #303's runs on `main`; ADR-069's heading says approved, as the founder did with PR #296. « Recherches » can say what's new on a request (B08 / Nouvelle offre, F21). `IntentSummary.news`, optional: the offers the buyer could reserve now at a version they haven't had, how many of them revised, the shops' messages they haven't had, and the one branch or thread they are from (`services/api/src/news.ts` `newsOf`, read by `listMyIntents`). `markIntentSeen` (`POST /v1/intents/{intent_id}/seen`): the buyer's app names the offers and the newest shop's message its page showed. Migration 0048: `app.offer_seen` and `app.thread_seen`. ADR-068: their place in T24's order. The plan is `docs/plans/stage-2-request-news.md`.

**Why:** Spec §3 lists "unread offers" in Recherches, and F21 draws a new offer and a new message apart. Promised to the app lane on 2026-12-22; the shapes agreed with it on 2026-12-23, and confirmed at 02:07 UTC once the founder had asked for a simpler app.

**Verified:** On fresh Postgres databases, on `main` at `ca674ee`: `requests/news`, the offers', threads' and purchases' files 113, `requests`, `leads` and `moderation` 76; the privacy `matrix`, `matrix-demand` and `scanner` 31. On `main` with PR #305: the contract's 1,650 tests, the app's `api-shapes` 40, types of `services/api`, `tests` and `apps/studio`. The API's 592 unit tests, ESLint on the changed files, the formatting. Three fresh reviews before this commit.

**Not verified:** `ci` on this commit; nothing on `dev`.

**Decisions and questions:** ADR-068, proposed: approving this PR approves it. The page names what it showed rather than a time, so nothing sent in the same instant is missed (T1). A read never marks: a page fetched ahead or kept offline would. An offer that was above the budget counts as new, never as revised, and a repeat of the command reads the counts anew instead of its stored answer, which could name a shop whose offer has since gone above the budget (T8). Shops are never told that something was read.

**Next:** Push, `ci`, the PR, the founder's card, the squash, and a word to the app lane once it's on `dev`. Then the three models' run.
