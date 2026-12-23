#### 2026-12-23 17:55 UTC · web · web/st2a-redesign-products · PR none

**Did:** Founder Studio's redesign, slice 4 (`docs/plans/studio-redesign.md`): Produits (`/catalogue/produits`). The list is a table with a search, two filters and one link a row. A product is read first, each fact once, its actions beside it, one first; its form is a page of its own (`/modifier`). Publishing says what to correct, or shows what changes and one button. Archiving and merging name the products, what moves, stops and stays, then one button. "Ajouter un produit" asks the category, then the family. What Studio sends the API is unchanged, but for one more read of the product after a publication or a draft given up, so that what was made is always said. Fixtures give support and finance only the queues the API now sends them (PR #303). Records PR #304's merge (12:33 UTC, `816cf00a1`, at `1b4bab743`).

**Why:** The founder found Studio "overly designed and very confusing" (01:25 UTC on 2026-12-23), then answered "its all good" after looking at the menu and five screens on `dev` (16:22 UTC): the go for the rest.

**Verified:** `tsc`, `eslint`, 1,166 unit tests, the copy lint, `format:check`; the browser suite, whole, 502 of 502 before the last fixes, then the specs they touch (97 of 97); the pictures read at 1280, 390, 320 and 390 with text at 200 %. At 1280, against slice 3's pictures of the old pages: a family 800 high for 1 643, a variant 952 for 1 537, the list 800 for 989. Two fresh reviews. `main`'s runs on `816cf00a1`: `ci` (51333171495), `web` (51333171310), `deploy-dev` (51333171477).

**Not verified:** On `dev`, signed in: this session can't sign in, and a publication, an archive or a merge there can't be undone.

**Decisions and questions:** A merge starts from a published variant's page or its archive's, no longer from the list. A product's photograph and id are on its page, not in the list. After an archive, the browser's Back can still show the product as before it; any step from there is refused and reads it again.

**Next:** `ci` and `web` green, the PR, the founder's card; then the shops' slice (`web/st2a-redesign-shops`: Boutiques lists every shop, one page per shop, on `listStudioShops`, `getStudioShop` and `listStudioBranchProducts`), then slices 5 to 8 of `docs/plans/studio-redesign.md`, section 5.
