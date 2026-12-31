#### 2026-12-31 06:58 UTC · app · app/st6-mes-boutiques · PR none

**Did:** « Mes boutiques » on the server's contract, and what two independent reviews found (`docs/plans/stage-6-app-mes-boutiques.md`, « After the independent review »):
- The contract's own types in place of the provisional ones (`src/api/shapes.ts`, `src/api/shops.ts`, `src/api/storefront.ts`, `src/api/saved.ts`); the news and the audience, which reach `dev` later, read as nothing new and as no count while their addresses answer 404.
- First review, of `8bb28d221`: 17 findings, all fixed. Second, of those fixes: 9, of which 7 fixed and 2 kept with their reason. The two that mattered most: a product without a price today opened a page that could say nothing, and « Voir plus » turned the clock back, so an ended price could show again.
- A closed shop's page says « Boutique indisponible » once, with no product and no plan (the specification's §13).
- « Prix à voir en boutique » for a product with no price today, the public page's words too.
- At very large text, a followed shop's name on Accueil and in the news no longer breaks inside its words (seen on the emulator's pictures of `8bb28d221`).

**Why:** The founder's « very simple, easily understandable and navigable »; the reviews.

**Verified:** With `api/st6-boutiques`'s contract laid over this branch: types, lint, copy lint, and 20 suites over the changed pages (`tests/screens.test.tsx` for their states alone) pass, with every new answer's example (`tests/api-shapes.test.ts`). Five of the second review's fixes were proven by taking each away: its test fails. The emulator's 2,835 pictures of `8bb28d221` compared with `app/st6-plan-pieces/fb9691d`: only the pages this branch changes differ. `https://monbro-site-dev.fly.dev/boutique/<id>/qr` answers the picture « Mon QR code » shows, and `/affiche` the sheet it opens.

**Not verified:** `ci` on this commit fails in `mobile` and `node` until the api lane's contract is on `main`. The app against `dev`'s server; TalkBack, VoiceOver, scanning the code on a phone.

**Decisions and questions:** ADR-100 and FQ164 brought up to date; no new one.

**Next:** Once the api lane's part is on `main`: merge `main` in and push at once, `ci`, the `app` run and its pictures, the PR, the founder's card.
