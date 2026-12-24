#### 2026-12-23 22:22 UTC · web · web/st2a-redesign-search · PR none

**Did:** Founder Studio's redesign, slice 5b (`docs/plans/studio-redesign.md`): the catalog's search pages. The interface says "mot", never "terme" or "synonyme"; the words are one table with one search and one filter, a word's page has "Retirer ce mot" closed until it's chosen, and adding or changing one is a form of its own, with each refusal at its field. Indexing says where the index stands in a short list, then its jobs in one table; a failed job says why in words and has "Relancer". Searches without results are one table whose rows lead to adding the product. Catalogue and demand are two short lists. Records PR #318's merge (2026-12-23, 22:21 UTC, `d1bba3af0`, at `05a552904`).

**Why:** The founder's specification puts the search vocabulary and indexing in plain words, one task a page (studio §6.4, FS-06); the founder's go for the rest of Studio, "its all good", at 16:22 UTC on 2026-12-23.

**Verified:** `tsc`, `eslint`, the unit tests (1,179), the copy lint, `format:check`; the browser suite, whole, 512 of 512, on this tree; the pictures read at 1280, 390, 320 and 390 with text at 200 %. Two fresh reviews, of the whole and of the changes made since; every finding fixed or answered in the PR.

**Not verified:** On `dev`, signed in: this session can't sign in. `main`'s runs on `d1bba3af0` were going.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's card; then slice 6, `web/st2a-redesign-assistance` (accounts, reported reviews, reported requests; built and reviewed, applied over this one), then slices 7 and 8 of `docs/plans/studio-redesign.md`, section 5.
