#### 2026-12-29 10:12 UTC · api · api/st6-list-with-price · PR none

**Did:** the two operations of the contract served, and Mes produits with each product's price and count. A save writes the registration, the count by the ledger, the pack's following and the price in one transaction, or nothing. Migration 0106 keeps, for a following a shop's price began, its branch in place of Studio's operator and reason, and refuses one after a stop. A count of 0 marks the registered product unavailable; units received, or a count above 0, put it back. Studio reads who began a following, and when it stopped one.

**Why:** the founder's « Build it, price on every product »: a shop types a price, buyers see it for 24 hours, without waiting for Studio.

**Verified:** in the session, on Postgres: 23 new tests of the page and the save, with six races on real connections; those of the packs, the prices, the stock, the registrations, the requests, the offers, the reservations and Studio's reads of them; the contract's, lint and types; the whole privacy matrix. A fresh reader found six points, all corrected. Three were faults: a count of an archived product that a plan holds failed; two products listed at once could stop one another; a count beside a first listing could be missed. Put back in a scratch copy, each makes its test fail. Measured in the session, on the API without its network: Mes produits with 100 priced products in 50 ms, a save in 33 ms (medians).

**Not verified:** nothing on `dev` before the deploy.

**Decisions and questions:** none new. FQ108 stands: used goods have no price of the day. « Confirmer mes prix » still changes no availability.

**Next:** `ci`, the pull request, the founder's card and the coordinator's go; then the app's pages.
