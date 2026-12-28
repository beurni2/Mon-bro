#### 2026-12-28 06:22 UTC · api · api/st6-close-money · PR none

**Did:** the matrix's world now says where Studio's finance and administration read a sale once its plan was decided: `listStudioHeldSales` (S11), by its payment's id and its order (`tests/src/privacy/world.ts` `plantPlaces`). The partner's own reference is a value of its own there, still read in one payment's page alone. `tests/src/pro/campaign-money.test.ts` reads that list as finance too: nothing before the worker comes, then the sale, waiting, with the shop's share. The server doesn't change. Recorded: `main`'s runs at `4e999aa` passed.

**Why:** `ci` 52235773776 stopped in `privacy`, on that list as finance and as administration. Since 0092 a counted place's order has its final price, so it's a sale nobody has collected, and it waits there as a reservation's sale does (T42). The list is right; the values planted in the world were marked before there was such a sale. The whitelists of fields don't change.

**Verified:** in the session: the whole privacy step (`tests/src/privacy/`, six files) and `campaign-money.test.ts` on this tree, types, lint and format. A fresh reader read this change by itself: the list is right, the marking is as narrow as a reservation's. It saw an older gap too: no row of the matrix opens a plan's payment by itself in Studio (`getStudioPayment`); a later slice adds it.

**Not verified:** on `dev`: « Paid joins » stays off there until 7d.

**Decisions and questions:** none new. For the slices after this one, the whole privacy step runs in the session before the push, not only the rows of the operations they touch.

**Next:** `ci`, the pull request, its merge on the founder's card and the coordinator's go; then what ends a purchase with its money (`api/st6-purchase-ends`).
