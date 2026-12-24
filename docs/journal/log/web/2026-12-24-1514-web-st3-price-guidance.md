#### 2026-12-24 15:14 UTC · web · web/st3-price-guidance · PR none

**Did:** The words of Le Prix du Jour's guidance in Studio, before the API's part (`docs/plans/stage-3-web-price-guidance.md`, section 1): the switch `ai_price_guidance` (« Guidage du Prix du Jour », what stops and what stays without it), not offered in Fonctions yet, and the mode `daily_price_search` (« Le Prix du Jour ») in Usage IA and Modèles et consignes. An AI workflow is told by its key's « ai_ ». Records PR #345's merge (2026-12-24, 15:12 UTC, `91a732039`, at `df7aaf937`).

**Why:** The api lane's slice 11 adds both to the contract's lists, which Studio types its pages on: without their words, `ci` would fail on its pull request (asked at 13:49 UTC on 2026-12-24).

**Verified:** `tsc`, `eslint`, the unit tests (1,236), the copy lint, `format:check`; the browser specs of the AI pages and of Fonctions (65 of 65). With the contract's two lists and its example widened by hand, as the API's part may, `tsc`, the unit tests and the AI pages' specs pass too; without this branch, `tsc` fails there in five files. One fresh review; every finding fixed or answered.

**Not verified:** Its runs on `main` were going when this branch was committed. The switch itself: the API doesn't know it yet.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go; then tell the api lane.
