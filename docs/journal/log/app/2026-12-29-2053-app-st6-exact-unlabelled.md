#### 2026-12-29 20:53 UTC · app · app/st6-exact-unlabelled · PR none

**Did:** The rulebook follows ADR-091. `docs/INVARIANTS.md` T71: a catalog photograph is classified exact or representative; a representative one says « représentative », on the photo and to a screen reader, and one of the product itself bears no label. `docs/TECH-DESIGN.md` section 13's question on images and `docs/DESIGN-HANDOFF.md`'s line on photographs say the same.

**Why:** The founder, 29 December 2026, 18:44 UTC: « remove the word exacte » (ADR-091). T71 still asked for the label « exact » that the app (#573) and the public pages and Studio's preview (#574) no longer show.

**Verified:** Read against the code on `main`: « exacte » is in none of the string files of the app and of the public pages, and « représentative » is said in both (`apps/mobile/strings/`, `apps/site/strings/buyer.json` `product.photoRepresentative`). No code changed.

**Not verified:** Nothing else to verify: no page and no code changes.

**Decisions and questions:** FQ156 is still open: whether « représentative » goes too; its default is that it stays. PR #573 merged as `8f24b1b24` on the founder's approval of 20:08 UTC; on `main`, `ci` 52604124002 and `migrate` and `deploy-api` of `deploy-dev` 52604124064 passed.

**Next:** A fresh reading, `ci`, the PR, the founder's card. Then `app/st6-product-details` once the api lane's contract (PR #577) is on `main`.
