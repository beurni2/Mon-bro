#### 2026-12-23 17:59 UTC · api · api/st2a-instructions · PR none

**Did:** `tests/src/studio/ai-budget.test.ts` expects the two searches' new versions, prompt 4 and response 3, and their time. Recorded the founder's choice of Mistral Small 3.1 24B.

**Why:** `ci` 51394442037 on `5b2fa1c` failed on that test alone, of 1,436: S13's models page shows the versions in use, and the first commit changed them without it.

**Verified:** In the session, on fresh Postgres databases: `studio/ai-budget` 8; the privacy suite's `scanner` 25 and `matrix` 5. No other test or fixture names the versions before (searched).

**Not verified:** `matrix-demand` was still running here at the commit, and `ci` runs it; `ci` on this commit; whether a model follows the new instructions, which only a run on `dev` shows.

**Decisions and questions:** The founder chose « Mistral Small 3.1 » at 17:51 UTC on the card of 17:06, over Gemma 4 and a second test of both. ai §2.2 names Granite 4.0 h-micro first, so the pull request that keeps Mistral alone records it in `docs/DECISIONS.md`.

**Next:** `ci`, the PR, the founder's card, the squash; then the 75 other sentences on `dev` from 00:00 UTC on 2026-12-24, with every lane's merges held; then Mistral on all 750, once the founder has turned on Cloudflare's paid plan.
