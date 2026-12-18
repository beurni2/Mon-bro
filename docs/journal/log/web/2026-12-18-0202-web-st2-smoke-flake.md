#### 2026-12-18 02:02 UTC · web · web/st2-smoke-flake · PR none
**Did:** Recorded PR #194's merge (`8ef9130` at the founder-approved `8230475`, 01:33 UTC) and `main`'s runs on it. Fixed PR #194's flaky smoke test alone, at the coordinator's ask: `apps/studio/e2e/moderation.spec.ts` `press` reads a server action's answer through the route (`route.fetch`, then `route.fulfill`), as `e2e/decisions.spec.ts` `actionAnswer` does, instead of reading the browser's response after the click.

**Why:** On `main` at `8ef9130`, `ci` (50202174399) and `web` (50202174375) failed in `e2e/moderation.spec.ts`, and again on their re-runs, with "response.text: Protocol error (Network.getResponseBody)": the browser drops a streamed answer's body once the page moves on, as "Relire la demande" does. `ci` red skipped `deploy-dev`, so S05 isn't on `dev`, and every lane's run of Studio's smoke tests could fail the same way.

**Verified:** `e2e/moderation.spec.ts` passed three runs in a row (30 of 30, `--repeat-each=3`), and the whole Studio suite with this change on `web/st2-frames` (370 passed); typecheck, ESLint and Prettier on the file.

**Not verified:** `ci` and `web` on this commit.

**Decisions and questions:** A PR of its own, at the coordinator's ask, so `main` goes green without waiting for slice 8's review. No product change; no new FQ or ADR.

**Next:** Push; `ci` and `web` green; open the PR, then its journal-only commit; the founder's card; merge, and watch `main`'s `ci` and `deploy-dev`.
