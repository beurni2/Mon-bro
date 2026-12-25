#### 2026-12-24 23:21 UTC · shared · claude/project-thread-2xzh0v · PR none

**Did:** `ci.yml`'s `node` and `postgres` jobs split into ten, side by side (`node`, `mobile`, `web`, `studio-1` to `studio-4`, `database-1`, `database-2`, `privacy`), beside `tools`, `guards` and the last job `ci`. `tools/ci/ci_steps.py`: `PARTS`, `Steps.part` (`web-smoke apps/studio 2`), and `verdict`, which now fails unless the parts together ran each test once. `deploy-dev.yml`: Studio, the site and the probe side by side after the API. Their tests; ADR-074 (proposed).
**Why:** The founder asked for merges as safe but quicker, and chose "Faster tests, earlier merges" on 2026-12-24 at 23:14 UTC. `ci` took 24 of a merge's 34 minutes, and its `node` job had reached 28.9 of its 30.
**Verified:** `ci_steps_test.py` (148) and `deploy_dev_steps_test.py` (41) pass; every other `tools/ci/*_test.py` too, but `BloblessCheckoutTest`, which fails in a session on `main` as well; `actionlint`, `yamllint` and `zizmor` find nothing in the two workflows; `ci_steps.py web-smoke apps/site 1` run in the session: 21 of 21 tests. The lists the parts are checked against: 731 smoke tests in Studio, 119 database test files.
**Not verified:** The new `ci` on GitHub's runners, its times and its counts: this push is its first run. `deploy-dev` runs only on `main`.
**Decisions and questions:** ADR-074, proposed: the founder's approval of the PR decides it.
**Next:** Read this push's `ci` run job by job against `main`'s (51676218161): the counts of tests, then the times; then a fresh review.
