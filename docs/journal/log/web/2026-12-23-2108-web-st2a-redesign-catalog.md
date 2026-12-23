#### 2026-12-23 21:08 UTC · web · web/st2a-redesign-catalog · PR none

**Did:** Founder Studio's redesign, slice 5a (`docs/plans/studio-redesign.md`): categories and attributes, shop types and photos. The categories are one table, each subcategory under its parent; one category says what its draft changes, then its attributes, with its two actions beside them; its editor opens one attribute at a time. A shop type has a page to read and a form of its own, where a family is found by its words. The photo library is one table; a photo's page has two actions closed until one is chosen, and its withdrawal a page of its own. Records PR #315's merge (21:08 UTC, `739f6b378`, at `0373e8b7e`).

**Why:** The founder's specification asks for one task per page and a record read before it's changed (studio §4.4, §6.4, FS-05); the founder's go for the rest of Studio, "its all good", at 16:22 UTC.

**Verified:** `tsc`, `eslint`, the unit tests (1,177), the copy lint, `format:check`; the browser suite, whole, 513 of 513, on this tree; the pictures read at 1280, 390, 320 and 390 with text at 200 %. Two fresh reviews, their findings fixed. `main` before PR #315, at `67ad26462`: `ci` (51431483326) and `deploy-dev` (51431483476) green.

**Not verified:** On `dev`, signed in: this session can't sign in. `main`'s runs on `739f6b378` were going.

**Decisions and questions:** The API orders categories by depth, then by name, so the indented choices of a category (Produits' filter, "Ajouter un produit") showed subcategories under the wrong parent; they now follow the tree. No question.

**Next:** `ci` and `web` green, the PR, the founder's card; then slice 5's second half, `web/st2a-redesign-search` (vocabulary, indexing, searches without results, catalogue and demand; built and reviewed, applied over this one), then slices 6 to 8 of `docs/plans/studio-redesign.md`, section 5.
