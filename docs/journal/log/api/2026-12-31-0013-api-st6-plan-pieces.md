#### 2026-12-31 00:13 UTC · api · api/st6-plan-pieces · PR none

**Did:** migration `0110`: `max_each` on a plan, `quantity` on a quote and on a place, each one for what's there; the database counts pieces where it counted places, for what's taken, what a plan ends with, what it keeps and what each collects. `previewCampaign` and `createCampaign` take `max_each` and may leave `minimum` out; `createCampaignQuote` takes `quantity`, and may still come without a body; a refusal says how many are left; every plan says `max_each`; a shop and Studio read buyers and pieces apart, and `back_buyers` of a plan that ended without a sale; a payment, a shop's case and a purchase say `quantity`. The guidance reads « à 10 pièces » as « à 10 acheteurs ». ADR-095, FQ160; T28, T31 to T33, T35 to T37, T39 and CLAUDE.md amended; TECH-DESIGN section 9. The app's, Studio's and the site's readers, as their lanes gave them. Also recorded here: the merge of the category requests.

**Why:** the founder, on 30 December at 21:09 UTC: « on bon plan add the option where merchant can choose the quantity each user can purchase […] and the option where a buyer can reserve more than one »; their « Count pieces » and « remove the section minimum » the same evening.

**Verified:** in the session, on Postgres: `tests/src/pro/campaign-pieces.test.ts` (24), `tests/src/db/plan-pieces.test.ts` (9), every plan, payment, refund, payout-read and case test file the change touches; the contract's 2 706 tests; the API's 1 533; the whole privacy matrix and leak scanner on the final version, with places of two pieces planted; the app's 5 826, Studio's 1 770 and the site's 110. Three fresh readers: what they found is corrected, and the PR says each point.

**Not verified:** nothing on `dev`; no app offers several pieces yet.

**Decisions and questions:** FQ160 says what the founder may want to change: fifty pieces at most, the number fixed once paid, and a case that gives back all of a buyer's pieces or none.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then what the app's pages find.
