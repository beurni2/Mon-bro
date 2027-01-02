#### 2027-01-02 08:37 UTC · api · api/st7-join-from-plan · PR none

**Did:** paying a shop's offer from a Plan d'achat (Stage 7, slice 6), with migration `0123`, one column. `createCampaignQuote` takes the plan somebody came from: when they're in it and the offer answers it, their zones for that plan count, not Mes zones. A zone they didn't choose there answers `ZONE_NOT_ACCEPTED`, naming it, so that the app can ask to add it (UX13). « Payer » (`joinCampaign`) reads it again, and a zone taken out since asks for another quote (`services/api/src/campaign-join.ts`, `services/api/src/buying-plan-answers.ts`). Also recorded: PR #634's merge (`495063f`, 08:36 UTC).

**Why:** `docs/plans/stage-7-api.md` sections 4 and 9; spec §8, §11, §13; B17, B34; P03, P04, UX13; ADR-111, ADR-112; FQ181.

**Verified:** `tests/src/requests/buying-plan-quotes.test.ts`, `tests/src/db/buying-plan-answers.test.ts`; the joining tests of the Plans d'offre; the whole privacy step, with the quote and « Payer » played as each role from a plan; the matrix has a fifth part, the plans' rows (`tests/src/privacy/matrix-part.ts`), every row still played once, since the fourth had grown to 696 of its 900 seconds in `ci` and read a place's five minutes as they ended, which failed a slow run here; contract, types, lint and the copy lint.

**Not verified:** nothing on `dev`: the switch `buying_plans` is closed there.

**Decisions and questions:** the plan a quote relies on stays with the consent. In every other case the quote is the one without a plan, and nothing tells it (T7).

**Next:** `ci`, the PR, the founder's card; then their yes to open the switch on `dev`. At 20:59 UTC, read the founder's plan on `dev` and tell the app lane. Then slice 7.
