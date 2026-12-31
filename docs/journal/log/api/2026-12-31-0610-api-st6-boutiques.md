#### 2026-12-31 06:10 UTC · api · api/st6-boutiques · PR none

**Did:** `listStorefronts` (public): the shops of the zones asked whose page guests can open and that take buyers, by public id, name, zone, standing, categories and first photo; those with a price that counts or an open plan first, then by French name. `getPublicStorefront` gains `categories`, `products` and `product_count`: the packs `packsThere` finds, each with its price while one counts. `listMyFavourites` takes `type`, and a shop kept says its categories and first photo. The contract of the news, the visits and the audience, with their mock; their servers come next. A product said available again, or received after its list said it had none, is confirmed too (`confirmed_at`). `categoriesSold`, `publicCopiesOf` and `shopPrice` each hold their rule once. The plan, ADR-099, FQ163, and T16, T62, T66 by the founder's words. Also recorded: PR #591's merge, and « Mes achats » is B24, not B22, in its lines.

**Why:** the founder's « now i want this implemented and make sure it is very simple, easily understandable and navigable ». The app reads a zone's shops once, then searches and filters them on the phone: so the server has no search. A shop writes nothing new: its page comes from its list, its prices and its plans.

**Verified:** in the session, on Postgres: `boutiques` (7, twice), `daily-prices`, `favourites`, `price-checks`, `campaign-reads`, the storefront's and its photos', the lists', the stocks' and the leads' tests; the contract's 2 738; the whole privacy matrix and leak scanner; Studio's and the site's tests. A fresh reader, twice.

**Not verified:** nothing on `dev`; a price said between two statements of one read of the page (`products.ahead`) has no test of its own; the list's speed with thousands of shops isn't measured.

**Decisions and questions:** ADR-099; FQ163 with its defaults: what counts as news, what a page lists, no shop's phone number (the founder, 05:36 UTC).

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; the app lane runs its tests on the branch first. Then `api/st6-boutiques-news`.
