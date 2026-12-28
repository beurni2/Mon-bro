#### 2026-12-28 21:24 UTC · web · web/st6-live-search · PR none

**Did:** Every search and list of Studio answers by itself: 300 ms after the last letter and at once for a choice (`apps/studio/app/(studio)/live-form.tsx`), one second after the last figure for an account or a payment, still in the form's body (`use-live-search.ts`). The three buttons left; one comes back only where a search failed. ADR-081, the plan (`docs/plans/studio-photos-and-search.md`, both slices) and the inventory's note. Records PR #529, merged on 2026-12-28 at 19:33 UTC (`31f5776b3`) at `64e022b7f`, on the founder's card of 19:16 UTC.

**Why:** The founder, 2026-12-28 at 20:11 UTC: « on recherche make it be i do not have to tap the button recherche before what looking for appears ». studio §14.3 leaves a search by itself optional and keeps the explicit way: Enter.

**Verified:** Studio's unit tests (1,711), `tsc`, eslint, prettier and the copy lint. The whole Studio suite in Chromium (53 files, 1,068 tests) before the second read, its four failures put right; then, on the code committed, the 15 files the corrections touch, every page's buttons and words at four widths (`whole.spec.ts`) among them. Two fresh reads, thirteen points and four small ones, then eight and three about the tests, each fixed or answered. The pictures read at 1280, 390 and 320 points and at 200 % text. `log_numbers.py`, `journal_check.py --branch`.

**Not verified:** `ci` on this commit; the feel of it on the founder's phone and connection, on `dev`.

**Decisions and questions:** ADR-081. « Recherche » is read as Studio's own search fields.

**Next:** `ci` green, the PR, its approval; then `web/st6-product-photos` (ADR-082), with adding a product made simple designed at the same time and shown to the founder first.
