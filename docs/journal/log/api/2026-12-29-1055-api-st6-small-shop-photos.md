#### 2026-12-29 10:55 UTC · api · api/st6-small-shop-photos · PR none

**Did:** `StorefrontPhoto` gains an optional `small_url`. The worker makes a public copy as two files, the large one at the photo's next number and the small one, 640 pixels a side at most, at the number after it, puts both, then records them together (migration 0107, `small`). The page names the small one only beside the live copy it was made with. The hourly look completes photos copied before. Two descriptions of the contract now say « Peut encore baisser à … », as the pages do.

**Why:** the app's redrawn shop page shows a shop's own photos, and loaded each at up to 1 200 pixels on a weak connection (T52).

**Verified:** in the session, on Postgres with the fake Storage: `tests/src/counter/storefront-photos.test.ts` (20 tests, three new: a refused small put, a copy from before 0107, what the earlier worker leaves), Studio's verification, M20's photos and the storefront; the contract's, lint and types; the whole privacy matrix, with the new field in both whitelists and its address allowed at that one place. A fresh reader found that the first design, a file of its own name, stayed public when the earlier worker removed a photo, during a deploy or after one is undone; its own number, the reader's proposal, closes it. A second look found a test that chance could fail, corrected. The comparison taken out of the page's read, in a scratch copy, makes its test fail.

**Not verified:** nothing on `dev`: a real photo's small copy is read there after the deploy.

**Decisions and questions:** none new: ADR-056 has an update line, its rules unchanged.

**Next:** `ci`, the pull request, the coordinator's slot after the app's listing pages; then a shop's page read on `dev`.
