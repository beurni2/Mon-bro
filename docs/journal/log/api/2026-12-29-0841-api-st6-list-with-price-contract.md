#### 2026-12-29 08:41 UTC · api · api/st6-list-with-price-contract · PR none

**Did:** two operations declared: `getBranchProduct`, one product for its page with its price, its count and every version, and `saveBranchProduct`, the registration, the price and the count in one save. `listBranchProducts` answers `BranchListedProductPage`; Studio's list keeps `BranchProductPage`. `StudioDailyPack` gains `followed_by` and `stopped_at`. Examples of each state, the plan, ADR-090, and T2's sentence on what confirms a price.

**Why:** a shop registered a product on one page, waited for Studio to follow it, priced it on a second and counted it on a third. The founder chose the app's shorter way, with a price on every product.

**Verified:** in the session: the contract's tests, the server's whitelists against it, lint and types; the app's 108 tests of its shapes and products, the public site's, and Studio's 1,738 on the examples. One of Studio's failed once beside others and passed seven times alone: it reads the order of two calls made together, and nothing here touches it.

**Not verified:** no server answers either operation yet: each is a path the API doesn't serve. The list has neither price nor count until then.

**Decisions and questions:** ADR-090. A generic product whose name doesn't say its grade can be priced once published: said in the ADR, and to the founder on the server's card. A used one still has no price of the day (FQ108).

**Next:** `ci`, the pull request, the founder's card and the coordinator's go; then the server.
