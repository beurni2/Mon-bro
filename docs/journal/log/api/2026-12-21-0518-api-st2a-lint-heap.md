#### 2026-12-21 05:18 UTC · api · api/st2a-lint-heap · PR none

**Did:** Recorded PR #242's merge (`c7678cf`, 04:43 UTC, at the founder-approved `08d0155`, whose card approved ADR-064). On `main` its `ci` run 50730102480 failed at lint, and again on its one re-run: eslint ran out of Node's default heap (about 4 GB) on GitHub's runner, so `deploy-dev` 50730102317 stopped at its wait for `ci` and 0041 isn't on `dev` yet. The root `lint` script now gives eslint 8 GB (`package.json`: `NODE_OPTIONS=--max-old-space-size=8192 eslint .`). `docs/LIMITATIONS.md` gains the row.

**Why:** eslint lints every workspace's TypeScript program with type information in one process. PR #242's tests and the web lane's PR #241 together took its live heap past 4 GB (4.04 GB, then 4.06 GB, when it failed). PR #242's own `ci` passed lint on its merge with `main` before PR #241. Every lane's `main` `ci` is red at lint until this lands.

**Verified:** In the session, on `main`'s tree at `c7678cf` (the session's own `NODE_OPTIONS` gives Node 8 GB, which is why no session saw it): eslint's heap peaked at 4.9 GB with 8 GB to use, and passed with a 4.1 GB limit (`--max-old-space-size=4096`) only just; `pnpm run lint` with the session's `NODE_OPTIONS` taken away, the script's 8 GB alone, passes (exit 0, 171 s). `format:check`, `journal_check.py --branch` and `--all`, guards 1 and 3.

**Not verified:** `ci` on this branch.

**Decisions and questions:** None: no lint rule or file is left out; past 8 GB the lint splits by workspace (the limitation's row).

**Next:** Push, `ci`, the PR and the founder's card, first of any lane's; after its merge, 0041 on `dev`, `ops storage` under the `dev` claim, `ops supabase-probe`, then the app lane told through the coordinator.
