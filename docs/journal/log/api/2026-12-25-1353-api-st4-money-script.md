#### 2026-12-25 13:53 UTC · api · api/st4-money-script · PR none

**Did:** Stage 4's slice 5c (`docs/plans/stage-4-money-script.md`): `dev`'s simulated payment partner, and the script that plays on made-up money what Stage 6 will do. `services/api/src/money/dev-partner.ts`: the partner is there once `SIMULATED_PARTNER_KEY` is, on `dev` alone. `services/api/src/money/simulated-sender.ts`: its messages leave from the worker's process, over HTTP, to our public route. `services/api/src/ops/money.ts` and `tools/ops/src/run.ts`: `ops money --play "open; … | pay; outcome=…"`, eight acts. `ops keys` makes the key when it's missing. `infra/api/fly.toml` says where the messages go (`MONBRO_API_URL`). No migration, no route, no change to the contract. Records PR #395's merge.

**Why:** until `dev` has a partner, nobody can see a payment there; the founder must see B28 and S09 with real rows before Gate B (spec §40, ADR-076).

**Verified:** in the session: `tests/src/money/script.test.ts` 19 of 19, one of them with the API's and the worker's own processes started as on `dev`; the other money tests, the clock's and the ops scripts' 359; the ops tool's unit tests 312; the API's 772; the contract's 2,342; types and lint. 23 planted faults, each caught. An independent review found no way for made-up money to exist outside `dev` and none for the script to say what became of a payment; its eight points are corrected: the schema checked at each run and before the books are kept, a branch named by its public id, each message not taken said in the log, a cap on sums, and words of the plan.

**Not verified:** anything on `dev`: the workflow `ops` offers the script in the next pull request, and the first made-up payment there waits for the founder's own yes.

**Decisions and questions:** none new. What's typed into the script is public with its run, so it takes places and public ids, never a name or a number.

**Next:** `ci`, the PR and its merge; then `api/st4-ops-ci` (a CI-configuration change, under a freeze), `ops keys`, a deployment and `ops money`.
