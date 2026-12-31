#### 2026-12-31 20:10 UTC · web · web/st6-plan-prices · PR none

**Did:** A plan says three prices at most: « Prix de départ », its first price, struck out once the price is below it; the price; « Peut encore baisser à … ». On its public page (W01), its shop's page (W03) and the picture its link shows. « Maximum » is gone from there, and so is the shop's price without the plan, there and on Studio's page of a plan (S06): `starting_xof` is read nowhere. Under « À payer », a plan paid in full whose price has dropped says that the difference comes back. The conditions say « Le prix ne peut pas monter plus haut. ». Fees are said beside what is paid now, and « Frais à part » on the shop's card and in the picture. Studio says « optionnel » for « facultatif ».

**Why:** The founder, 2026-12-31, 19:50 UTC (« there are so many prices and it becomes confusing »; « a partir de 1 is already le prix de depart ») and 19:38 UTC. ADR-106 and T28's new text are in the app lane's pull request. Plan: `docs/plans/stage-6-web-plan-prices.md`.

**Verified:** `apps/site`: 136 unit tests and the whole browser suite, 63 tests; `apps/studio`: the unit tests, and the twelve browser specs that read a changed word, 401 tests; `tsc`, eslint, prettier, the copy lint. The built site against `dev`'s API: the founder's rice plan reads « Prix de départ : 7 500 F » struck out, « 7 000 F prix provisoire », « Peut encore baisser à 6 000 F ». A fresh read, six points, each fixed. Pictures at 390, 320 and 1280 points and at 200 % text.

**Not verified:** `ci`.

**Decisions and questions:** None new: ADR-106 and FQ170, the app lane's. PR #602's and PR #600's merges are recorded in the state.

**Next:** `ci` green, its PR, the founder's approval, then the merge after the app lane's.
