#### 2026-12-29 04:14 UTC · app · app/st6-plans-redesign · PR none

**Did:** `main` was taken in with the products' photos (PR #549, `c0b648226`: merged at 03:38 UTC on the founder's card of 03:36; `main`'s `ci` 52442563398 and deploy-dev 52442563429 passed, its preview is the founder's new link). Then eight points of a fresh review of that merge and of the shop's form, corrected. A price said out loud never takes the place of one typed that it doesn't name (`rowsOf` in `src/pro/planSaid.ts`); an older plan made again keeps two rows of prices (`fieldsOfPlan`); « Il en faut plus que … » names the minimum on the second row (`rowErrors`); copies kept on the phone from before are dropped, their photos having no address for a card (`BUSTER` "15"); a plan's several photos are large, side by side, each loaded as the row comes near it, so the price stays in view (`src/ui/CatalogPhotos.tsx`). The tests' own server refuses a second price at or under the minimum, as the real one will.

**Why:** the review's first two points lost a price a shop had typed; the founder's mockup has the photo large; ADR-085, ADR-086; T31, T51, T52, T67.

**Verified:** The tests of the photos, the plans' pages, the shop's form and own plans, the kept copies and every state in the Lab pass (2,477, in three parts). Types, ESLint, Prettier and the copy lint are clean. The pictures of `f16e6cfff` read at 390 and 320 points and at 200 % text, and compared one by one with `d2b2ed7`: only the redesigned pages moved, and « Acompte payé » on a plan's receipt. The founder has them, the web lane its five.

**Not verified:** Several real photos sliding on a phone; the pictures of Accueil and of the shop's form, which the `app` run of `4f99fbc24` is taking.

**Decisions and questions:** ADR-086 has one more point, a plan's several photos. None else.

**Next:** Read Accueil's pictures and show them to the founder; then the server's highest price on `main`, `main` taken in, a preview, and the PR.
