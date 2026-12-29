#### 2026-12-29 08:35 UTC · web · web/st6-picture-words · PR none

**Did:** The picture a messenger shows with a Plan d'offre's link says a price as the app's card does (W01; `apps/site/src/plan-image.ts` `panelOf`, `imageLabel`; `apps/site/strings/buyer.json` `plan.image`). What is paid now leaves it; « Peut encore baisser à … » takes its place while the price can fall. While the price is the most anyone pays its label says so, « Prix maximum, dès 3 acheteurs », and no other line repeats it; once it's lower, « Prix provisoire » and « Maximum · … ». Fees are named apart, « Frais à part », without a sum. Recorded PR #557's merge (`14dfff5d6`).

**Why:** ADR-086 and T28, as PR #558 words it: what is paid now is on the plan's page and at checkout, not on its card. The founder, 2026-12-29: each thing said once, and « peut toujours baisser à … » kept.

**Verified:** `apps/site`: 107 unit tests, `tsc`, eslint, prettier, the copy lint; the 40 browser tests (39 passed, then the picture's 4 once a fixture of mine was corrected). Looked at: the 14 pictures' states that changed, `dev`'s first plan drawn by this branch at 5 and at 7 buyers, amounts of 11 million with fees. A fresh read: its layout point fixed, before the opening with fees and a long date (`long_opening` has fees now).

**Not verified:** `ci`; the picture in WhatsApp itself, on a phone.

**Decisions and questions:** « Prix de départ » stays out of the picture (the plan, section 2).

**Next:** `ci` green, the PR, the founder's approval at its head.
