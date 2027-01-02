#### 2027-01-02 06:22 UTC · api · api/st7-plan-lists · PR none

**Did:** the lists of Plans d'achat (Stage 7, slice 4; `services/api/src/buying-plan-lists.ts`). `listBuyingPlans`: the open ones of the zones asked for, or those for one product, its family or a variant of it, the newest first, the same for everyone and without an account. `listMyBuyingPlans`: somebody's own, open ones first, an ended one for seven days. Migration `0121`, one index on the open plans. Also recorded: PR #630's merge (`aa9fe80`, 06:14 UTC).

**Why:** `docs/plans/stage-7-api.md` section 9; spec §7; B15, B32, Accueil, W04; FQ182, FQ183.

**Verified:** `tests/src/requests/buying-plan-lists.test.ts` (11), the migrations' and the closed tables' tests; the whole privacy step, with the two reads' rows played as each role; `packages/contracts`, types, lint and the copy lint; the apps' tests. Speed in the session: a page of twenty in 11 to 13 ms with 2 000 open plans, the same with 20 000 ended beside them (48 without the index); somebody's own 300 in 17.

**Not verified:** nothing on `dev`: the switch `buying_plans` stays closed there until slice 6. Nobody read the switch again before #630 merged: only Studio's S14 shows it, and no record says anyone opened it.

**Decisions and questions:** a list is ordered by the plans' last moment, which is the newest first since each lasts thirty days to the instant. A plan that ends between two pages of somebody's own may be there twice, never missed; the contract says so.

**Next:** `ci`, the PR, the founder's card. Then slice 5. At 20:59 UTC, read the founder's plan on `dev` and tell the app lane.
