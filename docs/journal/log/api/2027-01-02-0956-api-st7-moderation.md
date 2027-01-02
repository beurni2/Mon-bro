#### 2027-01-02 09:56 UTC · api · api/st7-moderation · PR none

**Did:** a Plan d'achat reported, and what Mon Bro decides (Stage 7, slice 7), with migration `0124`. Anybody signed in but its creator reports a plan (`reportBuyingPlan`, `services/api/src/buying-plan-reports.ts`). Studio lists the plans and the reported ones, reads one, and an administrator keeps it or removes it for good (`services/api/src/studio-buying-plans.ts`). Studio's previews count the open plans that a closed zone, a switch, or an archived or merged product touches, and S06 names the plans an offer answers. Also recorded: PR #637's merge (`aafd0ed`, 09:56 UTC).

**Why:** `docs/plans/stage-7-api.md` sections 2 to 7 and 9; spec §8, §19, §29; B33, S05, S06; FQ186.

**Verified:** `tests/src/requests/buying-plan-reports.test.ts` (13), `tests/src/studio/buying-plans.test.ts` (12), `tests/src/db/buying-plan-reports.test.ts` (7); every test that pins Studio's counts; the whole privacy step, the five operations played as each role; contract, types, lint and the copy lint.

**Not verified:** nothing on `dev`: the switch `buying_plans` is closed there, and nobody has reported anything.

**Decisions and questions:** Studio's version of a plan is one more than its reports and its decisions, all kept for good. Reading a plan in Studio leaves no trace in the audit trail; each decision does. A removed plan's shops' offers go on.

**Next:** `ci`, the PR, the founder's card; then tell the web lane that S05 can be tried on `dev`. At 20:59 UTC, read the founder's plan on `dev` and tell the app lane.
