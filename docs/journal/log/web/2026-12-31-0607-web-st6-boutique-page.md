#### 2026-12-31 06:07 UTC · web · web/st6-boutique-page · PR none

**Did:** W03 redrawn as one short page: photo or first letter, name and place; one card with the address, whether the shop's open now and its week; Les bons plans; Produits; the reviews folded. A section with nothing in it is absent. The merchant's business name left the page. New under it: `/image`, the picture a messenger shows; `/qr`, a PNG of the page's address; `/affiche`, one sheet to print. A plan's picture shares the same drawing (`app/share-image.tsx`). The journal records PR #583 and the lane's pages merged in PRs #587, #589 and #591.

**Why:** The founder's « Mes boutiques », 2026-12-31, 05:16 UTC, §4 and §9.3, the app's drawing they approved at 05:32 UTC and « No number for now » at 05:36. Plan: `docs/plans/stage-6-web-boutiques.md`.

**Verified:** `apps/site`: 129 unit tests, `tsc`, eslint, prettier, the copy lint; the whole browser suite, 51 tests, on the test double. The built site against `dev`'s API: a real shop's page, picture (41 KB with its photo) and poster; its code read back by a decoder. Two fresh reads, each point fixed or answered: `/qr` and a heavy picture could have stopped the site or shown nothing in WhatsApp, an evening past midnight was misread. The second read checked `openWords` against a minute-by-minute count over random weeks, without a difference.

**Not verified:** `ci`. WhatsApp's own rendering of the link, and a phone's camera on the printed code: both on `dev`.

**Decisions and questions:** ADR-101; FQ165, when a code may be printed for good.

**Next:** `ci` green, its PR, the founder's approval; then the page's second part once the api lane's contract is on `main`.
