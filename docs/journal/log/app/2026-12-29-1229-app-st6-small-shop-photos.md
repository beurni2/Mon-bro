#### 2026-12-29 12:29 UTC · app · app/st6-small-shop-photos · PR none

**Did:** A shop's page (B31) draws the small public copy of each of its photos and loads the large one when it's opened: `apps/mobile/src/api/storefront.ts` `shopOf` keeps two addresses (`FrontPhoto`), `src/requests/shopWords.ts` and `src/screens/Shop.tsx` pass them on. Without a small copy, or with one that isn't an https address, the page draws the large one as before.

**Why:** Since PR #562 the page leads with the shop's photos, each up to 1,200 pixels a side, on phones with a weak connection (T52). The api lane's PR #566 names a copy of at most 640 pixels a side, `StorefrontPhoto.small_url`.

**Verified:** `tests/shop.test.tsx`, `tests/shop-words.test.ts`, `tests/product-photos.test.tsx`, `tests/api-cache.test.ts` and `tests/screens.test.tsx`: 2,089 passed; types, ESLint and Prettier pass. Read on `dev`, a public page's answer: a shop's photo there has both copies, 555 by 1,200 pixels and 55 KB, 296 by 640 and 22 KB. `main` at `10ad346d9` (PR #567) has its runs going, `ci` 52520454635 and `deploy-dev` 52520454528: the next entry says how they end. PR #567's own pictures, 2,550 at `app/st6-pro-pages/f074a84` on `evidence`, were compared with `main`'s before its merge: only M04, M06's list of plans, M08, M12, M14, M15, M16 and M17 changed.

**Not verified:** On a phone with a real photo and a slow connection. The emulator's pictures have no network, so nothing they show changes.

**Decisions and questions:** None. One fresh review found one thing to take back: the number of the saved copies (`BUSTER`) had been raised, though a shop's page is held in memory alone (`src/api/keys.ts` `shop`; T14) and every phone would have lost its offline copies for nothing.

**Next:** `ci` green, the PR, its merge. Then the rulebook PR for T48's short price on the cards of Le Prix du Jour, Accueil and a shop's page, on the founder's card.
