#### 2026-12-31 20:10 UTC · api · api/st6-first-price · PR none

**Did:** `starting_xof` leaves every answer (`campaign-view.ts`, `campaign-drafts.ts`, the projections and the scanner's lists); a draft's is judged by nothing and kept by nothing (`campaign-terms.ts`, `branch-campaigns.ts`). A shop's « prix de départ », « prix initial », « prix du début » are its price from one piece (`ai/campaign.ts`). ADR-107 undoes ADR-087; FQ154 has the founder's new answer; the audit rows of ADR-087 say so.

**Why:** the founder's words of 19:50 UTC on 31 December, with a picture of a plan's four amounts: « there are so many prices and it becomes confusing », and « remove the prix de depart cause a partir de 1 is already le prix de depart ». What the pages show is the app's and the web's (ADR-106).

**Verified:** in the session, on Postgres: `campaign-reads`, `campaign-drafts`, `studio-campaigns`, `campaigns`, `campaign-guidance`, `campaign-page`; the terms' and the words' unit tests; the contract's; the whole privacy matrix and leak scanner; the three apps' unit tests and types. A fresh reviewer found no leak and no fault in a publication; what it found is done: a price « sans le plan » read as the first when a sign stood between, « une mise de départ » read as a price, and sentences of the ADR, the plan and the contract made exact.

**Not verified:** nothing on `dev`. No case of the paid evaluation says « prix de départ », so how a live model quotes it isn't measured.

**Decisions and questions:** ADR-107; FQ154 answered again by the founder.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then the lanes.
