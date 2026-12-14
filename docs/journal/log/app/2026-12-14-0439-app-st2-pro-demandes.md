#### 2026-12-14 04:39 UTC · app · app/st2-pro-demandes · PR none

**Did:** Compared the `app` run of `870bcdc` (49208233541, on `evidence` under `app/st2-pro-demandes/870bcdc/app/`) with F16 to F21 and fixed what differed. On Android a long badge lost its last word (« Votre produit correspondant » read « Votre produit », « À reconfirmer » read « À »). `src/ui/Card.tsx` `Badge` now ends its words with a hair space (`HANG`), as `Button` and `Link` do. The Lab's F17 shows its preference row (`fixtures/lab.ts`). `M05-aucune-demande` shows the way to Mes produits (`src/lab/registry.tsx`). The differences left are written on the M05 rows of `design/reference/INVENTORY.md`.

**Why:** the loop's shots step (CLAUDE.md "How you work", step 3).

**Verified:** `CI=1 npx jest`: 1 340 tests in 46 suites, all passed (the badge's hair space leaves every text match whole); typecheck and ESLint clean. On `870bcdc`, `ci` 49208233542, `web` 49208233587 and `app` 49208233541 passed.

**Not verified:** this commit's shots (the next `app` run).

**Decisions and questions:** None.

**Next:** push; `ci`; the next shots; the PR (`docs/journal/app.md` section 1, "Next, in order", step 1).
